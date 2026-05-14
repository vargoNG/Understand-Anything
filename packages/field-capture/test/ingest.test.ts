import { beforeEach, describe, expect, it } from 'vitest';
import { buildHarness, type FieldCaptureHarness } from '../src/wire.js';
import {
  asTenantId,
  asUserId,
} from '../src/lib/ids.js';
import { computeTwilioSignature } from '../src/ingest/twilio-signature.js';
import { fixedClock } from '../src/lib/clock.js';
import type { TwilioInboundPayload } from '../src/ingest/ingest-handler.js';

const AUTH_TOKEN = 'test-auth-token';
const WEBHOOK_URL = 'https://api.example.com/webhooks/twilio/sms';

const signedRequest = (params: TwilioInboundPayload) => {
  const stringParams: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'string') stringParams[k] = v;
  }
  return {
    fullUrl: WEBHOOK_URL,
    signature: computeTwilioSignature({
      authToken: AUTH_TOKEN,
      fullUrl: WEBHOOK_URL,
      params: stringParams,
    }),
    params,
  };
};

const setup = (): FieldCaptureHarness => {
  const h = buildHarness({
    twilioAuthToken: AUTH_TOKEN,
    clock: fixedClock(new Date('2026-05-12T15:00:00Z')),
  });
  h.users.register('+15125550100', asUserId('agent-1'), asTenantId('tenant-1'));
  return h;
};

describe('ingestSms', () => {
  let h: FieldCaptureHarness;
  beforeEach(() => {
    h = setup();
  });

  it('accepts a text SMS and enqueues extraction', async () => {
    const out = await h.ingest(
      signedRequest({
        MessageSid: 'SM1',
        From: '+15125550100',
        To: '+15125559999',
        Body: 'Met with Smith on Caddo.',
        NumMedia: '0',
      }),
    );
    expect(out.kind).toBe('accepted');
    if (out.kind !== 'accepted') return;
    expect(out.replayed).toBe(false);
    expect(out.enqueued).toBe('extract');
    expect(out.artifactKind).toBe('sms_text');
    expect(h.queue.size()).toBe(1);
  });

  it('accepts a voice MMS and enqueues transcription', async () => {
    const out = await h.ingest({
      ...signedRequest({
        MessageSid: 'SM2',
        From: '+15125550100',
        To: '+15125559999',
        Body: '',
        NumMedia: '1',
        MediaUrl0: 'https://api.twilio.com/Media/Foo',
        MediaContentType0: 'audio/ogg',
      }),
      mediaBody: {
        contentType: 'audio/ogg',
        body: new TextEncoder().encode('hello there'),
      },
    });
    expect(out.kind).toBe('accepted');
    if (out.kind !== 'accepted') return;
    expect(out.enqueued).toBe('transcribe');
    expect(out.artifactKind).toBe('sms_voice_memo');
    const artifact = await h.artifacts.get(out.captureArtifactId);
    expect(artifact?.processingStatus).toBe('transcribing');
    expect(artifact?.rawPayloadUrl).not.toBeNull();
  });

  it('is idempotent on MessageSid', async () => {
    const req = signedRequest({
      MessageSid: 'SM3',
      From: '+15125550100',
      To: '+15125559999',
      Body: 'Drive-by Jones parcel.',
      NumMedia: '0',
    });
    const a = await h.ingest(req);
    const b = await h.ingest(req);
    expect(a.kind).toBe('accepted');
    expect(b.kind).toBe('accepted');
    if (a.kind !== 'accepted' || b.kind !== 'accepted') return;
    expect(a.captureArtifactId).toBe(b.captureArtifactId);
    expect(b.replayed).toBe(true);
    // Crucially: only ONE job was enqueued despite the duplicate POST.
    expect(h.queue.size()).toBe(1);
  });

  it('rejects an unsigned request', async () => {
    const out = await h.ingest({
      fullUrl: WEBHOOK_URL,
      signature: null,
      params: {
        MessageSid: 'SM4',
        From: '+15125550100',
        To: '+15125559999',
        Body: 'no sig',
        NumMedia: '0',
      },
    });
    expect(out.kind).toBe('unauthorized');
  });

  it('rejects a bad signature', async () => {
    const out = await h.ingest({
      fullUrl: WEBHOOK_URL,
      signature: 'totally-bogus',
      params: {
        MessageSid: 'SM5',
        From: '+15125550100',
        To: '+15125559999',
        Body: 'bad sig',
        NumMedia: '0',
      },
    });
    expect(out.kind).toBe('unauthorized');
  });

  it('rejects unknown senders', async () => {
    const out = await h.ingest(
      signedRequest({
        MessageSid: 'SM6',
        From: '+19999999999',
        To: '+15125559999',
        Body: 'who am i',
        NumMedia: '0',
      }),
    );
    expect(out.kind).toBe('rejected');
    if (out.kind !== 'rejected') return;
    expect(out.reason).toBe('unknown_sender');
  });
});
