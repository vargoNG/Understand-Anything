import { allocateProRata, assertCents, usd } from './money.js';
import type { Cents } from './types.js';

/**
 * §6.1.1.1.10 Network Upgrade Cost Allocation (p64–67).
 *
 * Only Network Upgrade cost is allocated. Interconnection Facilities are
 * project-owned and never allocated; Affected-System (external-to-MISO)
 * upgrades are excluded from the milestone cost basis entirely (p47, p65).
 */

export interface AllocatedShare {
  readonly projectId: string;
  readonly share: Cents;
}

function toShares(projectIds: readonly string[], shares: readonly Cents[]): AllocatedShare[] {
  return projectIds.map((projectId, i) => ({ projectId, share: shares[i] }));
}

export interface ThermalImpact {
  /** Which constrained facility this impact is measured against. */
  readonly constraintId: string;
  /** Distribution factor of the project on the constrained facility. */
  readonly df: number;
  /** Generator output (MW) in the model where the constraint occurs. */
  readonly genOutputMw: number;
}

export interface ThermalProject {
  readonly projectId: string;
  /**
   * Impacts on the constraints this upgrade mitigates. A project that does
   * not violate criteria on an element simply omits that constraint —
   * its MW impact there is 0 (p64).
   */
  readonly impacts: readonly ThermalImpact[];
}

/**
 * §6.1.1.1.10.1 Thermal allocation (p64): MW impact = DF × Gen Output.
 * Per project per constraint the highest MW impact is used; when a single
 * upgrade fixes multiple constraints, each project's highest contributions
 * are summed across those constraints (never averaged or double-counted).
 */
export function allocateThermal(
  upgradeCost: Cents,
  projects: readonly ThermalProject[],
): AllocatedShare[] {
  assertCents(upgradeCost, 'upgradeCost');
  const weights = projects.map((project) => {
    const highestByConstraint = new Map<string, number>();
    for (const impact of project.impacts) {
      const mwImpact = impact.df * impact.genOutputMw;
      if (!Number.isFinite(mwImpact) || mwImpact < 0) {
        throw new RangeError(
          `MW impact must be finite and non-negative, got ${mwImpact} for ${project.projectId}`,
        );
      }
      const current = highestByConstraint.get(impact.constraintId) ?? 0;
      if (mwImpact > current) highestByConstraint.set(impact.constraintId, mwImpact);
    }
    let total = 0;
    for (const value of highestByConstraint.values()) total += value;
    return total;
  });
  return toShares(
    projects.map((p) => p.projectId),
    allocateProRata(upgradeCost, weights),
  );
}

export interface VoltageProject {
  readonly projectId: string;
  /**
   * Voltage impact (ΔV) at the most-constrained bus under the most
   * constraining contingency, measured by backing the project out of the
   * model one at a time (p65).
   */
  readonly deltaV: number;
}

/** §6.1.1.1.10.2 Voltage allocation: pro-rata by voltage impact (p65). */
export function allocateVoltage(
  upgradeCost: Cents,
  projects: readonly VoltageProject[],
): AllocatedShare[] {
  assertCents(upgradeCost, 'upgradeCost');
  return toShares(
    projects.map((p) => p.projectId),
    allocateProRata(upgradeCost, projects.map((p) => p.deltaV)),
  );
}

export interface TransientStabilityProject {
  readonly projectId: string;
  /** Whether backing this project out resolves the instability (p65). */
  readonly destabilizing: boolean;
  readonly mwRequest: number;
}

/**
 * §6.1.1.1.10.3 Transient-stability allocation (p65): pro-rata over the
 * total MW request of destabilizing projects only.
 */
export function allocateTransientStability(
  upgradeCost: Cents,
  projects: readonly TransientStabilityProject[],
): AllocatedShare[] {
  assertCents(upgradeCost, 'upgradeCost');
  return toShares(
    projects.map((p) => p.projectId),
    allocateProRata(upgradeCost, projects.map((p) => (p.destabilizing ? p.mwRequest : 0))),
  );
}

export interface ComplexProject {
  readonly projectId: string;
  /**
   * Cost of the mitigation that would independently resolve this project's
   * constraint. Priced for allocation even though only the lowest-cost
   * best-fit solution is actually built (p65–67).
   */
  readonly independentMitigationCost: Cents;
}

/**
 * §6.1.1.1.10.4 Complex allocation (p65–67): when one mitigation resolves
 * multiple constraint types, each project pays the best-fit solution cost
 * scaled by its independent-mitigation cost's share of the total.
 */
