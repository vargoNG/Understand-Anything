import type { CaptureArtifactId, ExtractionRunId } from '../lib/ids.js';

/**
 * v0 supports two jobs:
 *   transcribe — invoke Whisper-class transcription on a voice CaptureArtifact
 *   extract    — invoke Buckie on a CaptureArtifact that has either rawText
 *                or a transcript attached
 *
 * Both payloads carry the artifact id; extract additionally carries the
 * extraction run id so re-derivation runs are distinguishable.
 */
export type Job =
  | {
      readonly kind: 'transcribe';
      readonly captureArtifactId: CaptureArtifactId;
    }
  | {
      readonly kind: 'extract';
      readonly captureArtifactId: CaptureArtifactId;
      readonly runId: ExtractionRunId;
    };

export interface JobQueue {
  enqueue(job: Job): Promise<void>;
}

/**
 * In-memory queue. Jobs are appended; the test/dev harness drains them by
 * calling `drain()`. The handler argument is provided by the caller — it's
 * how the same code path is exercised in tests as in production.
 */
export class InMemoryJobQueue implements JobQueue {
  private readonly buffer: Job[] = [];

  async enqueue(job: Job): Promise<void> {
    this.buffer.push(job);
  }

  size(): number {
    return this.buffer.length;
  }

  peek(): ReadonlyArray<Job> {
    return [...this.buffer];
  }

  async drain(handler: (job: Job) => Promise<void>): Promise<number> {
    let processed = 0;
    while (this.buffer.length > 0) {
      const job = this.buffer.shift()!;
      await handler(job);
      processed += 1;
    }
    return processed;
  }
}
