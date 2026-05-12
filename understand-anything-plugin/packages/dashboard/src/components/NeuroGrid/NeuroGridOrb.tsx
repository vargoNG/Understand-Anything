import type { VoiceState } from "../../voice/types";

interface Props {
  readonly state: VoiceState;
  readonly disabled: boolean;
  readonly onPointerDown: () => void;
  readonly onPointerUp: () => void;
  readonly onClick: () => void;
}

const STATE_LABELS: Record<VoiceState, string> = {
  idle: "Hold to talk",
  listening: "Listening…",
  transcribing: "Transcribing…",
  thinking: "Thinking…",
  speaking: "Speaking…",
  error: "Error — tap to reset",
};

function orbRingClass(state: VoiceState): string {
  switch (state) {
    case "listening":
      return "shadow-[0_0_0_6px_rgba(212,165,116,0.18),0_0_40px_8px_rgba(212,165,116,0.45)] animate-pulse";
    case "thinking":
    case "transcribing":
      return "shadow-[0_0_0_4px_rgba(212,165,116,0.18),0_0_30px_4px_rgba(212,165,116,0.30)]";
    case "speaking":
      return "shadow-[0_0_0_4px_rgba(94,234,212,0.20),0_0_30px_6px_rgba(94,234,212,0.35)]";
    case "error":
      return "shadow-[0_0_0_4px_rgba(224,82,82,0.25),0_0_24px_4px_rgba(224,82,82,0.35)]";
    default:
      return "shadow-[0_0_0_2px_rgba(212,165,116,0.12),0_0_20px_2px_rgba(212,165,116,0.15)]";
  }
}

function orbGradient(state: VoiceState): string {
  switch (state) {
    case "speaking":
      return "from-[#5eead4] via-[#a78bfa] to-[#7dd3fc]";
    case "error":
      return "from-[#e05252] via-[#7c1f1f] to-[#3a0d0d]";
    case "thinking":
    case "transcribing":
      return "from-[#d4a574] via-[#8b6fb0] to-[#4a7c9b]";
    case "listening":
      return "from-[#e8c49a] via-[#d4a574] to-[#8b6fb0]";
    default:
      return "from-[#d4a574]/70 via-[#8b6fb0]/40 to-[#4a7c9b]/40";
  }
}

export default function NeuroGridOrb({
  state,
  disabled,
  onPointerDown,
  onPointerUp,
  onClick,
}: Props) {
  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={(e) => {
        e.preventDefault();
        if (!disabled) onPointerDown();
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        if (!disabled) onPointerUp();
      }}
      onPointerLeave={() => {
        if (state === "listening") onPointerUp();
      }}
      onClick={(e) => {
        e.preventDefault();
        onClick();
      }}
      className={`group relative flex items-center gap-3 rounded-full bg-surface/90 backdrop-blur border border-border-medium pl-2 pr-4 py-2 transition-all hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-50`}
      title="Hold to speak"
    >
      <span
        aria-hidden
        className={`block w-10 h-10 rounded-full bg-gradient-to-br ${orbGradient(state)} ${orbRingClass(state)} transition-all`}
      />
      <span className="font-serif text-sm text-text-primary tracking-wide whitespace-nowrap">
        {STATE_LABELS[state]}
      </span>
    </button>
  );
}
