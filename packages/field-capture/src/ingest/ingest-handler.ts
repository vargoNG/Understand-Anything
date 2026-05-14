import type { Clock } from '../lib/clock.js';
import {
  newCaptureArtifactId,
  newExtractionRunId,
  type CaptureArtifactId,
} from '../lib/ids.js';
import type {
  CaptureArtifact,
  CaptureArtifactKind,
} from '../domain/capture-artifact.js';
import { isReadyForExtraction } from '../domain/capture-artifact.js';
import {
  type IdempotencyStore,
  twilioIngestKey,
} from '../domain/idempotency.js';
import type { BlobStore } from '../storage/blob-store.js';
import type { JobQueue } from '../queue/queue.js';
import type {
  CaptureArtifactRepository,
  UserDirectory,
} from '../storage/repositories.js';
import { verifyTwilioSignature } from './twilio-signature.js';

/**
 * Subset of the Twilio inbound-SMS payload we care about for v0. Twilio sends
 * more fields (FromCity, FromState, etc.); we keep them in raw_metadata but
 * don't model them as first-class.
 */
export interface TwilioInboundPayload {
  readonly MessageSid: string;
  readonly From: string;
  readonly To: string;
  readonly Body: string;
  readonly NumMedia: string;
  readonly MediaUrl0?: string;
  readonly MediaContentType0?: string;
  readonly [extra: string]: string | undefined;
}

export interface IngestRequest {
  readonly fullUrl: string;
  readonly signature: string | null;
  readonly params: TwilioInboundPayload;
  /**
   * Body of the first media attachment if present. The webhook caller is
   * responsible for fetching the MediaUrl0 over HTTPS (Twilio requires
   * basic auth) and passing the bytes here. The ingest handler does not
   * make outbound network calls.
   */
  readonly mediaBody?: { readonly contentType: string; readonly body: Uint8Array };
}

export type IngestOutcome =
  | {
      readonly kind: 'accepted';
      readonly captureArtifactId: CaptureArtifactId;
      readonly artifactKind: CaptureArtifactKind;
      readonly enqueued: 'transcribe' | 'extract' | null;
      readonly replayed: boolean;
    }
  | { readonly kind: 'unauthorized' }
  | { readonly kind: 'rejected'; readonly reason: string };

interface Deps {
  readonly clock: Clock;
  readonly twilioAuthToken: string;
  readonly idempotency: IdempotencyStore;
  readonly users: UserDirectory;
  readonly artifacts: CaptureArtifactRepository;
  readonly blobs: BlobStore;
  readonly queue: JobQueue;
}

/**
 * Ingest a Twilio webhook payload.
 *
 * Behavior:
 *   1. Verify X-Twilio-Signature. Reject if missing or invalid.
 *   2. Resolve sender phone → user/tenant. Reject if unknown.
 *   3. Idempotency-key on `twilio:{MessageSid}`. The work inside is:
 *        a. If MMS, store body in BlobStore.
 *        b. Insert CaptureArtifact row.
 *        c. Enqueue 'transcribe' (if voice) or 'extract' (if text-only).
 *   4. Return the artifact id and whether this was a replay.
 *
 * Retrying the exact same Twilio POST returns the original artifact id and
 * does NOT re-enqueue any job.
 */
export const ingestSms = async (
  deps: Deps,
  req: IngestRequest,
): Promise<IngestOutcome> => {
  if (req.signature === null) return { kind: 'unauthorized' };
  const sigOk = verifyTwilioSignature({
    authToken: deps.twilioAuthToken,
    fullUrl: req.fullUrl,
    params: stringRecord(req.params),
    signature: req.signature,
  });
  if (!sigOk) return { kind: 'unauthorized' };

  const sid = req.params.MessageSid;
  if (!sid) return { kind: 'rejected', reason: 'missing_message_sid' };

  const sender = await deps.users.resolveByPhone(req.params.From);
  if (!sender) {
    return { kind: 'rejected', reason: 'unknown_sender' };
  }

  const numMedia = Number.parseInt(req.params.NumMedia ?? '0', 10) || 0;
  const isVoice =
    numMedia > 0 &&
    (req.params.MediaContentType0 ?? '').toLowerCase().startsWith('audio/');

  if (isVoice && !req.mediaBody) {
    return { kind: 'rejected', reason: 'voice_media_body_required' };
  }

  const guard = await deps.idempotency.runOnce(twilioIngestKey(sid), async () => {
    const id = newCaptureArtifactId();
    let blobUrl: string | null = null;
    if (isVoice && req.mediaBody) {
      const blob = await deps.blobs.put({
        tenantId: sender.tenantId,
        contentType: req.mediaBody.contentType,
        body: req.mediaBody.body,
        suggestedName: `${sid}.audio`,
      });
      blobUrl = blob.url;
    }

    const kind: CaptureArtifactKind = isVoice ? 'sms_voice_memo' : 'sms_text';
    const artifact: CaptureArtifact = {
      id,
      tenantId: sender.tenantId,
      kind,
      senderUserId: sender.userId,
      senderPhone: req.params.From,
      rawPayloadUrl: blobUrl,
      rawText: isVoice ? null : (req.params.Body ?? ''),
      transcriptText: null,
      processingStatus: isVoice ? 'transcribing' : 'extracting',
      capturedAt: deps.clock.now(),
      geoAtCapture: null,
      rawMetadata: { ...req.params },
    };
    await deps.artifacts.insert(artifact);

    if (isVoice) {
      await deps.queue.enqueue({ kind: 'transcribe', captureArtifactId: id });
      return { captureArtifactId: id, artifactKind: kind, enqueued: 'transcribe' as const };
    }
    if (isReadyForExtraction(artifact)) {
      await deps.queue.enqueue({
        kind: 'extract',
        captureArtifactId: id,
        runId: newExtractionRunId(),
      });
      return { captureArtifactId: id, artifactKind: kind, enqueued: 'extract' as const };
    }
    return { captureArtifactId: id, artifactKind: kind, enqueued: null };
  });

  return {
    kind: 'accepted',
    captureArtifactId: guard.outcome.captureArtifactId,
    artifactKind: guard.outcome.artifactKind,
    enqueued: guard.outcome.enqueued,
    replayed: guard.kind === 'replayed',
  };
};

const stringRecord = (
  params: TwilioInboundPayload,
): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
};

