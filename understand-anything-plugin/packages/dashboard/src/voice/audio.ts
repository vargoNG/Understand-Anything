const PREFERRED_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/mp4",
];

function pickMimeType(): string {
  for (const candidate of PREFERRED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return "";
}

export interface Recording {
  readonly blob: Blob;
  readonly mimeType: string;
  readonly durationMs: number;
}

export interface Recorder {
  stop(): Promise<Recording>;
  cancel(): void;
}

export async function startRecording(): Promise<Recorder> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const mimeType = pickMimeType();
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  const startedAt = performance.now();
  let cancelled = false;

  recorder.addEventListener("dataavailable", (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  });
  recorder.start();

  const stopMedia = () => {
    for (const track of stream.getTracks()) track.stop();
  };

  return {
    stop: () =>
      new Promise<Recording>((resolve, reject) => {
        recorder.addEventListener(
          "stop",
          () => {
            stopMedia();
            if (cancelled) {
              reject(new Error("Recording cancelled"));
              return;
            }
            const actualMime = recorder.mimeType || mimeType || "audio/webm";
            const blob = new Blob(chunks, { type: actualMime });
            resolve({
              blob,
              mimeType: actualMime,
              durationMs: performance.now() - startedAt,
            });
          },
          { once: true },
        );
        recorder.stop();
      }),
    cancel: () => {
      cancelled = true;
      if (recorder.state !== "inactive") recorder.stop();
      stopMedia();
    },
  };
}

export interface AudioPlayback {
  readonly done: Promise<void>;
  stop(): void;
}

export function playAudioBlob(blob: Blob): AudioPlayback {
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  let stopped = false;

  const done = new Promise<void>((resolve, reject) => {
    audio.addEventListener("ended", () => {
      URL.revokeObjectURL(url);
      resolve();
    });
    audio.addEventListener("error", () => {
      URL.revokeObjectURL(url);
      if (stopped) resolve();
      else reject(new Error("Audio playback failed"));
    });
    audio.play().catch((err) => {
      URL.revokeObjectURL(url);
      reject(err);
    });
  });

  return {
    done,
    stop: () => {
      stopped = true;
      audio.pause();
      audio.currentTime = 0;
      URL.revokeObjectURL(url);
    },
  };
}
