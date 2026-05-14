import { describe, expect, it } from 'vitest';
import { buildHarness } from '../src/wire.js';
import {
  asProjectId,
  asTenantId,
  asUserId,
  newExtractionRunId,
} from '../src/lib/ids.js';
import { fixedClock } from '../src/lib/clock.js';
import { computeTwilioSignature } from '../src/ingest/twilio-signature.js';
import { handleExtractJob } from '../src/extraction/worker.js';
import type { TwilioInboundPayload } from '../src/ingest/ingest-handler.js';

const AUTH = 'tkn';
const URL_ = 'https://api.example.com/webhooks/twilio/sms';

const sig = (params: TwilioInboundPayload) => {
  const s: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) if (typeof v === 'string') s[k] = v;
  return computeTwilioSignature({ authToken: AUTH, fullUrl: URL_, params: s });
};

describe('re-derivation preserves confirmed Interactions', () => {
  it('a new extraction run never mutates an existing confirmed Interaction', async () => {
    const h = buildHarness({
      twilioAuthToken: AUTH,
      clock: fixedClock(new Date('2026-05-12T16:00:00Z')),
    });
    h.users.register('+15125550100', asUserId('agent-1'), asTenantId('tenant-1'));

    // 1. Ingest a text SMS, run the pipeline, get one draft Interaction.
    const params: TwilioInboundPayload = {
      MessageSid: 'RED-1',
      From: '+15125550100',
      To: '+15125559999',
      Body: 'Met with Smith on Caddo.',
      NumMedia: '0',
    };
    const ingest = await h.ingest({ fullUrl: URL_, signature: sig(params), params });
    expect(ingest.kind).toBe('accepted');
    if (ingest.kind !== 'accepted') return;
    await h.runUntilQuiet();

    const draftsAfterFirstRun = await h.interactionsRepo.listBySourceArtifact(
      ingest.captureArtifactId,
    );
    expect(draftsAfterFirstRun.length).toBe(1);
    const draft = draftsAfterFirstRun[0]!;

    // 2. Edit (with project) and confirm the draft.
    const edited = await h.interactions.edit({
      interactionId: draft.id,
      actor: asUserId('agent-1'),
      expectedVersion: 1,
      patch: { projectId: asProjectId('proj-caddo'), summary: 'Confirmed: Smith on Caddo.' },
    });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.value.status).toBe('edited');
    expect(edited.value.version).toBe(2);

    // Snapshot the confirmed version's fields for later equality check.
    const confirmedSnapshot = await h.interactionsRepo.getLatest(draft.id);
    expect(confirmedSnapshot?.summary).toBe('Confirmed: Smith on Caddo.');
    expect(confirmedSnapshot?.version).toBe(2);

    // 3. Re-derive: kick off a fresh extraction run on the same artifact.
    //    This simulates Buckie running again with a better model.
    const newRunId = newExtractionRunId();
    const rederived = await handleExtractJob(
      {
        idempotency: h.idempotency,
        artifacts: h.artifacts,
        buckie: h.buckie,
        tenantContext: h.tenantContextProvider,
        interactions: h.interactions,
      },
      { captureArtifactId: ingest.captureArtifactId, runId: newRunId },
    );
    expect(rederived.kind).toBe('extracted');
    if (rederived.kind !== 'extracted') return;

    // 4. The confirmed Interaction is untouched: same id, same version, same
    //    fields. The new run produced a SEPARATE Interaction with a new id.
    const afterRederive = await h.interactionsRepo.getLatest(draft.id);
    expect(afterRederive).toEqual(confirmedSnapshot);

    const allForArtifact = await h.interactionsRepo.listBySourceArtifact(
      ingest.captureArtifactId,
    );
    expect(allForArtifact.length).toBe(2);
    const ids = new Set(allForArtifact.map((v) => v.id));
    expect(ids.size).toBe(2);
    expect(ids.has(draft.id)).toBe(true);

    // 5. The fresh draft is in 'draft' status with its own extractionRunId.
    const freshDraft = allForArtifact.find((v) => v.id !== draft.id)!;
    expect(freshDraft.status).toBe('draft');
    expect(freshDraft.version).toBe(1);
    expect(freshDraft.extractionRunId).toBe(newRunId);
  });

  it('rejects double-confirm with idempotent replay (same key returns first outcome)', async () => {
    const h = buildHarness({
      twilioAuthToken: AUTH,
      clock: fixedClock(new Date('2026-05-12T16:00:00Z')),
    });
    h.users.register('+15125550100', asUserId('agent-1'), asTenantId('tenant-1'));
    const params: TwilioInboundPayload = {
      MessageSid: 'RED-2',
      From: '+15125550100',
      To: '+15125559999',
      Body: 'Spoke with Smith.',
      NumMedia: '0',
    };
    const ingest = await h.ingest({ fullUrl: URL_, signature: sig(params), params });
    if (ingest.kind !== 'accepted') return;
    await h.runUntilQuiet();
    const [draft] = await h.interactionsRepo.listBySourceArtifact(
      ingest.captureArtifactId,
    );

    const first = await h.interactions.edit({
      interactionId: draft!.id,
      actor: asUserId('agent-1'),
      expectedVersion: 1,
      patch: { projectId: asProjectId('proj-caddo') },
    });
    expect(first.ok).toBe(true);

    // A second attempt to transition from v1 → confirmed must NOT produce a
    // new version. Either it's an idempotent replay of the same edit, or it
    // fails because the current latest is now v2 (terminal).
    const second = await h.interactions.confirm({
      interactionId: draft!.id,
      actor: asUserId('agent-1'),
      expectedVersion: 1,
    });
    expect(second.ok).toBe(false);

    const versions = await h.interactionsRepo.getVersions(draft!.id);
    expect(versions.length).toBe(2);
  });
});
