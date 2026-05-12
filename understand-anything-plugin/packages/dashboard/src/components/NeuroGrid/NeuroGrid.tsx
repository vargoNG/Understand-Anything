import { useCallback, useEffect, useState } from "react";
import { useDashboardStore } from "../../store";
import {
  clearCredentials,
  credentialsComplete,
  loadCredentials,
  saveCredentials,
} from "../../voice/credentials";
import type { VoiceCredentials } from "../../voice/types";
import { useVoiceAgent } from "../../voice/useVoiceAgent";
import NeuroGridOrb from "./NeuroGridOrb";
import NeuroGridSettings from "./NeuroGridSettings";
import NeuroGridTranscript from "./NeuroGridTranscript";

export default function NeuroGrid() {
  const graph = useDashboardStore((s) => s.graph);
  const [credentials, setCredentials] = useState<VoiceCredentials>(() => loadCredentials());
  const [settingsOpen, setSettingsOpen] = useState(false);

  const isConfigured = credentialsComplete(credentials);
  const agent = useVoiceAgent(isConfigured ? credentials : null);

  useEffect(() => {
    if (!isConfigured && graph && agent.transcript.length === 0) {
      setSettingsOpen(true);
    }
  }, [isConfigured, graph, agent.transcript.length]);

  const handleSave = useCallback((next: VoiceCredentials) => {
    saveCredentials(next);
    setCredentials(next);
    setSettingsOpen(false);
  }, []);

  const handleClear = useCallback(() => {
    clearCredentials();
    setCredentials(loadCredentials());
    setSettingsOpen(false);
    agent.clearTranscript();
  }, [agent]);

  const handleOrbClick = useCallback(() => {
    if (!isConfigured || agent.state === "error") {
      setSettingsOpen(true);
    }
  }, [isConfigured, agent.state]);

  const handlePointerDown = useCallback(() => {
    if (!isConfigured) {
      setSettingsOpen(true);
      return;
    }
    agent.startTurn();
  }, [isConfigured, agent]);

  const handlePointerUp = useCallback(() => {
    if (agent.state === "listening") agent.finishTurn();
  }, [agent]);

  if (!graph) return null;

  return (
    <>
      <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3 pointer-events-none">
        <div className="pointer-events-auto">
          <NeuroGridTranscript
            turns={agent.transcript}
            error={agent.error}
            onClear={agent.clearTranscript}
          />
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="w-9 h-9 rounded-full bg-surface/90 border border-border-subtle text-text-muted hover:text-accent hover:border-accent/60 transition-colors flex items-center justify-center"
            title="neuroGrid settings"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 0 0-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 0 0-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 0 0-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 0 0-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 0 0 1.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"
              />
            </svg>
          </button>
          <NeuroGridOrb
            state={agent.state}
            disabled={!isConfigured}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onClick={handleOrbClick}
          />
        </div>
      </div>

      {settingsOpen && (
        <NeuroGridSettings
          initial={credentials}
          onSave={handleSave}
          onCancel={() => setSettingsOpen(false)}
          onClear={isConfigured ? handleClear : undefined}
        />
      )}
    </>
  );
}
