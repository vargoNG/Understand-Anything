import type { Clock } from './lib/clock.js';
import { systemClock } from './lib/clock.js';
import type { TenantId } from './lib/ids.js';
import type { Buckie, TenantContext } from './domain/buckie.js';
import { asTenantId } from './lib/ids.js';
import {
  InMemoryCaptureArtifactRepository,
  InMemoryIdempotencyStore,
  InMemoryInteractionRepository,
  InMemoryUserDirectory,
} from './storage/in-memory.js';
import { InMemoryBlobStore } from './storage/blob-store.js';
import { InMemoryJobQueue } from './queue/queue.js';
import { InteractionService } from './interactions/service.js';
import { ingestSms, type IngestRequest } from './ingest/ingest-handler.js';
import { handleTranscribeJob } from './transcription/worker.js';
import {
  handleExtractJob,
  type TenantContextProvider,
} from './extraction/worker.js';
import { EchoTranscriber, type Transcriber } from './transcription/transcriber.js';
import { StubExtractor } from './extraction/stub-extractor.js';

/**
 * In-memory composition root for tests and local development. Production
 * wiring (Postgres repos, Redis queue, real Twilio/Whisper/Buckie clients,
 * a real tenant directory) replaces these adapters one-by-one.
 */
export interface FieldCaptureHarness {
  readonly clock: Clock;
  readonly twilioAuthToken: string;
  readonly users: InMemoryUserDirectory;
  readonly artifacts: InMemoryCaptureArtifactRepository;
  readonly interactionsRepo: InMemoryInteractionRepository;
  readonly idempotency: InMemoryIdempotencyStore;
  readonly blobs: InMemoryBlobStore;
  readonly queue: InMemoryJobQueue;
  readonly transcriber: Transcriber;
  readonly buckie: Buckie;
  readonly tenantContextProvider: TenantContextProvider;
  readonly interactions: InteractionService;
  ingest(req: IngestRequest): ReturnType<typeof ingestSms>;
  runUntilQuiet(): Promise<{ readonly transcribed: number; readonly extracted: number }>;
}

export interface BuildHarnessOptions {
  readonly clock?: Clock;
  readonly twilioAuthToken?: string;
  readonly transcriber?: Transcriber;
  readonly buckie?: Buckie;
  readonly tenantContextProvider?: TenantContextProvider;
}

const emptyTenantContext = (tenantId: TenantId): TenantContext => ({
  tenantId,
  activeProjects: [],
  recentStakeholders: [],
  parcelOntology: [],
  priorInteractionSummariesForSender: [],
});

export const buildHarness = (
  opts: BuildHarnessOptions = {},
): FieldCaptureHarness => {
  const clock = opts.clock ?? systemClock;
  const twilioAuthToken = opts.twilioAuthToken ?? 'test-token';
  const users = new InMemoryUserDirectory();
  const artifacts = new InMemoryCaptureArtifactRepository();
  const interactionsRepo = new InMemoryInteractionRepository();
  const idempotency = new InMemoryIdempotencyStore();
  const blobs = new InMemoryBlobStore();
  const queue = new InMemoryJobQueue();
  const transcriber = opts.transcriber ?? new EchoTranscriber();
  const buckie = opts.buckie ?? new StubExtractor();
  const tenantContextProvider: TenantContextProvider =
    opts.tenantContextProvider ?? {
      load: async ({ tenantId }) => emptyTenantContext(tenantId),
    };
  const interactions = new InteractionService({
    clock,
    idempotency,
    interactions: interactionsRepo,
  });

  const ingest: FieldCaptureHarness['ingest'] = (req) =>
    ingestSms(
      { clock, twilioAuthToken, idempotency, users, artifacts, blobs, queue },
      req,
    );

  const runUntilQuiet: FieldCaptureHarness['runUntilQuiet'] = async () => {
    let transcribed = 0;
    let extracted = 0;
    // Loop until the queue stops producing follow-on work. Each iteration
    // drains the current buffer; transcribe jobs enqueue extract jobs, so
    // we keep going until a drain pass adds nothing.
    while (queue.size() > 0) {
      await queue.drain(async (job) => {
        if (job.kind === 'transcribe') {
          await handleTranscribeJob(
            { idempotency, artifacts, blobs, transcriber, queue },
            { captureArtifactId: job.captureArtifactId },
          );
          transcribed += 1;
        } else {
          await handleExtractJob(
            {
              idempotency,
              artifacts,
              buckie,
              tenantContext: tenantContextProvider,
              interactions,
            },
            { captureArtifactId: job.captureArtifactId, runId: job.runId },
          );
          extracted += 1;
        }
      });
    }
    return { transcribed, extracted };
  };

  return {
    clock,
    twilioAuthToken,
    users,
    artifacts,
    interactionsRepo,
    idempotency,
    blobs,
    queue,
    transcriber,
    buckie,
    tenantContextProvider,
    interactions,
    ingest,
    runUntilQuiet,
  };
};

export { asTenantId };
