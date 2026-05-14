import { describe, expect, it } from 'vitest';
import {
  ExtractionOutputSchema,
  ExtractedInteractionSchema,
} from '../src/domain/buckie.js';

describe('Buckie extraction contract', () => {
  it('parses a minimal valid output', () => {
    const r = ExtractionOutputSchema.safeParse({
      interactions: [],
      trace: {
        model: 'm',
        promptVersion: 'p',
        latencyMs: 0,
        tokensIn: null,
        tokensOut: null,
        rawResponseRef: null,
      },
    });
    expect(r.success).toBe(true);
  });

  it('rejects confidence values outside [0, 1]', () => {
    const r = ExtractedInteractionSchema.safeParse({
      context: 'land',
      kind: 'meeting',
      occurredAt: '2026-05-12T10:00:00Z',
      summary: 'x',
      projectCandidate: null,
      participants: [],
      objectReferences: [],
      commitments: [],
      details: {},
      overallConfidence: 1.7,
      fieldConfidence: {},
    });
    expect(r.success).toBe(false);
  });

  it('rejects unknown interaction kinds', () => {
    const r = ExtractedInteractionSchema.safeParse({
      context: 'land',
      kind: 'gossip',
      occurredAt: '2026-05-12T10:00:00Z',
      summary: 'x',
      projectCandidate: null,
      participants: [],
      objectReferences: [],
      commitments: [],
      details: {},
      overallConfidence: 0.5,
      fieldConfidence: {},
    });
    expect(r.success).toBe(false);
  });

  it('rejects non-ISO occurredAt', () => {
    const r = ExtractedInteractionSchema.safeParse({
      context: 'land',
      kind: 'meeting',
      occurredAt: 'yesterday',
      summary: 'x',
      projectCandidate: null,
      participants: [],
      objectReferences: [],
      commitments: [],
      details: {},
      overallConfidence: 0.5,
      fieldConfidence: {},
    });
    expect(r.success).toBe(false);
  });
});
