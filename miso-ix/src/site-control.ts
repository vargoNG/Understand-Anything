import type { FuelType, RuleTrack } from './types.js';

/**
 * §5.1.2 Site Control (p40–45): documented legal control of enough land for
 * the Generating Facility and its Interconnection Facilities, proven via GIS
 * site plan + signed affidavit at three dated checkpoints.
 */

export interface FuelComponent {
  readonly fuel: FuelType;
  readonly mw: number;
}

/**
 * Table 5-1 acreage requirements (p42), stored in tenths of an acre per MW
 * so the arithmetic stays exact in integers. Conventional is a flat 10 acres
 * for the proposed facility regardless of size; hybrid facilities sum their
 * constituent fuel types' requirements.
 */
const TENTHS_OF_ACRE_PER_MW: Readonly<Record<Exclude<FuelType, 'conventional'>, number>> = {
  wind: 500,
  solar: 50,
  battery: 1,
};

const CONVENTIONAL_FLAT_TENTHS = 100;

/**
 * Required Site Control acreage for a facility. Pass one component per fuel
 * type; a hybrid facility is simply several components (p42).
 */
export function requiredAcres(components: readonly FuelComponent[]): number {
  if (components.length === 0) {
    throw new RangeError('at least one fuel component is required');
  }
  let tenths = 0;
  for (const component of components) {
    if (component.fuel === 'conventional') {
      tenths += CONVENTIONAL_FLAT_TENTHS;
      continue;
    }
    if (!Number.isFinite(component.mw) || component.mw <= 0) {
      throw new RangeError(`component MW must be positive, got ${component.mw}`);
    }
    tenths += Math.round(TENTHS_OF_ACRE_PER_MW[component.fuel] * component.mw);
  }
  return tenths / 10;
}

/**
 * Percentage of Interconnection-Facilities land control the IC must prove by
 * the end of its GIA execution period (or within the approved 180-day
 * exception window): 100% on the post-2024 track, 50% before (p43–44).
 */
export function ifControlPercentAtGiaExecution(track: RuleTrack): number {
  return track === 'post-2024' ? 100 : 50;
}

export interface SiteControlCheckpoint {
  readonly id: 'initial' | 'decision-point-2' | 'gia-execution';
  /** Anchor event the deadline is computed from. */
  readonly anchor: string;
  /** Offset in calendar days relative to the anchor (negative = before). */
  readonly offsetCalendarDays: number | null;
  readonly summary: string;
}

/** The three dated Site Control checkpoints (p40, p43–44). */
export const SITE_CONTROL_CHECKPOINTS: readonly SiteControlCheckpoint[] = [
  {
    id: 'initial',
    anchor: 'DPP Phase I kickoff',
    offsetCalendarDays: -90,
    summary:
      'GIS site plan, data files, and signed Attachment E affidavit at least 90 CD before the scheduled Phase I kickoff (p40).',
  },
  {
    id: 'decision-point-2',
    anchor: 'IC Decision Point II window',
    offsetCalendarDays: null,
    summary:
      'Continued control for the Generating Facility (both tracks) and Interconnection Facilities (post-2024 only), between the start and end of DP II (p43–44).',
  },
  {
    id: 'gia-execution',
    anchor: 'End of GIA execution period',
    offsetCalendarDays: null,
    summary:
      'Continued Generating Facility control plus 100% (post-2024) or 50% (pre-2024) IF control; a Transmission-Provider-approved exception extends this by 180 days (p43–44).',
  },
];
