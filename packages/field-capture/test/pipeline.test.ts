import { describe, expect, it } from 'vitest';
import { buildHarness } from '../src/wire.js';
import { asTenantId, asUserId } from '../src/lib/ids.js';
import { computeTwilioSignature } from '../src/ingest/twilio-signature.js';
import { fixedClock } from '../src/lib/clock.js';
import type { TwilioInboundPayload } from '../src/ingest/ingest-handler.js';

const AUTH = 'tkn';
const URL_ = 'https://api.example.com/webhooks/twilio/sms';

const sig = (params: TwilioInboundPayload) => {
  const s: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) if (typeof v === 'string') s[k] = v;
  return computeTwilioSignature({ authToken: AUTH, fullUrl: URL_, params: s });
};

const harness = () => {
  const h = buildHarness({
    twilioAuthToken: AUTH,
    clock: fixedClock(new Date('2026-05-12T16:00:00Z')),
  });
  h.users.register('+15125550100', asUserId('agent-1'), asTenantId('tenant-1'));
  return h;
};

describe('end-to-end pipeline (in-memory)', () => {
  it('text SMS flows ingest → extract → draft interaction', async () => {
    const h = harness();
    const params: TwilioInboundPayload = {
      MessageSid: 'E2E-1',
      From: '+15125550100',
      To: '+15125559999',
      Body: 'Met with Mr. Smith on the Caddo project. Drove past Jones parcel.',
      NumMedia: '0',
    };
    const out = await h.ingest({ fullUrl: URL_, signature: sig(params), params });
    expect(out.kind).toBe('accepted');
    if (out.kind !== 'accepted') return;

    const counts = await h.runUntilQuiet();
    expect(counts.transcribed).toBe(0);
    expect(counts.extracted).toBe(1);
    expect(h.queue.size()).toBe(0);

    const drafts = await h.interactionsRepo.listBySourceArtifact(out.captureArtifactId);
    expect(drafts.length).toBe(1);
    expect(drafts[0]!.status).toBe('draft');
    expect(drafts[0]!.summary).toContain('Smith');
  });

  it('voice MMS flows ingest → transcribe → extract → draft', async () => {
    const h = harness();
    const params: TwilioInboundPayload = {
      MessageSid: 'E2E-2',
      From: '+15125550100',
      To: '+15125559999',
      Body: '',
      NumMedia: '1',
      MediaUrl0: 'https://api.twilio.com/Media/X',
      MediaContentType0: 'audio/ogg',
    };
    const out = await h.ingest({
      fullUrl: URL_,
      signature: sig(params),
      params,
      mediaBody: {
        contentType: 'audio/ogg',
        body: new TextEncoder().encode(
          'Met with Mr. Smith on Caddo, asked for survey by Friday.',
        ),
      },
    });
    expect(out.kind).toBe('accepted');
    if (out.kind !== 'accepted') return;

    const counts = await h.runUntilQuiet();
    expect(counts.transcribed).toBe(1);
    expect(counts.extracted).toBe(1);

    const artifact = await h.artifacts.get(out.captureArtifactId);
    expect(artifact?.transcriptText).toContain('Caddo');
    expect(artifact?.processingStatus).toBe('extracted');

    const drafts = await h.interactionsRepo.listBySourceArtifact(out.captureArtifactId);
    expect(drafts.length).toBe(1);
    expect(drafts[0]!.status).toBe('draft');
  });
});
