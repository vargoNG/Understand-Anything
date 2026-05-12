import { useCallback, useEffect, useRef, useState } from "react";
import { useDashboardStore } from "../store";
import { startRecording, playAudioBlob, type Recorder, type AudioPlayback } from "./audio";
import { transcribe } from "./stt";
import { speak } from "./tts";
import { respond, type ChatTurn } from "./llm";
import type { TranscriptTurn, VoiceCredentials, VoiceState } from "./types";

const MAX_HISTORY_TURNS = 8;

export interface VoiceAgentApi {
  readonly state: VoiceState;
  readonly transcript: ReadonlyArray<TranscriptTurn>;
  readonly error: string | null;
  startTurn(): void;
  finishTurn(): void;
  cancelTurn(): void;
  clearTranscript(): void;
}

export function useVoiceAgent(credentials: VoiceCredentials | null): VoiceAgentApi {
  const graph = useDashboardStore((s) => s.graph);
  const [state, setState] = useState<VoiceState>("idle");
  const [transcript, setTranscript] = useState<TranscriptTurn[]>([]);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<Recorder | null>(null);
  const playbackRef = useRef<AudioPlayback | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      recorderRef.current?.cancel();
      recorderRef.current = null;
      playbackRef.current?.stop();
      playbackRef.current = null;
      abortRef.current?.abort();
    };
  }, []);

  const appendTurn = useCallback((turn: TranscriptTurn) => {
    setTranscript((prev) => [...prev, turn]);
  }, []);

  const startTurn = useCallback(() => {
    if (state !== "idle") return;
    if (!credentials || !graph) return;
    setError(null);
    startRecording()
      .then((recorder) => {
        if (!mountedRef.current) {
          recorder.cancel();
          return;
        }
        recorderRef.current = recorder;
        setState("listening");
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err));
        setState("error");
      });
  }, [state, credentials, graph]);

  const cancelTurn = useCallback(() => {
    recorderRef.current?.cancel();
    recorderRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    playbackRef.current?.stop();
    playbackRef.current = null;
    setState("idle");
  }, []);

  const finishTurn = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder || !credentials || !graph) return;
    recorderRef.current = null;
    setState("transcribing");

    const abort = new AbortController();
    abortRef.current = abort;

    (async () => {
      const recording = await recorder.stop();
      if (!mountedRef.current) return;

      const userText = await transcribe({
        apiKey: credentials.deepgramKey,
        audio: recording.blob,
        mimeType: recording.mimeType,
        signal: abort.signal,
      });
      if (!mountedRef.current) return;

      if (!userText) {
        setState("idle");
        return;
      }
      appendTurn({ role: "user", text: userText, at: Date.now() });
      setState("thinking");

      const history: ChatTurn[] = transcript
        .slice(-MAX_HISTORY_TURNS)
        .map((t) => ({ role: t.role, content: t.text }));

      const reply = await respond({
        apiKey: credentials.anthropicKey,
        graph,
        store: useDashboardStore,
        history,
        userText,
        signal: abort.signal,
      });
      if (!mountedRef.current) return;

      const spokenText = reply.text || "Done.";
      appendTurn({ role: "assistant", text: spokenText, at: Date.now() });
      setState("speaking");

      const audio = await speak({
        apiKey: credentials.elevenLabsKey,
        voiceId: credentials.elevenLabsVoiceId,
        text: spokenText,
        signal: abort.signal,
      });
      if (!mountedRef.current) return;

      const playback = playAudioBlob(audio);
      playbackRef.current = playback;
      await playback.done.catch(() => {});
      playbackRef.current = null;
      if (mountedRef.current) setState("idle");
    })().catch((err: unknown) => {
      if (abort.signal.aborted) return;
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : String(err));
      setState("error");
    });
  }, [credentials, graph, transcript, appendTurn]);

  const clearTranscript = useCallback(() => {
    setTranscript([]);
    setError(null);
    if (state === "error") setState("idle");
  }, [state]);

  return { state, transcript, error, startTurn, finishTurn, cancelTurn, clearTranscript };
}
