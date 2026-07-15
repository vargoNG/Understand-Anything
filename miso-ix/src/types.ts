/**
 * Shared types for the MISO BPM-015-r32 generator interconnection (IX) rules engine.
 *
 * All monetary values are integer US cents. All rules are pure functions of
 * their inputs. Page citations refer to the printed "Page N of 199" of
 * BPM-015-r32 (effective Dec 15, 2025) — verify against the source PDF
 * before relying on any figure in a regulatory filing.
 */

/** Integer US cents. Every public function validates this with `assertCents`. */
export type Cents = number;

/**
 * The two parallel rulebooks, selected by whether the IR's application
 * deadline to enter the DPP falls before or on/after January 22, 2024
 * (BPM-015 p47–50, p87–89). This one flag drives M3%, M4%, the M2 refund %,
 * the true-down formula, and site-control percentages.
 */
export type RuleTrack = 'pre-2024' | 'post-2024';

/** ISO calendar date, `YYYY-MM-DD`. All date math is UTC and timezone-free. */
export type IsoDate = string;

/** Day-count convention. DP windows run in business days, studies in calendar days. */
export type DayCount = 'CD' | 'BD';

/** Generating-facility fuel types recognized by Table 5-1 (p42). */
export type FuelType = 'wind' | 'solar' | 'battery' | 'conventional';

/**
 * Where the IR is when it withdraws, relative to the two Decision Points.
 * Refundability decays monotonically across these stages (p33–34, p87–89).
 */
export type WithdrawalStage =
  | 'before-phase-1'
  | 'by-end-of-dp1'
  | 'by-end-of-dp2'
  | 'after-dpp3-entry';

/** Study intervals compared by the §6.2.11 cost-increase refund triggers (p88–90). */
export type CostIncreaseInterval =
  | 'phase2-vs-phase1'
  | 'phase3-vs-phase2'
  | 'facilities-study-vs-phase3';
