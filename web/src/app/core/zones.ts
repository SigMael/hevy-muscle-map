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
  if (setsPerWeek < GROWTH_FROM) return 'low';
  if (setsPerWeek < SOLID_FROM) return 'growth';
  if (setsPerWeek <= HIGH_ABOVE) return 'solid';
  return 'high';
}

/**
 * One blue, deeper with the volume, on both surfaces: a deeper blue never means less. The
 * figure stays light on a dark surface for that. Steps of the reference ramp, a little
 * lighter in the dark, checked as an ordinal ramp on both. No volume at all is an alert,
 * not a volume: the reference "critical" red, always shown with its "not trained" label.
 */
const LIGHT: Record<Exclude<Zone, 'none'>, string> = {
  low: '#84b9f3',
  growth: '#338ced',
  solid: '#1b64be',
  high: '#0e3d7e',
};
const DARK: Record<Exclude<Zone, 'none'>, string> = {
  low: '#a9cff9',
  growth: '#6aabf1',
  solid: '#338ced',
  high: '#1b64be',
};

const NOT_TRAINED = '#dc3c3d';

export function zoneColor(zone: Zone, dark: boolean): string {
  if (zone === 'none') return NOT_TRAINED;
  return (dark ? DARK : LIGHT)[zone];
}

/** A muscle's fill: like its zone, but a small accessory muscle left alone stays neutral. */
export function muscleColor(muscleId: string, setsPerWeek: number, dark: boolean): string {
  const zone = zoneOf(setsPerWeek);
  if (zone === 'none' && ACCESSORY_MUSCLES.has(muscleId)) return dark ? '#b4b4b4' : '#d9d9d9';
  return zoneColor(zone, dark);
}

/** Whether a muscle at zero sets is worth pointing out. */
export function isAlert(muscleId: string, setsPerWeek: number): boolean {
  return zoneOf(setsPerWeek) === 'none' && !ACCESSORY_MUSCLES.has(muscleId);
}

/**
 * Small muscles most people do not train on purpose: shown on the map, never pointed out
 * as lacking.
 */
export const ACCESSORY_MUSCLES = new Set([
  'neck',
  'hip_flexors',
  'forearm_flexors',
  'forearm_extensors',
  'brachioradialis',
]);
