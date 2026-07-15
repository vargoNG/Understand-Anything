import { assertIsoDate } from './track.js';
import type { DayCount, IsoDate } from './types.js';

/**
 * Queue-cycle schedule arithmetic (§4–§5, p24–54). The DPP mixes two
 * day-count conventions: study windows run in Calendar Days, Decision Point
 * windows and application-review deadlines in Business Days. Business days
 * here are Monday–Friday; MISO holidays are not modeled (a documented
 * limitation — layer a holiday calendar on top if you need one).
 */

const MS_PER_DAY = 86_400_000;

function toUtcMs(date: IsoDate): number {
  assertIsoDate(date);
  return Date.parse(`${date}T00:00:00Z`);
}

function fromUtcMs(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Adds (or with a negative count, subtracts) calendar days. */
export function addCalendarDays(date: IsoDate, days: number): IsoDate {
  if (!Number.isInteger(days)) {
    throw new RangeError(`days must be an integer, got ${days}`);
  }
  return fromUtcMs(toUtcMs(date) + days * MS_PER_DAY);
}

function isWeekend(ms: number): boolean {
  const dayOfWeek = new Date(ms).getUTCDay();
  return dayOfWeek === 0 || dayOfWeek === 6;
}

/**
 * Adds (or with a negative count, subtracts) Monday–Friday business days.
 * Zero returns the input date unchanged, even on a weekend.
 */
export function addBusinessDays(date: IsoDate, days: number): IsoDate {
  if (!Number.isInteger(days)) {
    throw new RangeError(`days must be an integer, got ${days}`);
  }
  let ms = toUtcMs(date);
  const step = days < 0 ? -MS_PER_DAY : MS_PER_DAY;
  let remaining = Math.abs(days);
  while (remaining > 0) {
    ms += step;
    if (!isWeekend(ms)) remaining -= 1;
  }
  return fromUtcMs(ms);
}

export interface ScheduleActivity {
  readonly id: string;
  readonly name: string;
  readonly duration: number;
  readonly dayCount: DayCount;
}

export interface DppPhaseTemplate {
  readonly phase: 'phase-1' | 'phase-2' | 'phase-3';
  /** Approximate phase length in calendar days ("approximately", p45–52). */
  readonly approximateCalendarDays: number;
  readonly activities: readonly ScheduleActivity[];
}

/**
 * The DPP phase sub-timelines (p45–53). Lengths are the manual's
 * "approximately" figures under the 373-CD Reasonable Efforts target (p37)
 * — planning estimates, not enforced ceilings.
 */
export const DPP_PHASE_TEMPLATES: readonly DppPhaseTemplate[] = [
  {
    phase: 'phase-1',
    approximateCalendarDays: 100,
    activities: [
      { id: 'p1-model', name: 'Model Building and Review', duration: 10, dayCount: 'CD' },
      { id: 'p1-sis', name: 'Preliminary Interconnection SIS', duration: 65, dayCount: 'CD' },
      { id: 'dp1', name: 'IC Decision Point I', duration: 15, dayCount: 'BD' },
    ],
  },
  {
    phase: 'phase-2',
    approximateCalendarDays: 105,
    activities: [
      { id: 'p2-model', name: 'Model update', duration: 6, dayCount: 'CD' },
      { id: 'p2-sis', name: 'Revised SIS', duration: 75, dayCount: 'CD' },
      { id: 'p2-if-study', name: 'Interconnection Facilities Study (parallel)', duration: 90, dayCount: 'CD' },
      { id: 'dp2', name: 'IC Decision Point II', duration: 15, dayCount: 'BD' },
    ],
  },
  {
    phase: 'phase-3',
    approximateCalendarDays: 60,
    activities: [
      { id: 'p3-model', name: 'Model update', duration: 6, dayCount: 'BD' },
      { id: 'p3-sis', name: 'Final SIS', duration: 50, dayCount: 'CD' },
      { id: 'p3-nu-fas', name: 'Network Upgrade Facilities Study', duration: 90, dayCount: 'CD' },
      { id: 'p3-if-study', name: 'Final Interconnection Facilities Study', duration: 90, dayCount: 'CD' },
    ],
  },
];

/** DPP cycle target: 373 Calendar Days, Reasonable Efforts — a goal, not an SLA (p37). */
export const DPP_CYCLE_TARGET_CALENDAR_DAYS = 373;

export interface CycleDeadlines {
  /** Site Control materials due ≥90 CD before Phase I kickoff (p40). */
  readonly siteControlDue: IsoDate;
  /** Non-binding screening analysis published ≥15 CD before Phase I kickoff (p40). */
  readonly screeningPublishBy: IsoDate;
  /** Application deadline falls ≥90 CD before the cycle start (p24). */
  readonly latestApplicationDeadline: IsoDate;
}

/**
 * Derives the pre-kickoff deadlines from the cycle's two anchor dates.
 * These are the latest compliant dates; MISO may publish earlier ones.
 */
export function deriveCycleDeadlines(input: {
  readonly phase1Kickoff: IsoDate;
  readonly cycleStart: IsoDate;
}): CycleDeadlines {
  return {
    siteControlDue: addCalendarDays(input.phase1Kickoff, -90),
    screeningPublishBy: addCalendarDays(input.phase1Kickoff, -15),
    latestApplicationDeadline: addCalendarDays(input.cycleStart, -90),
  };
}

/** COD notification must reach MISO within 30 CD of the actual COD (p125). */
export function codNotificationDeadline(actualCod: IsoDate): IsoDate {
  return addCalendarDays(actualCod, 30);
}

/**
 * Deadline for the study-deposit top-up after a cost-estimate revision:
 * 30 CD in Phases I and II, 15 CD for the final Facilities Study in
 * Phase III. Missing it withdraws the IR (p46, p49, p53).
 */
export function depositTopUpDeadline(
  noticeDate: IsoDate,
  phase: 'phase-1' | 'phase-2' | 'phase-3-facilities-study',
): IsoDate {
  const days = phase === 'phase-3-facilities-study' ? 15 : 30;
  return addCalendarDays(noticeDate, days);
}

/**
 * End of a Decision Point window: 15 Business Days from the day it opens —
 * which is the delivery of the governing study report, not a fixed calendar
 * date (p45–46, p49). Silence through this date deems the IR withdrawn.
 */
export function decisionPointCloses(opens: IsoDate): IsoDate {
  return addBusinessDays(opens, 15);
}
