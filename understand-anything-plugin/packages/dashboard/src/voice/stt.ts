const DEEPGRAM_URL =
  "https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&punctuate=true";

export interface TranscribeOptions {
  apiKey: string;
  audio: Blob;
  mimeType: string;
  signal?: AbortSignal;
}

export async function transcribe(options: TranscribeOptions): Promise<string> {
  const response = await fetch(DEEPGRAM_URL, {
    method: "POST",
    headers: {
      Authorization: `Token ${options.apiKey}`,
      "Content-Type": options.mimeType,
    },
    body: options.audio,
    signal: options.signal,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Deepgram STT failed (${response.status}): ${detail.slice(0, 200)}`);
  }

  const body = (await response.json()) as {
    results?: {
      channels?: Array<{
        alternatives?: Array<{ transcript?: string }>;
      }>;
    };
  };
  const transcript = body.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? "";
  return transcript.trim();
}
