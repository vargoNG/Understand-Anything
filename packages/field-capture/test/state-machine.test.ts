import { describe, expect, it } from 'vitest';
import {
  applyTransition,
  type TransitionCommand,
} from '../src/interactions/state-machine.js';
import type { InteractionVersion } from '../src/domain/interaction.js';
import {
  asProjectId,
  asTenantId,
  asUserId,
  newCaptureArtifactId,
  newInteractionId,
} from '../src/lib/ids.js';

const baseDraft = (overrides: Partial<InteractionVersion> = {}): InteractionVersion => ({
  id: newInteractionId(),
  tenantId: asTenantId('tenant-1'),
  version: 1,
  status: 'draft',
  projectId: asProjectId('proj-1'),
  context: 'land',
  kind: 'meeting',
  occurredAt: new Date('2026-05-12T10:00:00Z'),
  summary: 'Met with Mr. Smith on the Caddo project.',
  sourceArtifactIds: [newCaptureArtifactId()],
  extractionRunId: null,
  confidence: 0.7,
  fieldConfidence: {},
  participants: [],
  objectReferences: [],
  commitments: [],
  details: {},
  confirmedBy: null,
  confirmedAt: null,
  createdAt: new Date('2026-05-12T10:30:00Z'),
  ...overrides,
});

const at = new Date('2026-05-12T11:00:00Z');
const actor = asUserId('user-1');

describe('applyTransition', () => {
  it('draft → confirmed bumps version, sets confirmedBy/At', () => {
    const draft = baseDraft();
    const r = applyTransition(draft, { kind: 'confirm', actor, at });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.version).toBe(2);
    expect(r.value.status).toBe('confirmed');
    expect(r.value.confirmedBy).toBe(actor);
    expect(r.value.confirmedAt).toEqual(at);
  });

  it('draft → rejected is allowed without a project', () => {
    const draft = baseDraft({ projectId: null });
    const r = applyTransition(draft, { kind: 'reject', actor, at });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.status).toBe('rejected');
  });

  it('draft → confirmed requires a project', () => {
    const draft = baseDraft({ projectId: null });
    const r = applyTransition(draft, { kind: 'confirm', actor, at });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.kind).toBe('project_required');
  });

  it('draft → edited applies the patch and bumps version', () => {
    const draft = baseDraft();
    const cmd: TransitionCommand = {
      kind: 'edit',
      actor,
      at,
      patch: { summary: 'Corrected summary', projectId: asProjectId('proj-2') },
    };
    const r = applyTransition(draft, cmd);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.status).toBe('edited');
    expect(r.value.summary).toBe('Corrected summary');
    expect(r.value.projectId).toBe('proj-2');
  });

  it('rejects transitions out of confirmed (terminal)', () => {
    const confirmed = baseDraft({ version: 2, status: 'confirmed' });
    for (const cmd of [
      { kind: 'confirm', actor, at } as TransitionCommand,
      { kind: 'reject', actor, at } as TransitionCommand,
      { kind: 'edit', actor, at, patch: { summary: 'x' } } as TransitionCommand,
    ]) {
      const r = applyTransition(confirmed, cmd);
      expect(r.ok).toBe(false);
      if (r.ok) continue;
      expect(r.error.kind).toBe('terminal_state');
    }
  });

  it('rejects transitions out of edited and rejected (terminal)', () => {
    for (const status of ['edited', 'rejected'] as const) {
      const terminal = baseDraft({ version: 2, status });
      const r = applyTransition(terminal, { kind: 'confirm', actor, at });
      expect(r.ok).toBe(false);
      if (r.ok) continue;
      expect(r.error.kind).toBe('terminal_state');
    }
  });

  it('never mutates the input version', () => {
    const draft = baseDraft();
    const snapshot = structuredClone({ ...draft, occurredAt: draft.occurredAt.toISOString() });
    applyTransition(draft, { kind: 'confirm', actor, at });
    expect({ ...draft, occurredAt: draft.occurredAt.toISOString() }).toEqual(snapshot);
  });
});
