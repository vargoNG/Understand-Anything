import { describe, expect, it } from 'vitest';
import {
  addBusinessDays,
  addCalendarDays,
  codNotificationDeadline,
  decisionPointCloses,
  depositTopUpDeadline,
  deriveCycleDeadlines,
  DPP_CYCLE_TARGET_CALENDAR_DAYS,
  DPP_PHASE_TEMPLATES,
} from '../schedule.js';

describe('day-count arithmetic', () => {
  it('adds calendar days across month and year boundaries', () => {
    expect(addCalendarDays('2025-12-20', 15)).toBe('2026-01-04');
    expect(addCalendarDays('2026-03-01', -90)).toBe('2025-12-01');
  });

  it('adds business days, skipping weekends in both directions', () => {
    // Friday + 1 BD = Monday.
    expect(addBusinessDays('2026-01-02', 1)).toBe('2026-01-05');
    // A 15-BD Decision Point window spanning three weekends.
    expect(addBusinessDays('2026-01-05', 15)).toBe('2026-01-26');
    // Monday − 1 BD = the previous Friday.
    expect(addBusinessDays('2026-01-05', -1)).toBe('2026-01-02');
  });

  it('rejects fractional day counts', () => {
    expect(() => addCalendarDays('2026-01-01', 1.5)).toThrow(RangeError);
    expect(() => addBusinessDays('2026-01-01', 0.5)).toThrow(RangeError);
  });
});

describe('cycle deadlines (p24, p40)', () => {
  it('derives site-control, screening, and application deadlines from the anchors', () => {
    const deadlines = deriveCycleDeadlines({
      phase1Kickoff: '2026-06-01',
      cycleStart: '2026-06-01',
    });
    expect(deadlines.siteControlDue).toBe('2026-03-03'); // −90 CD
    expect(deadlines.screeningPublishBy).toBe('2026-05-17'); // −15 CD
    expect(deadlines.latestApplicationDeadline).toBe('2026-03-03'); // −90 CD
  });
});

describe('window helpers', () => {
  it('closes a Decision Point 15 business days after it opens (p45–46)', () => {
    expect(decisionPointCloses('2026-01-05')).toBe('2026-01-26');
  });

  it('sets deposit top-up deadlines at 30 CD (Phases I/II) and 15 CD (final Facilities Study)', () => {
    expect(depositTopUpDeadline('2026-01-01', 'phase-1')).toBe('2026-01-31');
    expect(depositTopUpDeadline('2026-01-01', 'phase-2')).toBe('2026-01-31');
    expect(depositTopUpDeadline('2026-01-01', 'phase-3-facilities-study')).toBe('2026-01-16');
  });

  it('sets the COD notification deadline 30 CD after the actual COD (p125)', () => {
    expect(codNotificationDeadline('2026-04-15')).toBe('2026-05-15');
  });
});

describe('DPP phase templates (p37, p45–53)', () => {
  it('targets 373 calendar days across three phases', () => {
    expect(DPP_CYCLE_TARGET_CALENDAR_DAYS).toBe(373);
    expect(DPP_PHASE_TEMPLATES).toHaveLength(3);
  });

  it('keeps Decision Point windows in business days and study windows in calendar days', () => {
    const dp1 = DPP_PHASE_TEMPLATES[0].activities.find((a) => a.id === 'dp1');
    const prelimSis = DPP_PHASE_TEMPLATES[0].activities.find((a) => a.id === 'p1-sis');
    expect(dp1).toMatchObject({ duration: 15, dayCount: 'BD' });
    expect(prelimSis).toMatchObject({ duration: 65, dayCount: 'CD' });
  });
});
