import { describe, expect, it } from 'vitest';
import {
  ifControlPercentAtGiaExecution,
  requiredAcres,
  SITE_CONTROL_CHECKPOINTS,
} from '../site-control.js';

describe('Table 5-1 acreage (p42)', () => {
  it('computes per-fuel requirements', () => {
    expect(requiredAcres([{ fuel: 'wind', mw: 100 }])).toBe(5_000);
    expect(requiredAcres([{ fuel: 'solar', mw: 100 }])).toBe(500);
    expect(requiredAcres([{ fuel: 'battery', mw: 100 }])).toBe(10);
    expect(requiredAcres([{ fuel: 'conventional', mw: 100 }])).toBe(10); // flat, size-independent
    expect(requiredAcres([{ fuel: 'conventional', mw: 900 }])).toBe(10);
  });

  it('sums constituent fuel types for hybrid facilities', () => {
    expect(
      requiredAcres([
        { fuel: 'solar', mw: 200 },
        { fuel: 'battery', mw: 50 },
      ]),
    ).toBe(1_005);
  });

  it('stays exact for battery fractions that would drift in floats', () => {
    // 0.1 acres/MW × 300 MW must be exactly 30, not 30.000000000000004.
    expect(requiredAcres([{ fuel: 'battery', mw: 300 }])).toBe(30);
  });

  it('rejects empty facilities and non-positive sizes', () => {
    expect(() => requiredAcres([])).toThrow(RangeError);
    expect(() => requiredAcres([{ fuel: 'wind', mw: 0 }])).toThrow(RangeError);
  });
});

describe('track-dependent control percentages (p43–44)', () => {
  it('requires 100% IF control at GIA execution post-2024, 50% before', () => {
    expect(ifControlPercentAtGiaExecution('post-2024')).toBe(100);
    expect(ifControlPercentAtGiaExecution('pre-2024')).toBe(50);
  });
});

describe('checkpoints (p40, p43–44)', () => {
  it('defines the three dated proofs with the initial one anchored −90 CD to kickoff', () => {
    expect(SITE_CONTROL_CHECKPOINTS.map((c) => c.id)).toEqual([
      'initial',
      'decision-point-2',
      'gia-execution',
    ]);
    expect(SITE_CONTROL_CHECKPOINTS[0].offsetCalendarDays).toBe(-90);
  });
});
