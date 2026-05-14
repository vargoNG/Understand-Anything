import type { CaptureArtifactId } from '../lib/ids.js';
import { newExtractionRunId } from '../lib/ids.js';
import {
  type IdempotencyStore,
  transcribeKey,
} from '../domain/idempotency.js';
import type { BlobStore } from '../storage/blob-store.js';
import type { CaptureArtifactRepository } from '../storage/repositories.js';
import type { JobQueue } from '../queue/queue.js';
import type { Transcriber } from './transcriber.js';

interface Deps {
  readonly idempotency: IdempotencyStore;
  readonly artifacts: CaptureArtifactRepository;
  readonly blobs: BlobStore;
  readonly transcriber: Transcriber;
  readonly queue: JobQueue;
}

export type TranscribeOutcome =
  | { readonly kind: 'transcribed'; readonly transcript: string; readonly enqueuedExtract: boolean }
  | { readonly kind: 'already_done' }
  | { readonly kind: 'failed'; readonly reason: string };

/**
 * Process a `transcribe` job. Idempotency-keyed on the artifact id so retries
 * after partial failure (e.g. transcript saved, extract not yet enqueued) do
 * not re-run the Whisper call.
 *
 * Failure handling: if the transcriber throws, the artifact is moved to
 * `failed` and the error is re-thrown so the queue can apply its retry
 * policy. Retry is safe because runOnce skips the work if the previous
 * attempt completed successfully.
 */
export const handleTranscribeJob = async (
  deps: Deps,
  args: { readonly captureArtifactId: CaptureArtifactId },
): Promise<TranscribeOutcome> => {
  const artifact = await deps.artifacts.get(args.captureArtifactId);
  if (!artifact) return { kind: 'failed', reason: 'artifact_not_found' };
  if (artifact.transcriptText !== null) return { kind: 'already_done' };
  if (artifact.rawPayloadUrl === null) {
    return { kind: 'failed', reason: 'no_blob_for_voice_artifact' };
  }

  const guard = await deps.idempotency.runOnce(
    transcribeKey(args.captureArtifactId),
    async () => {
      const blob = await deps.blobs.get(artifact.rawPayloadUrl!);
      let transcript: string;
      try {
        const r = await deps.transcriber.transcribe({
          body: blob.body,
          contentType: blob.contentType,
        });
        transcript = r.text;
      } catch (e) {
        await deps.artifacts.setProcessingStatus({
          id: args.captureArtifactId,
          status: 'failed',
        });
        throw e;
      }
      await deps.artifacts.attachTranscript({
        id: args.captureArtifactId,
        transcript,
      });
      await deps.artifacts.setProcessingStatus({
        id: args.captureArtifactId,
        status: 'extracting',
      });
      await deps.queue.enqueue({
        kind: 'extract',
        captureArtifactId: args.captureArtifactId,
        runId: newExtractionRunId(),
      });
      return { transcript, enqueuedExtract: true };
    },
  );
  return {
    kind: 'transcribed',
    transcript: guard.outcome.transcript,
    enqueuedExtract: guard.outcome.enqueuedExtract,
  };
};
