/**
 * Speech-to-text contract. v0 supports any model behind this interface —
 * OpenAI Whisper, self-hosted whisper.cpp, AssemblyAI, etc. The concrete
 * choice is open decision #2 in the handoff PDF; the contract is stable.
 *
 * Inputs are bytes + content type so the implementation never has to fetch
 * anything itself — the worker pulls the blob from BlobStore and hands it in.
 */
export interface Transcriber {
  transcribe(args: {
    readonly body: Uint8Array;
    readonly contentType: string;
    readonly languageHint?: string;
  }): Promise<TranscriptionResult>;
}

export interface TranscriptionResult {
  readonly text: string;
  readonly languageDetected: string | null;
  readonly model: string;
  readonly latencyMs: number;
}

/**
 * Echo stub for tests/dev. Returns the bytes as utf-8 text (useful for
 * synthetic test fixtures where the "audio" is literally the transcript).
 */
export class EchoTranscriber implements Transcriber {
  async transcribe(args: {
    body: Uint8Array;
    contentType: string;
    languageHint?: string;
  }): Promise<TranscriptionResult> {
    return {
      text: new TextDecoder('utf-8').decode(args.body),
      languageDetected: args.languageHint ?? null,
      model: 'echo-stub@v0',
      latencyMs: 0,
    };
  }
}
