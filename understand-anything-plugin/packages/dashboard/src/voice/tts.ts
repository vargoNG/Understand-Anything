const ELEVEN_BASE = "https://api.elevenlabs.io/v1/text-to-speech";

export interface SpeakOptions {
  apiKey: string;
  voiceId: string;
  text: string;
  signal?: AbortSignal;
}

export async function speak(options: SpeakOptions): Promise<Blob> {
  const url = `${ELEVEN_BASE}/${encodeURIComponent(options.voiceId)}?output_format=mp3_44100_128`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "xi-api-key": options.apiKey,
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
    },
    body: JSON.stringify({
      text: options.text,
      model_id: "eleven_turbo_v2_5",
      voice_settings: {
        stability: 0.45,
        similarity_boost: 0.75,
        style: 0.0,
        use_speaker_boost: true,
      },
    }),
    signal: options.signal,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`ElevenLabs TTS failed (${response.status}): ${detail.slice(0, 200)}`);
  }

  return await response.blob();
}
