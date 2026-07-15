# @understand-anything/miso-ix

A deterministic rules engine for the **MISO BPM-015-r32 Generator Interconnection (IX)** process. Every export is a pure function or a frozen constant: given the same inputs, the module always produces the same outputs, with no I/O, no clocks, and no floats in the money path.

Derived from the BPM-015 concept-companion dossiers (payments, decision-points, network-upgrade-cost-allocation, cycle-schedule, site-control). Page citations in the source refer to the printed "Page N of 199" of BPM-015-r32 (effective Dec 15, 2025). **Verify every rule against the source PDF before regulatory use** — this module encodes the dossiers' reading of the manual, including the ambiguities they flagged.

## Design rules

- **Money is integer cents.** Percentages are computed in exact integer arithmetic with half-up rounding (`percentOf`); pro-rata splits use the largest-remainder method so shares always sum exactly to the total (`allocateProRata`).
- **The Jan-22-2024 split is one input.** `ruleTrackFor(applicationDeadline)` returns `'pre-2024' | 'post-2024'`, and that single value drives the M3/M4 percentages, the M2 refund percentage, the true-down formula, cost-increase thresholds, and site-control percentages. No date comparisons anywhere else.
- **Two day-count conventions.** Decision Point windows and several review deadlines run in Business Days; study windows run in Calendar Days. `addBusinessDays` / `addCalendarDays` keep them separate. Business days are Mon–Fri; MISO holidays are not modeled.
- **Milestones are derived values.** `m3Milestone` / `m4Milestone` / `trueDownRefund` are recomputed whenever SIS Network Upgrade figures land — they are functions, not stored fields.

## Modules

| File | Covers | BPM-015 |
|------|--------|---------|
| `track.ts` | Rule-track selection at the Jan-22-2024 cutoff | p19, p47–50 |
| `payments.ts` | D1, D2 (Table 4-1), M2, M3, M4, true-down, PGIA fallback, suspension recovery | p26–33, p47–50, p81, p123 |
| `refunds.ts` | Withdrawal refund waterfall; §6.2.11 cost-increase refund triggers | p33–34, p87–90 |
| `allocation.ts` | §6.1.1.1.10 cost allocation (thermal, voltage, transient-stability, complex, GI Backbone); §6.1.1.1.11 shared-NU screen | p64–69 |
| `site-control.ts` | Table 5-1 acreage; the three dated checkpoints; track-dependent IF percentages | p40–45 |
| `schedule.ts` | CD/BD arithmetic; DPP phase templates; cycle deadline derivation | p24, p37–53, p125 |
| `money.ts` | Integer-cent primitives, `percentOf`, largest-remainder pro-rata | — |

## Example

```ts
import {
  ruleTrackFor,
  d2StudyDeposit,
  m2EntryMilestone,
  m3Milestone,
  trueDownRefund,
  usd,
} from '@understand-anything/miso-ix';

const track = ruleTrackFor('2025-03-15'); // 'post-2024'
const mw = 200;

const d2 = d2StudyDeposit(mw);            // $320,000
const m2 = m2EntryMilestone(mw);          // $1,600,000

// Phase I SIS lands with $50M of Network Upgrades assigned:
const m3 = m3Milestone({
  track,
  phase1NetworkUpgrades: usd(50_000_000),
  m2Posted: m2,
  mw,
}); // max(20% × $50M − $1.6M, $1,000/MW) = $8,400,000
```

Tests pin the arithmetic to the manual's worked examples (thermal Table 0-2, complex Table 0-4-2, GI Backbone Table 0-5-2) and the D2 band edges.

## Known limitations / open questions

Carried over from the dossiers — resolve against the PDF or the Tariff before depending on them:

- The pre-2024 M3 has no `$1,000/MW` floor in the manual's text (p48); this module implements it as written (no floor).
- The Automatic Withdrawal Penalty *computation* lives in Attachment X §7.6.2.1.1, not in the BPM; `costIncreaseRefundEligible` answers eligibility only.
- The pre-2024 Phase I→II cost-increase rule is an interval-delta variant (≥50%, inclusive) while the post-2024 rule is strict (>50%); the manual's own wording differs between the two lists.
- Group-study block sizing (§4.3), §6.7 modification/replacement/surplus cost-allocation interactions, and holiday-aware business days are out of scope.
