import { describe, expect, it } from 'vitest';
import { costIncreaseRefundEligible, withdrawalRefund } from '../refunds.js';
import { usd } from '../money.js';

describe('withdrawal refund waterfall (p33–34, p87–89)', () => {
  const base = {
    d2Remaining: usd(300_000),
    m2Posted: usd(1_600_000),
    m3Posted: usd(8_400_000),
    m4Posted: usd(8_000_000),
    actualStudyCost: usd(120_000),
  } as const;

  it('before Phase I entry: D2 and M2 refund in full', () => {
    const refund = withdrawalRefund({ ...base, track: 'post-2024', stage: 'before-phase-1' });
    expect(refund.d2Refund).toBe(usd(300_000));
    expect(refund.m2Refund).toBe(usd(1_600_000));
    expect(refund.m3Refund).toBe(0);
    expect(refund.m4Refund).toBe(0);
    expect(refund.totalRefund).toBe(usd(1_900_000));
  });

  it('by end of DP I: M2 at 40% (post) / 50% (pre); D2 less study cost', () => {
    const post = withdrawalRefund({ ...base, track: 'post-2024', stage: 'by-end-of-dp1' });
    expect(post.m2Refund).toBe(usd(640_000));
    expect(post.d2Refund).toBe(usd(180_000));

    const pre = withdrawalRefund({ ...base, track: 'pre-2024', stage: 'by-end-of-dp1' });
    expect(pre.m2Refund).toBe(usd(800_000));
  });

  it('by end of DP II: M2 at risk, M3 refunds 100%', () => {
    const refund = withdrawalRefund({ ...base, track: 'post-2024', stage: 'by-end-of-dp2' });
    expect(refund.m2Refund).toBe(0);
    expect(refund.m3Refund).toBe(usd(8_400_000));
    expect(refund.d2Refund).toBe(usd(180_000));
  });

  it('after DPP III entry: everything is at risk', () => {
    const refund = withdrawalRefund({ ...base, track: 'post-2024', stage: 'after-dpp3-entry' });
    expect(refund.totalRefund).toBe(0);
  });

  it('D2 refund never goes negative when study cost exceeds the balance', () => {
    const refund = withdrawalRefund({
      ...base,
      actualStudyCost: usd(500_000),
      track: 'post-2024',
      stage: 'by-end-of-dp1',
    });
    expect(refund.d2Refund).toBe(0);
  });
});

describe('cost-increase refund triggers (§6.2.11, p88–90)', () => {
  const base = {
    mw: 200,
    causedByStudyError: true,
  } as const;

  it('post-2024 phase2-vs-phase1 requires >50% AND >$10,000/MW', () => {
    // 60% jump and $30,000/MW: both conditions hold.
    expect(
      costIncreaseRefundEligible({
        ...base,
        track: 'post-2024',
        interval: 'phase2-vs-phase1',
        priorEstimate: usd(10_000_000),
        newEstimate: usd(16_000_000),
      }),
    ).toBe(true);

    // 60% jump but only $3,000/MW: percentage alone is not enough (AND, not OR).
    expect(
      costIncreaseRefundEligible({
        ...base,
        track: 'post-2024',
        interval: 'phase2-vs-phase1',
        priorEstimate: usd(1_000_000),
        newEstimate: usd(1_600_000),
      }),
    ).toBe(false);

    // Exactly 50% fails the strict > test on the post-2024 track.
    expect(
      costIncreaseRefundEligible({
        ...base,
        track: 'post-2024',
        interval: 'phase2-vs-phase1',
        priorEstimate: usd(10_000_000),
        newEstimate: usd(15_000_000),
      }),
    ).toBe(false);
  });

  it('pre-2024 phase2-vs-phase1 is inclusive (≥50%)', () => {
    expect(
      costIncreaseRefundEligible({
        ...base,
        track: 'pre-2024',
        interval: 'phase2-vs-phase1',
        priorEstimate: usd(10_000_000),
        newEstimate: usd(15_000_000),
      }),
    ).toBe(true);
  });

  it('pre-2024 phase3-vs-phase2 threshold is 25%, post-2024 is 35%', () => {
    const thirtyPercentJump = {
      ...base,
      interval: 'phase3-vs-phase2',
      priorEstimate: usd(10_000_000),
      newEstimate: usd(13_000_000),
    } as const;
    expect(costIncreaseRefundEligible({ ...thirtyPercentJump, track: 'pre-2024' })).toBe(true);
    expect(costIncreaseRefundEligible({ ...thirtyPercentJump, track: 'post-2024' })).toBe(false);
  });

  it('never triggers without the documented study-error attribution', () => {
    expect(
      costIncreaseRefundEligible({
        ...base,
        causedByStudyError: false,
        track: 'post-2024',
        interval: 'phase2-vs-phase1',
        priorEstimate: usd(10_000_000),
        newEstimate: usd(20_000_000),
      }),
    ).toBe(false);
  });

  it('never triggers on a decrease', () => {
    expect(
      costIncreaseRefundEligible({
        ...base,
        track: 'post-2024',
        interval: 'phase2-vs-phase1',
        priorEstimate: usd(10_000_000),
        newEstimate: usd(9_000_000),
      }),
    ).toBe(false);
  });
});
