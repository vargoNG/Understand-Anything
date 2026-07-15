import { assertCents, percentOf, usd } from './money.js';
import type { Cents, RuleTrack } from './types.js';

/** D1 Application Fee: $7,000 flat, all project sizes, non-refundable (p32). */
export const D1_APPLICATION_FEE: Cents = usd(7_000);

/** M2 DPP Entry Milestone rate: $8,000 per MW, cash or Letter of Credit (p28). */
export const M2_RATE_PER_MW: Cents = usd(8_000);

/** Post-2024 M3 floor rate: $1,000 per MW (p47). */
export const M3_FLOOR_RATE_PER_MW: Cents = usd(1_000);

/** PGIA fallback rate when M3/M4 were never calculated: $8,000 per MW (p81). */
export const PGIA_FALLBACK_RATE_PER_MW: Cents = usd(8_000);

/** Suspension-recovery floor: up-front payment is the greater of NU cost or $5M (p123). */
export const SUSPENSION_RECOVERY_FLOOR: Cents = usd(5_000_000);

/** Flat deposit for Optional / Replacement / Surplus studies and DER AFS (p30, p74, p114, p118, p133). */
export const ALTERNATE_PATH_STUDY_DEPOSIT: Cents = usd(60_000);

function assertMw(mw: number): void {
  if (!Number.isFinite(mw) || mw <= 0) {
    throw new RangeError(`project size must be a positive MW figure, got ${mw}`);
  }
}

/**
 * Table 4-1: D2 DPP Study Funding deposit by project size (p33). The bands
 * mix inclusivity ("< 6", "≥ 6 but ≤ 20", "> 500 but < 1000", "≥ 1000"),
 * so each edge is compared exactly as the manual states it.
 */
export function d2StudyDeposit(mw: number): Cents {
  assertMw(mw);
  if (mw < 6) return usd(50_000);
  if (mw <= 20) return usd(120_000);
  if (mw <= 50) return usd(180_000);
  if (mw <= 100) return usd(270_000);
  if (mw <= 200) return usd(320_000);
  if (mw <= 500) return usd(420_000);
  if (mw < 1000) return usd(530_000);
  return usd(640_000);
}

/** M2 DPP Entry Milestone: $8,000/MW (p28). */
export function m2EntryMilestone(mw: number): Cents {
  assertMw(mw);
  const amount = Math.round(M2_RATE_PER_MW * mw);
  assertCents(amount, 'M2');
  return amount;
}

export interface M3Input {
  readonly track: RuleTrack;
  /** Network Upgrades from the DPP Phase I SIS. Excludes Interconnection
   *  Facilities and Affected-System (external-to-MISO) upgrades (p47). */
  readonly phase1NetworkUpgrades: Cents;
  readonly m2Posted: Cents;
  readonly mw: number;
}

/**
 * M3 (DPP II) Milestone, due before the start of DPP Phase II (p47–48).
 *
 * - post-2024: greater of [20% × Phase I NU − M2] or [$1,000/MW], never < $0.
 * - pre-2024:  10% × Phase I NU − M2, never < $0. The manual states no
 *   per-MW floor for this track (flagged as an open question, p48).
 */
export function m3Milestone(input: M3Input): Cents {
  assertCents(input.phase1NetworkUpgrades, 'phase1NetworkUpgrades');
  assertCents(input.m2Posted, 'm2Posted');
  assertMw(input.mw);
  if (input.track === 'post-2024') {
    const percentBased = percentOf(input.phase1NetworkUpgrades, 20) - input.m2Posted;
    const perMwFloor = Math.round(M3_FLOOR_RATE_PER_MW * input.mw);
    return Math.max(percentBased, perMwFloor, 0);
  }
  return Math.max(percentOf(input.phase1NetworkUpgrades, 10) - input.m2Posted, 0);
}

export interface M4Input {
  readonly track: RuleTrack;
  /** Network Upgrades from the revised (DPP Phase II) SIS (p49). */
  readonly revisedNetworkUpgrades: Cents;
  readonly m2Posted: Cents;
  readonly m3Posted: Cents;
}

/**
 * M4 (DPP III) Milestone, due before the end of Decision Point II / start of
 * DPP Phase III (p49). 30% (post-2024) or 20% (pre-2024) of revised-SIS
 * Network Upgrades, less M2 and M3, never < $0. The calculation stays pinned
 * to DPP II results even if the IR was resized (≤10%) at DP II.
 */
export function m4Milestone(input: M4Input): Cents {
  assertCents(input.revisedNetworkUpgrades, 'revisedNetworkUpgrades');
  assertCents(input.m2Posted, 'm2Posted');
  assertCents(input.m3Posted, 'm3Posted');
  const percent = input.track === 'post-2024' ? 30 : 20;
  return Math.max(
    percentOf(input.revisedNetworkUpgrades, percent) - input.m2Posted - input.m3Posted,
    0,
  );
}

export interface TrueDownInput {
  readonly track: RuleTrack;
  readonly revisedNetworkUpgrades: Cents;
  readonly m2Posted: Cents;
  readonly m3Posted: Cents;
  readonly m4Posted: Cents;
}

/**
 * True-down refund, issued within 10 Business Days of the start of DPP
 * Phase III (p49–50):
 *
 * - post-2024: refund of (M3 + M4) above 30% of revised-SIS NU cost.
 * - pre-2024:  refund of (M2 + M3 + M4) above 20% of revised-SIS NU cost.
 */
export function trueDownRefund(input: TrueDownInput): Cents {
  assertCents(input.revisedNetworkUpgrades, 'revisedNetworkUpgrades');
  assertCents(input.m2Posted, 'm2Posted');
  assertCents(input.m3Posted, 'm3Posted');
  assertCents(input.m4Posted, 'm4Posted');
  if (input.track === 'post-2024') {
    const cap = percentOf(input.revisedNetworkUpgrades, 30);
    return Math.max(input.m3Posted + input.m4Posted - cap, 0);
  }
  const cap = percentOf(input.revisedNetworkUpgrades, 20);
  return Math.max(input.m2Posted + input.m3Posted + input.m4Posted - cap, 0);
}

/** PGIA fallback sizing for M3/M4 when not already calculated: $8,000/MW (p81). */
export function pgiaMilestoneFallback(mw: number): Cents {
  assertMw(mw);
  const amount = Math.round(PGIA_FALLBACK_RATE_PER_MW * mw);
  assertCents(amount, 'PGIA fallback');
  return amount;
}

/** Suspension-recovery up-front payment: greater of NU cost or $5M (p123). */
export function suspensionRecoveryPayment(networkUpgradeCost: Cents): Cents {
  assertCents(networkUpgradeCost, 'networkUpgradeCost');
  return Math.max(networkUpgradeCost, SUSPENSION_RECOVERY_FLOOR);
}
