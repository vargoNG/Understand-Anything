/**
 * Idempotency keys are opaque strings, but we use a small namespace convention
 * so callers (and operators reading the store) can tell them apart.
 *
 *   twilio:{MessageSid}              — Twilio webhook ingest
 *   transcribe:{captureArtifactId}   — Transcription job (single run per artifact)
 *   extract:{captureArtifactId}:{extractionRunId}
 *                                    — Extraction job (multiple runs allowed
 *                                      across model versions, each with its
 *                                      own runId)
 *   transition:{interactionId}:{fromVersion}:{command}:{actorId}
 *                                    — State transitions on the Interaction
 *                                      state machine
 *
 * The IdempotencyStore is the bouncer at every write boundary. Retries with
 * the same key return the original outcome rather than producing a duplicate.
 */
export type IdempotencyKey = string;

export const twilioIngestKey = (messageSid: string): IdempotencyKey =>
  `twilio:${messageSid}`;

export const transcribeKey = (captureArtifactId: string): IdempotencyKey =>
  `transcribe:${captureArtifactId}`;

export const extractKey = (
  captureArtifactId: string,
  extractionRunId: string,
): IdempotencyKey => `extract:${captureArtifactId}:${extractionRunId}`;

export const transitionKey = (
  interactionId: string,
  fromVersion: number,
  command: 'confirm' | 'edit' | 'reject',
  actorId: string,
): IdempotencyKey =>
  `transition:${interactionId}:${fromVersion}:${command}:${actorId}`;

/**
 * Result of running a guarded operation. On the first call with a given key,
 * the operation runs and `kind = 'executed'`. On retry, the operation does
 * not run and `kind = 'replayed'` — the stored outcome is returned instead.
 */
export type IdempotentResult<T> =
  | { readonly kind: 'executed'; readonly outcome: T }
  | { readonly kind: 'replayed'; readonly outcome: T };

export interface IdempotencyStore {
  /**
   * Run `work` exactly once per `key`. Concurrent callers with the same key
   * must observe the same outcome — implementations should use a unique
   * constraint or row lock to serialize, then cache the outcome.
   *
   * The outcome must be JSON-serializable; downstream implementations will
   * persist it.
   */
  runOnce<T>(
    key: IdempotencyKey,
    work: () => Promise<T>,
  ): Promise<IdempotentResult<T>>;
}
