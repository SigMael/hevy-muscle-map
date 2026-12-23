/**
 * Where a muscle's weekly volume stands, in fractional sets per week (a set counts for the
 * exercise's weight on the muscle). The marks come from the study that way of counting
 * comes from, a meta-regression of 67 studies (Pelland et al. 2024, table 2):
 *
 * - low, under 4: 4 sets a week are the least with a detectable gain.
 * - growth, 4 to 10: enough to grow, and where each set brings the most (5 to 10 there).
 * - solid, 10 to 20: grows more, each added set bringing less (11 to 18 there). Also what
 *   Schoenfeld et al. 2017 (10 and more) and Baz-Valle et al. 2022 (12 to 20) favour.
 * - high, above 20: still useful for some, with the smallest returns.
 */
export type Zone = 'none' | 'low' | 'growth' | 'solid' | 'high';

/** From the least to the most volume. */
export const ZONES: Zone[] = ['none', 'low', 'growth', 'solid', 'high'];

export const GROWTH_FROM = 4;
export const SOLID_FROM = 10;
export const HIGH_ABOVE = 20;

export function zoneOf(setsPerWeek: number): Zone {
  if (setsPerWeek < 0.05) return 'none';
  // As it reads: the app shows whole sets.
  const sets = Math.round(setsPerWeek);
  if (sets < GROWTH_FROM) return 'low';
  if (sets < SOLID_FROM) return 'growth';
  if (sets <= HIGH_ABOVE) return 'solid';
  return 'high';
}

/**
 * One blue, deeper with the volume, on both surfaces: a deeper blue never means less. The
 * figure stays light on a dark surface for that. Steps of the reference ramp, a little
 * lighter in the dark, checked as an ordinal ramp on both. No volume at all is an alert,
 * not a volume: the reference "critical" red, always shown with its "not trained" label.
 */
const LIGHT = ['#84b9f3', '#338ced', '#1b64be', '#0e3d7e'];
const DARK = ['#a9cff9', '#6aabf1', '#338ced', '#1b64be'];

export const NOT_TRAINED = '#dc3c3d';

export function zoneColor(zone: Zone, dark: boolean): string {
  if (zone === 'none') return NOT_TRAINED;
  return (dark ? DARK : LIGHT)[ZONES.indexOf(zone) - 1];
}

/** A muscle's fill: its zone's, but one the user ignores and does not train stays neutral. */
export function muscleColor(setsPerWeek: number, ignored: boolean, dark: boolean): string {
  const zone = zoneOf(setsPerWeek);
  return zone === 'none' && ignored ? restColor(dark) : zoneColor(zone, dark);
}

/** A muscle left alone on purpose: nothing to point out. */
export function restColor(dark: boolean): string {
  return dark ? '#b4b4b4' : '#d9d9d9';
}

/**
 * How much one session is for a muscle, in fractional sets: a scale to read a session by,
 * not a recommendation. A muscle it leaves alone is neutral, since another session has it.
 */
export const SESSION_FROM = [0, 2, 4, 8];

export function sessionColor(sets: number, dark: boolean): string {
  return sets > 0 ? (dark ? DARK : LIGHT)[sessionStep(sets)] : restColor(dark);
}

/** The ink to write on that colour. */
export function sessionInk(sets: number, dark: boolean): string {
  return sessionStep(sets) >= (dark ? 3 : 2) ? '#ffffff' : '#191919';
}

function sessionStep(sets: number): number {
  return SESSION_FROM.filter((from) => Math.round(sets) >= from).length - 1;
}
