import type { IsoDate, RuleTrack } from './types.js';

/**
 * The application-deadline cutoff separating the two rule tracks
 * (BPM-015 p19, p47–50, p87–89).
 */
export const RULE_TRACK_CUTOFF: IsoDate = '2024-01-22';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Validates a `YYYY-MM-DD` string and returns it unchanged. */
export function assertIsoDate(date: string, label = 'date'): IsoDate {
  if (!ISO_DATE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    throw new RangeError(`${label} must be a valid YYYY-MM-DD date, got ${JSON.stringify(date)}`);
  }
  return date;
}

/**
 * Selects the rule track for an IR from its DPP application deadline.
 * Deadlines on the cutoff date itself fall on the post-2024 track
 * ("on or after January 22, 2024", p47).
 */
export function ruleTrackFor(applicationDeadline: IsoDate): RuleTrack {
  assertIsoDate(applicationDeadline, 'applicationDeadline');
  return applicationDeadline >= RULE_TRACK_CUTOFF ? 'post-2024' : 'pre-2024';
}
