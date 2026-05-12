import { useState } from "react";
import type { VoiceCredentials } from "../../voice/types";
import { DEFAULT_ELEVENLABS_VOICE_ID } from "../../voice/types";

interface Props {
  readonly initial: VoiceCredentials;
  readonly onSave: (credentials: VoiceCredentials) => void;
  readonly onCancel: () => void;
  readonly onClear?: () => void;
}

export default function NeuroGridSettings({ initial, onSave, onCancel, onClear }: Props) {
  const [draft, setDraft] = useState<VoiceCredentials>(initial);

  const update = <K extends keyof VoiceCredentials>(key: K, value: VoiceCredentials[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const fields: Array<{
    key: keyof VoiceCredentials;
    label: string;
    placeholder: string;
    secret: boolean;
    hint: string;
  }> = [
    {
      key: "anthropicKey",
      label: "Anthropic API Key",
      placeholder: "sk-ant-…",
      secret: true,
      hint: "Used for Claude reasoning + tool calls.",
    },
    {
      key: "deepgramKey",
      label: "Deepgram API Key",
      placeholder: "dg-…",
      secret: true,
      hint: "Used for speech-to-text (Nova-2).",
    },
    {
      key: "elevenLabsKey",
      label: "ElevenLabs API Key",
      placeholder: "xi-…",
      secret: true,
      hint: "Used for text-to-speech.",
    },
    {
      key: "elevenLabsVoiceId",
      label: "ElevenLabs Voice ID",
      placeholder: DEFAULT_ELEVENLABS_VOICE_ID,
      secret: false,
      hint: "Default is Rachel.",
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onMouseDown={onCancel}
    >
      <div
        className="w-full max-w-md rounded-lg border border-border-medium bg-surface shadow-2xl p-6"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="font-serif text-xl text-text-primary mb-1">neuroGrid</h2>
        <p className="text-text-muted text-sm mb-5">
          Bring your own API keys. They live in this browser tab only.
        </p>

        <div className="space-y-4">
          {fields.map((field) => (
            <label key={field.key} className="block">
              <span className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-1">
                {field.label}
              </span>
              <input
                type={field.secret ? "password" : "text"}
                value={draft[field.key]}
                onChange={(e) => update(field.key, e.target.value)}
                placeholder={field.placeholder}
                className="w-full px-3 py-2 rounded-md bg-elevated border border-border-subtle text-text-primary text-sm focus:outline-none focus:border-accent/60"
                autoComplete="off"
                spellCheck={false}
              />
              <span className="block text-[11px] text-text-muted mt-1">{field.hint}</span>
            </label>
          ))}
        </div>

        <div className="flex items-center justify-between mt-6">
          {onClear ? (
            <button
              type="button"
              onClick={onClear}
              className="text-xs text-text-muted hover:text-red-400 transition-colors"
            >
              Forget keys
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-3 py-1.5 rounded-md text-sm text-text-secondary hover:text-text-primary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onSave(draft)}
              className="px-3 py-1.5 rounded-md text-sm bg-accent/20 text-accent border border-accent/40 hover:bg-accent/30"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
