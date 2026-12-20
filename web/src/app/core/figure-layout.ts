/**
 * How the user's muscle list is drawn on the 3D figure: which muscle each area of the
 * referential shows, the parts a split muscle is divided into, and the muscles they added.
 */
import { MuscleSetup, Point } from './models';

export type { Point };

export interface FigureLayout {
  /** A referential muscle's area shows another muscle (its merge), or nothing when hidden. */
  areas: Record<string, string | null>;
  /** Split muscles: their area goes to the nearest part's seed. */
  splits: { muscle: string; parts: { id: string; seed: Point; hidden: boolean }[] }[];
  /** Added muscles, drawn as round patches over the figure. */
  patches: { id: string; at: Point; radius: number; bothSides: boolean }[];
}

export const PLAIN_LAYOUT: FigureLayout = { areas: {}, splits: [], patches: [] };

export function layoutOf(setup: MuscleSetup): FigureLayout {
  const hidden = new Set(setup.hidden);
  const areas: Record<string, string | null> = {};
  for (const id of setup.hidden) areas[id] = null;
  for (const merge of setup.merges) {
    for (const muscle of merge.muscles) areas[muscle] = hidden.has(merge.id) ? null : merge.id;
  }
  return {
    areas,
    splits: setup.splits.map((split) => ({
      muscle: split.muscle,
      parts: split.parts.map((part) => ({
        id: part.id,
        seed: part.seed,
        hidden: hidden.has(part.id),
      })),
    })),
    patches: setup.added
      .filter((added) => !hidden.has(added.id))
      .map((added) => ({
        id: added.id,
        at: added.place.at,
        radius: added.place.radius,
        bothSides: added.place.both_sides,
      })),
  };
}
