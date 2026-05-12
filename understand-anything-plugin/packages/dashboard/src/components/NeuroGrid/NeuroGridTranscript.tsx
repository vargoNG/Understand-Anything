import type { TranscriptTurn } from "../../voice/types";

interface Props {
  readonly turns: ReadonlyArray<TranscriptTurn>;
  readonly error: string | null;
  readonly onClear: () => void;
}

const MAX_VISIBLE = 6;

export default function NeuroGridTranscript({ turns, error, onClear }: Props) {
  if (turns.length === 0 && !error) return null;
  const visible = turns.slice(-MAX_VISIBLE);

  return (
    <div className="w-[320px] max-h-[60vh] rounded-lg border border-border-subtle bg-surface/95 backdrop-blur shadow-xl p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
          neuroGrid transcript
        </span>
        <button
          type="button"
          onClick={onClear}
          className="text-[10px] text-text-muted hover:text-accent transition-colors"
        >
          Clear
        </button>
      </div>
      <div className="flex-1 overflow-auto flex flex-col gap-2 pr-1">
        {visible.map((turn, idx) => (
          <div
            key={`${turn.at}-${idx}`}
            className={`text-sm leading-snug rounded-md px-3 py-2 ${
              turn.role === "user"
                ? "bg-elevated text-text-primary border border-border-subtle self-end max-w-[90%]"
                : "bg-accent/10 text-text-primary border border-accent/30 self-start max-w-[90%]"
            }`}
          >
            <span className="block text-[10px] uppercase tracking-wider text-text-muted mb-0.5">
              {turn.role === "user" ? "You" : "neuroGrid"}
            </span>
            {turn.text}
          </div>
        ))}
        {error && (
          <div className="text-xs text-red-300 bg-red-900/30 border border-red-700/50 rounded-md px-3 py-2">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
