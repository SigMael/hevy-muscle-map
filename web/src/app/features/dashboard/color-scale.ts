/**
 * Sequential scale for sets per week: one hue, six classes, light to dark on a light
 * surface (and the reverse on a dark one, so low values recede into the background).
 * Zero gets a neutral "not trained" fill that is not part of the ramp.
 */

export const CLASS_COUNT = 6;

/** Steps 150 to 650 of the reference blue ramp. */
const LIGHT_STEPS = ['#b6d5f8', '#84b9f3', '#519ced', '#257de0', '#1b64be', '#0f4a96'];
/** On the dark surface low values sit close to it and high values stand out. */
const DARK_STEPS = ['#0f4a96', '#1b64be', '#257de0', '#519ced', '#84b9f3', '#b6d5f8'];

export interface Scale {
  /** Upper bound of each class, ascending; the last one is the scale's maximum. */
  readonly bounds: number[];
  classOf(value: number): number | null;
}

/** Equal-width classes from 0 to a round maximum covering `max`. */
export function sequentialScale(max: number): Scale {
  const top = niceCeiling(Math.max(max, 1));
  const width = top / CLASS_COUNT;
  const bounds = Array.from({ length: CLASS_COUNT }, (_, i) => round((i + 1) * width));
  return {
    bounds,
    classOf(value: number): number | null {
      if (value <= 0) return null;
      return Math.min(CLASS_COUNT - 1, Math.floor(value / width - 1e-9));
    },
  };
}

export function classColor(index: number | null, dark: boolean): string {
  if (index === null) return 'var(--untrained)';
  return (dark ? DARK_STEPS : LIGHT_STEPS)[index];
}

/** Smallest of 6, 12, 18, 24… (a multiple of the class count) at or above `value`. */
function niceCeiling(value: number): number {
  const step = value <= 12 ? CLASS_COUNT / 2 : CLASS_COUNT;
  return Math.ceil(value / step) * step;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
