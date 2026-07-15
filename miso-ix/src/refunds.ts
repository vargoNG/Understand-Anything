import { assertCents, percentOf } from './money.js';
import type { Cents, CostIncreaseInterval, RuleTrack, WithdrawalStage } from './types.js';

export interface WithdrawalRefundInput {
  readonly track: RuleTrack;
  readonly stage: WithdrawalStage;
  /** Unspent balance of the D2 study deposit at withdrawal. */
  readonly d2Remaining: Cents;
  readonly m2Posted: Cents;
  readonly m3Posted: Cents;
  readonly m4Posted: Cents;
  /** Actual study cost incurred for the phase in progress, deducted from D2. */
  readonly actualStudyCost: Cents;
}

export interface WithdrawalRefund {
  readonly d2Refund: Cents;
  readonly m2Refund: Cents;
  readonly m3Refund: Cents;
  readonly m4Refund: Cents;
  readonly totalRefund: Cents;
}

/**
 * The §4.2.4.6 / §6.2.11 withdrawal refund waterfall (p33–34, p87–89).
 * Refundability decays monotonically with the stage:
 *
 * - before Phase I entry: D2 remaining and M2 refunded 100%.
 * - by end of DP I:       D2 less actual study cost; M2 at 50% (pre) / 40% (post).
 * - by end of DP II:      D2 less actual study cost; M2 at risk; M3 refunded 100%.
 * - after DPP III entry:  M2, M3, M4 all at risk — nothing refunds here.
 */
export function withdrawalRefund(input: WithdrawalRefundInput): WithdrawalRefund {
  assertCents(input.d2Remaining, 'd2Remaining');
  assertCents(input.m2Posted, 'm2Posted');
  assertCents(input.m3Posted, 'm3Posted');
  assertCents(input.m4Posted, 'm4Posted');
  assertCents(input.actualStudyCost, 'actualStudyCost');

  const d2LessStudyCost = Math.max(input.d2Remaining - input.actualStudyCost, 0);

  let refund: Omit<WithdrawalRefund, 'totalRefund'>;
  switch (input.stage) {
    case 'before-phase-1':
      refund = { d2Refund: input.d2Remaining, m2Refund: input.m2Posted, m3Refund: 0, m4Refund: 0 };
      break;
    case 'by-end-of-dp1': {
      const m2Percent = input.track === 'pre-2024' ? 50 : 40;
      refund = {
        d2Refund: d2LessStudyCost,
        m2Refund: percentOf(input.m2Posted, m2Percent),
        m3Refund: 0,
        m4Refund: 0,
      };
      break;
    }
    case 'by-end-of-dp2':
      refund = { d2Refund: d2LessStudyCost, m2Refund: 0, m3Refund: input.m3Posted, m4Refund: 0 };
      break;
    case 'after-dpp3-entry':
      refund = { d2Refund: 0, m2Refund: 0, m3Refund: 0, m4Refund: 0 };
      break;
  }
  return {
    ...refund,
    totalRefund: refund.d2Refund + refund.m2Refund + refund.m3Refund + refund.m4Refund,
  };
}

interface CostIncreaseThreshold {
  readonly minPercentIncrease: number;
  /** Whether the percentage test is inclusive (≥) rather than strict (>). */
  readonly percentInclusive: boolean;
  readonly minIncreasePerMwUsd: number;
}

/**
 * §6.2.11 error-based cost-increase refund thresholds (p88–90). Both the
 * percentage AND the $/MW conditions must hold — the manual conjoins them.
 * The pre-2024 track defines no phase2-vs-phase1 error trigger in the traced
 * pages (its Phase I→II rule is an interval-delta variant, ≥50% / >$10k/MW).
 */
const COST_INCREASE_THRESHOLDS: Readonly<
  Record<RuleTrack, Partial<Record<CostIncreaseInterval, CostIncreaseThreshold>>>
> = {
  'post-2024': {
    'phase2-vs-phase1': { minPercentIncrease: 50, percentInclusive: false, minIncreasePerMwUsd: 10_000 },
    'phase3-vs-phase2': { minPercentIncrease: 35, percentInclusive: false, minIncreasePerMwUsd: 10_000 },
    'facilities-study-vs-phase3': { minPercentIncrease: 35, percentInclusive: false, minIncreasePerMwUsd: 10_000 },
  },
  'pre-2024': {
    'phase2-vs-phase1': { minPercentIncrease: 50, percentInclusive: true, minIncreasePerMwUsd: 10_000 },
    'phase3-vs-phase2': { minPercentIncrease: 25, percentInclusive: false, minIncreasePerMwUsd: 10_000 },
    'facilities-study-vs-phase3': { minPercentIncrease: 25, percentInclusive: false, minIncreasePerMwUsd: 10_000 },
  },
};

export interface CostIncreaseInput {
  readonly track: RuleTrack;
  readonly interval: CostIncreaseInterval;
  /** Network Upgrade cost estimate in the earlier study. Must be positive. */
  readonly priorEstimate: Cents;
  /** Network Upgrade cost estimate in the later study. */
  readonly newEstimate: Cents;
  readonly mw: number;
  /**
   * The refund only applies when the increase stems from a MISO /
   * Affected-System / TO error confirmed in documented correspondence
   * before the final study report posted (p88).
   */
  readonly causedByStudyError: boolean;
}

/**
 * Whether a withdrawing IC recovers its milestone payments under the
 * §6.2.11 cost-increase (Automatic Withdrawal Penalty context) triggers.
 */
export function costIncreaseRefundEligible(input: CostIncreaseInput): boolean {
  assertCents(input.priorEstimate, 'priorEstimate');
  assertCents(input.newEstimate, 'newEstimate');
  if (input.priorEstimate <= 0) {
    throw new RangeError(`priorEstimate must be positive, got ${input.priorEstimate}`);
  }
  if (!Number.isFinite(input.mw) || input.mw <= 0) {
    throw new RangeError(`mw must be positive, got ${input.mw}`);
  }
  if (!input.causedByStudyError) return false;

  const threshold = COST_INCREASE_THRESHOLDS[input.track][input.interval];
  if (threshold === undefined) return false;

  const increase = input.newEstimate - input.priorEstimate;
  if (increase <= 0) return false;

  const percentIncrease = (increase / input.priorEstimate) * 100;
  const increasePerMwUsd = increase / 100 / input.mw;

  const percentMet = threshold.percentInclusive
    ? percentIncrease >= threshold.minPercentIncrease
    : percentIncrease > threshold.minPercentIncrease;
  return percentMet && increasePerMwUsd > threshold.minIncreasePerMwUsd;
}
