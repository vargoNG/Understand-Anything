export type VoiceState =
  | "idle"
  | "listening"
  | "transcribing"
  | "thinking"
  | "speaking"
  | "error";

export interface VoiceCredentials {
  anthropicKey: string;
  deepgramKey: string;
  elevenLabsKey: string;
  elevenLabsVoiceId: string;
}

export const DEFAULT_ELEVENLABS_VOICE_ID = "21m00Tcm4TlvDq8ikWAM";

export const ANTHROPIC_MODEL = "claude-sonnet-4-6";

export interface TranscriptTurn {
  readonly role: "user" | "assistant";
  readonly text: string;
  readonly at: number;
}