export function allocateComplex(
  bestFitSolutionCost: Cents,
  projects: readonly ComplexProject[],
): AllocatedShare[] {
  assertCents(bestFitSolutionCost, 'bestFitSolutionCost');
  for (const p of projects) assertCents(p.independentMitigationCost, `${p.projectId} mitigation cost`);
  return toShares(
    projects.map((p) => p.projectId),
    allocateProRata(bestFitSolutionCost, projects.map((p) => p.independentMitigationCost)),
  );
}

export interface BackboneMwProject {
  readonly projectId: string;
  readonly mwContribution: number;
}

/**
 * §6.1.1.1.10.5 GI Backbone allocation for transmission lines (p67):
 * pro-rata by MW contribution. Backbone upgrades exist only to obtain a
 * usable DPP model.
 */
export function allocateBackboneLine(
  upgradeCost: Cents,
  projects: readonly BackboneMwProject[],
): AllocatedShare[] {
  assertCents(upgradeCost, 'upgradeCost');
  return toShares(
    projects.map((p) => p.projectId),
    allocateProRata(upgradeCost, projects.map((p) => p.mwContribution)),
  );
}

export interface BackboneVoltageProject {
  readonly projectId: string;
  /** Voltage change when this project is removed from the model one at a time (p67). */
  readonly voltageChange: number;
}

/** §6.1.1.1.10.5 GI Backbone allocation for capacitor banks / SVCs (p67). */
export function allocateBackboneVoltageDevice(
  upgradeCost: Cents,
  projects: readonly BackboneVoltageProject[],
): AllocatedShare[] {
  assertCents(upgradeCost, 'upgradeCost');
  return toShares(
    projects.map((p) => p.projectId),
    allocateProRata(upgradeCost, projects.map((p) => p.voltageChange)),
  );
}

/** Shared Network Upgrade candidate filter: in service < 5 years AND cost ≥ $10M (p69). */
export const SNU_CANDIDATE_MAX_IN_SERVICE_YEARS = 5;
export const SNU_CANDIDATE_MIN_COST: Cents = usd(10_000_000);

export type SharedNuScreenResult = 'not-candidate' | 'auto-share' | 'share' | 'no-share';

export interface SharedNuScreenInput {
  /** Years the previously-funded upgrade has been in service. */
  readonly inServiceYears: number;
  readonly upgradeCost: Cents;
  /** Generator connects to the SNU or to a substation where it terminates. */
  readonly connectsToSnuOrTerminalSubstation: boolean;
  /** Power-flow impact of the study generator on the SNU (MW). */
  readonly impactMw: number;
  /** Rating of the shared facility (MW). */
  readonly facilityRatingMw: number;
  /** Power transfer distribution factor of the generator on the SNU, in percent. */
  readonly ptdfPercent: number;
}

/**
 * §6.1.1.1.11 Shared Network Upgrade screening (p69) — a two-stage gate:
 *
 * 1. Candidate filter: in service < 5 years AND cost ≥ $10M.
 * 2. Auto-share if the generator connects to the SNU or its terminal substation.
 * 3. Otherwise: stage (i) requires impact > 5 MW AND > 1% of facility rating;
 *    stage (ii) shares the cost when impact > 5% of rating OR PTDF > 20%.
 */
export function sharedNetworkUpgradeScreen(input: SharedNuScreenInput): SharedNuScreenResult {
  assertCents(input.upgradeCost, 'upgradeCost');
  if (!Number.isFinite(input.facilityRatingMw) || input.facilityRatingMw <= 0) {
    throw new RangeError(`facilityRatingMw must be positive, got ${input.facilityRatingMw}`);
  }
  const isCandidate =
    input.inServiceYears < SNU_CANDIDATE_MAX_IN_SERVICE_YEARS &&
    input.upgradeCost >= SNU_CANDIDATE_MIN_COST;
  if (!isCandidate) return 'not-candidate';
  if (input.connectsToSnuOrTerminalSubstation) return 'auto-share';

  const impactPercentOfRating = (input.impactMw / input.facilityRatingMw) * 100;
  const stageOnePasses = input.impactMw > 5 && impactPercentOfRating > 1;
  if (!stageOnePasses) return 'no-share';

  const stageTwoPasses = impactPercentOfRating > 5 || input.ptdfPercent > 20;
  return stageTwoPasses ? 'share' : 'no-share';
}
