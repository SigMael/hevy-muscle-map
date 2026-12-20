/**
 * How the user's muscle list is drawn on the 3D figure: which muscle each area of the
 * referential shows, the optional muscles they added, and the muscles shown as their parts.
 * Where each one lies is the figure's business (see body-3d.regions).
 */
import { MuscleInfo, MuscleSetup, Point } from './models';

export type { Point };

export interface FigureLayout {
  /** A muscle's area shows another muscle (its merge), or nothing when hidden. */
  areas: Record<string, string | null>;
  /** Optional muscles in the list: their areas are drawn, the others are not. */
  added: string[];
  /** Muscles shown as their parts: their area is shared between the parts. */
  splits: { muscle: string; parts: { id: string; hidden: boolean }[] }[];
}

export const PLAIN_LAYOUT: FigureLayout = { areas: {}, added: [], splits: [] };

export function layoutOf(setup: MuscleSetup, catalog: MuscleInfo[]): FigureLayout {
  const hidden = new Set(setup.hidden);
  const areas: Record<string, string | null> = {};
  for (const id of setup.hidden) areas[id] = null;
  for (const merge of setup.merges) {
    for (const muscle of merge.muscles) areas[muscle] = hidden.has(merge.id) ? null : merge.id;
  }
  return {
    areas,
    added: [...setup.added],
    splits: setup.splits.map((muscle) => ({
      muscle,
      parts: catalog
        .filter((m) => m.part_of === muscle)
        .map((part) => ({ id: part.id, hidden: hidden.has(part.id) })),
    })),
  };
}
