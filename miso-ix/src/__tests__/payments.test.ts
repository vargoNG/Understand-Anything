import { describe, expect, it } from 'vitest';
import {
  D1_APPLICATION_FEE,
  d2StudyDeposit,
  m2EntryMilestone,
  m3Milestone,
  m4Milestone,
  pgiaMilestoneFallback,
  suspensionRecoveryPayment,
  trueDownRefund,
} from '../payments.js';
import { usd } from '../money.js';
import { ruleTrackFor, RULE_TRACK_CUTOFF } from '../track.js';

describe('rule track selection', () => {
  it('puts the cutoff date itself on the post-2024 track ("on or after")', () => {
    expect(ruleTrackFor(RULE_TRACK_CUTOFF)).toBe('post-2024');
    expect(ruleTrackFor('2024-01-21')).toBe('pre-2024');
    expect(ruleTrackFor('2025-03-01')).toBe('post-2024');
  });

  it('rejects malformed dates', () => {
    expect(() => ruleTrackFor('01/22/2024')).toThrow(RangeError);
    expect(() => ruleTrackFor('2024-13-01')).toThrow(RangeError);
  });
});

describe('D1 and D2 (p32–33)', () => {
  it('D1 is $7,000 flat', () => {
    expect(D1_APPLICATION_FEE).toBe(usd(7_000));
  });

  it('reproduces Table 4-1 including band edges', () => {
    expect(d2StudyDeposit(5.9)).toBe(usd(50_000));
    expect(d2StudyDeposit(6)).toBe(usd(120_000));
    expect(d2StudyDeposit(20)).toBe(usd(120_000));
    expect(d2StudyDeposit(20.1)).toBe(usd(180_000));
    expect(d2StudyDeposit(50)).toBe(usd(180_000));
    expect(d2StudyDeposit(100)).toBe(usd(270_000));
    expect(d2StudyDeposit(200)).toBe(usd(320_000));
    expect(d2StudyDeposit(500)).toBe(usd(420_000));
    expect(d2StudyDeposit(999.9)).toBe(usd(530_000));
    expect(d2StudyDeposit(1000)).toBe(usd(640_000));
    expect(d2StudyDeposit(2400)).toBe(usd(640_000));
  });

  it('rejects non-positive sizes', () => {
    expect(() => d2StudyDeposit(0)).toThrow(RangeError);
    expect(() => d2StudyDeposit(-5)).toThrow(RangeError);
  });
});

describe('M2 (p28)', () => {
  it('is $8,000 per MW', () => {
    expect(m2EntryMilestone(200)).toBe(usd(1_600_000));
    expect(m2EntryMilestone(150.5)).toBe(usd(1_204_000));
  });
});

describe('M3 (p47–48)', () => {
  const nu = usd(50_000_000);
  const m2 = usd(1_600_000); // 200 MW × $8,000

  it('post-2024: 20% of Phase I NU less M2', () => {
    expect(
      m3Milestone({ track: 'post-2024', phase1NetworkUpgrades: nu, m2Posted: m2, mw: 200 }),
    ).toBe(usd(8_400_000)); // 10M − 1.6M
  });

  it('post-2024: $1,000/MW floor binds when the percent-based amount is smaller', () => {
    expect(
      m3Milestone({
        track: 'post-2024',
        phase1NetworkUpgrades: usd(5_000_000),
        m2Posted: m2,
        mw: 200,
      }),
    ).toBe(usd(200_000)); // max(1M − 1.6M, $1,000 × 200)
  });

  it('pre-2024: 10% of Phase I NU less M2, floored at $0, no per-MW floor', () => {
    expect(
      m3Milestone({ track: 'pre-2024', phase1NetworkUpgrades: nu, m2Posted: m2, mw: 200 }),
    ).toBe(usd(3_400_000)); // 5M − 1.6M
    expect(
      m3Milestone({
        track: 'pre-2024',
        phase1NetworkUpgrades: usd(5_000_000),
        m2Posted: m2,
        mw: 200,
      }),
    ).toBe(0);
  });
});

describe('M4 (p49)', () => {
  const revised = usd(60_000_000);
  const m2 = usd(1_600_000);
  const m3 = usd(8_400_000);

  it('post-2024: 30% of revised NU less M2 and M3', () => {
    expect(
      m4Milestone({ track: 'post-2024', revisedNetworkUpgrades: revised, m2Posted: m2, m3Posted: m3 }),
    ).toBe(usd(8_000_000)); // 18M − 10M
  });

  it('pre-2024: 20% of revised NU less M2 and M3, floored at $0', () => {
    expect(
      m4Milestone({ track: 'pre-2024', revisedNetworkUpgrades: revised, m2Posted: m2, m3Posted: m3 }),
    ).toBe(usd(2_000_000)); // 12M − 10M
    expect(
      m4Milestone({
        track: 'pre-2024',
        revisedNetworkUpgrades: usd(10_000_000),
        m2Posted: m2,
        m3Posted: m3,
      }),
    ).toBe(0);
  });
});

describe('true-down (p49–50)', () => {
  it('post-2024: refunds (M3 + M4) above 30% of revised NU', () => {
    expect(
      trueDownRefund({
        track: 'post-2024',
        revisedNetworkUpgrades: usd(40_000_000), // cap = 12M
        m2Posted: usd(1_600_000),
        m3Posted: usd(8_400_000),
        m4Posted: usd(8_000_000),
      }),
    ).toBe(usd(4_400_000)); // 16.4M − 12M
  });

  it('pre-2024: refunds (M2 + M3 + M4) above 20% of revised NU', () => {
    expect(
      trueDownRefund({
        track: 'pre-2024',
        revisedNetworkUpgrades: usd(40_000_000), // cap = 8M
        m2Posted: usd(1_600_000),
        m3Posted: usd(3_400_000),
        m4Posted: usd(5_000_000),
      }),
    ).toBe(usd(2_000_000)); // 10M − 8M
  });

  it('returns $0 when posted milestones sit under the cap', () => {
    expect(
      trueDownRefund({
        track: 'post-2024',
        revisedNetworkUpgrades: usd(100_000_000),
        m2Posted: usd(1_600_000),
        m3Posted: usd(8_400_000),
        m4Posted: usd(8_000_000),
      }),
    ).toBe(0);
  });
});

describe('post-GIA amounts', () => {
  it('PGIA fallback sizes M3/M4 at $8,000/MW (p81)', () => {
    expect(pgiaMilestoneFallback(120)).toBe(usd(960_000));
  });

  it('suspension recovery is the greater of NU cost or $5M (p123)', () => {
    expect(suspensionRecoveryPayment(usd(2_000_000))).toBe(usd(5_000_000));
    expect(suspensionRecoveryPayment(usd(12_000_000))).toBe(usd(12_000_000));
  });
});
