import { DEFAULT_ELEVENLABS_VOICE_ID, type VoiceCredentials } from "./types";

const STORAGE_KEY = "neurogrid.credentials.v1";

const EMPTY: VoiceCredentials = {
  anthropicKey: "",
  deepgramKey: "",
  elevenLabsKey: "",
  elevenLabsVoiceId: DEFAULT_ELEVENLABS_VOICE_ID,
};

export function loadCredentials(): VoiceCredentials {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<VoiceCredentials>;
    return {
      anthropicKey: parsed.anthropicKey ?? "",
      deepgramKey: parsed.deepgramKey ?? "",
      elevenLabsKey: parsed.elevenLabsKey ?? "",
      elevenLabsVoiceId: parsed.elevenLabsVoiceId || DEFAULT_ELEVENLABS_VOICE_ID,
    };
  } catch {
    return EMPTY;
  }
}

export function saveCredentials(credentials: VoiceCredentials): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(credentials));
}

export function clearCredentials(): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(STORAGE_KEY);
}

export function credentialsComplete(credentials: VoiceCredentials): boolean {
  return Boolean(
    credentials.anthropicKey &&
      credentials.deepgramKey &&
      credentials.elevenLabsKey &&
      credentials.elevenLabsVoiceId,
  );
}
