import { describe, expect, it } from 'vitest';
import {
  allocateBackboneLine,
  allocateComplex,
  allocateThermal,
  allocateTransientStability,
  allocateVoltage,
  sharedNetworkUpgradeScreen,
} from '../allocation.js';
import { usd } from '../money.js';

describe('thermal allocation (§6.1.1.1.10.1, p64)', () => {
  it('reproduces the Table 0-2 worked example: 22/40 and 18/40 of $50M', () => {
    const shares = allocateThermal(usd(50_000_000), [
      { projectId: 'project-1', impacts: [{ constraintId: 'line-A', df: 0.22, genOutputMw: 100 }] },
      { projectId: 'project-2', impacts: [{ constraintId: 'line-A', df: 0.18, genOutputMw: 100 }] },
    ]);
    expect(shares).toEqual([
      { projectId: 'project-1', share: usd(27_500_000) },
      { projectId: 'project-2', share: usd(22_500_000) },
    ]);
  });

  it('uses the highest impact per constraint and sums across constraints', () => {
    const shares = allocateThermal(usd(10_000_000), [
      {
        projectId: 'multi',
        impacts: [
          // Two dispatch models on the same constraint: only the higher counts.
          { constraintId: 'line-A', df: 0.1, genOutputMw: 100 },
          { constraintId: 'line-A', df: 0.3, genOutputMw: 100 },
          // A second constraint fixed by the same upgrade: summed, not averaged.
          { constraintId: 'line-B', df: 0.2, genOutputMw: 100 },
        ],
      },
      { projectId: 'single', impacts: [{ constraintId: 'line-A', df: 0.5, genOutputMw: 100 }] },
    ]);
    // multi = 30 + 20 = 50, single = 50 → an even split.
    expect(shares[0].share).toBe(usd(5_000_000));
    expect(shares[1].share).toBe(usd(5_000_000));
  });

  it('gives a non-violating project a zero share', () => {
    const shares = allocateThermal(usd(1_000_000), [
      { projectId: 'violates', impacts: [{ constraintId: 'line-A', df: 0.4, genOutputMw: 50 }] },
      { projectId: 'clean', impacts: [] },
    ]);
    expect(shares[1].share).toBe(0);
    expect(shares[0].share).toBe(usd(1_000_000));
  });
});

describe('voltage and transient-stability allocation (p65)', () => {
  it('allocates pro-rata by voltage impact', () => {
    const shares = allocateVoltage(usd(9_000_000), [
      { projectId: 'a', deltaV: 0.02 },
      { projectId: 'b', deltaV: 0.04 },
      { projectId: 'c', deltaV: 0 },
    ]);
    expect(shares.map((s) => s.share)).toEqual([usd(3_000_000), usd(6_000_000), 0]);
  });

  it('allocates only across destabilizing projects', () => {
    const shares = allocateTransientStability(usd(8_000_000), [
      { projectId: 'stable', destabilizing: false, mwRequest: 500 },
      { projectId: 'unstable-1', destabilizing: true, mwRequest: 100 },
      { projectId: 'unstable-2', destabilizing: true, mwRequest: 300 },
    ]);
    expect(shares.map((s) => s.share)).toEqual([0, usd(2_000_000), usd(6_000_000)]);
  });
});

describe('complex allocation (§6.1.1.1.10.4, p65–67)', () => {
  it('reproduces the Table 0-4-2 worked example: $260M independent, $204M best-fit', () => {
    const shares = allocateComplex(usd(204_000_000), [
      { projectId: 'gen-a', independentMitigationCost: usd(30_000_000) },
      { projectId: 'gen-b', independentMitigationCost: usd(26_000_000) },
      { projectId: 'gen-d', independentMitigationCost: usd(204_000_000) },
    ]);
    // Dossier reports Gen A = $23.54M and Gen D = $160.06M (rounded).
    expect(shares[0].share / 100).toBeCloseTo(23_538_461.54, 0);
    expect(shares[2].share / 100).toBeCloseTo(160_061_538.46, 0);
    // Largest-remainder guarantees the shares sum exactly to the build cost.
    const total = shares.reduce((sum, s) => sum + s.share, 0);
    expect(total).toBe(usd(204_000_000));
  });
});

describe('GI Backbone allocation (§6.1.1.1.10.5, p67–68)', () => {
  it('reproduces the Table 0-5-2 worked example: 5/15 and 10/15 of $100M', () => {
    const shares = allocateBackboneLine(usd(100_000_000), [
      { projectId: 'a', mwContribution: 5 },
      { projectId: 'b', mwContribution: 10 },
    ]);
    // $33,333,333.33 / $66,666,666.67 — cents sum exactly to $100M.
    expect(shares[0].share).toBe(3_333_333_333);
    expect(shares[1].share).toBe(6_666_666_667);
  });
});

describe('shared Network Upgrade screen (§6.1.1.1.11, p69)', () => {
  const candidate = {
    inServiceYears: 3,
    upgradeCost: usd(25_000_000),
    connectsToSnuOrTerminalSubstation: false,
    impactMw: 30,
    facilityRatingMw: 400,
    ptdfPercent: 10,
  } as const;

  it('filters out non-candidates (≥5 years in service or <$10M)', () => {
    expect(sharedNetworkUpgradeScreen({ ...candidate, inServiceYears: 5 })).toBe('not-candidate');
    expect(sharedNetworkUpgradeScreen({ ...candidate, upgradeCost: usd(9_000_000) })).toBe(
      'not-candidate',
    );
  });

  it('auto-shares on direct connection to the SNU or its terminal substation', () => {
    expect(
      sharedNetworkUpgradeScreen({ ...candidate, connectsToSnuOrTerminalSubstation: true }),
    ).toBe('auto-share');
  });

  it('stage 1 requires impact >5 MW AND >1% of rating', () => {
    expect(sharedNetworkUpgradeScreen({ ...candidate, impactMw: 4 })).toBe('no-share');
    // 30 MW on a 4000 MW facility is only 0.75% of rating.
    expect(sharedNetworkUpgradeScreen({ ...candidate, facilityRatingMw: 4000 })).toBe('no-share');
  });

  it('stage 2 shares on impact >5% of rating OR PTDF >20%', () => {
    // 30/400 = 7.5% of rating → share regardless of PTDF.
    expect(sharedNetworkUpgradeScreen(candidate)).toBe('share');
    // 30/1000 = 3% of rating, PTDF 25% → the OR arm still shares.
    expect(
      sharedNetworkUpgradeScreen({ ...candidate, facilityRatingMw: 1000, ptdfPercent: 25 }),
    ).toBe('share');
    // 3% of rating and PTDF 10% → passes stage 1, fails stage 2.
    expect(sharedNetworkUpgradeScreen({ ...candidate, facilityRatingMw: 1000 })).toBe('no-share');
  });
});
