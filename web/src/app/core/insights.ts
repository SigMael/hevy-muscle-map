/**
 * What the numbers say, worked out for the user: the muscles to work on first, the
 * imbalances worth knowing, what Hevy's coarse groups hide, and what to add to reach the
 * growth zone. Pure functions of the API's data.
 */
import { GroupLine, Library, LibraryExercise, MuscleLine } from './models';
import { isCompetitionLift } from './muscles';
import { ACCESSORY_MUSCLES, GROWTH_FROM } from './zones';

/** A muscle under the growth zone, and the sets per week it lacks to get there. */
export interface Priority {
  muscle: MuscleLine;
  missing: number;
}

/** The trained-on-purpose muscles furthest under the growth zone, least trained first. */
export function priorities(muscles: MuscleLine[], limit = 3): Priority[] {
  return muscles
    .filter((m) => !ACCESSORY_MUSCLES.has(m.id) && m.sets_per_week < GROWTH_FROM)
    .sort((a, b) => a.sets_per_week - b.sets_per_week)
    .slice(0, limit)
    .map((muscle) => ({ muscle, missing: GROWTH_FROM - muscle.sets_per_week }));
}

export type PairKey = 'delts' | 'thighs' | 'torso' | 'arms';

/** Opposite sides worth keeping in balance. A side counts its busiest muscle. */
const PAIRS: { key: PairKey; sides: [string[], string[]] }[] = [
  { key: 'delts', sides: [['delt_front'], ['delt_rear']] },
  { key: 'thighs', sides: [['quads_vasti', 'quads_rectus_femoris'], ['hamstrings']] },
  {
    key: 'torso',
    sides: [
      ['chest_sternal', 'chest_clavicular'],
      ['mid_back', 'lats'],
    ],
  },
  {
    key: 'arms',
    sides: [
      ['biceps_brachii', 'brachialis'],
      ['triceps_long', 'triceps_lateral_medial'],
    ],
  },
];

/** Below this, one side out-training the other is noise. */
const IMBALANCE_RATIO = 2;
const IMBALANCE_MIN_SETS = 4;

export interface Side {
  muscle: MuscleLine;
  setsPerWeek: number;
}

export interface Imbalance {
  pair: PairKey;
  strong: Side;
  weak: Side;
  /** How many times more sets the strong side gets. */
  ratio: number;
}

/** Pairs where one side gets at least twice the sets of the other, worst first. */
export function imbalances(muscles: MuscleLine[]): Imbalance[] {
  const side = (ids: string[]): Side | undefined => {
    // A muscle detailed into its parts counts through them.
    const lines = muscles.filter((m) => ids.includes(m.id) || ids.includes(m.part_of ?? ''));
    if (lines.length === 0) return undefined;
    const busiest = lines.reduce((a, b) => (b.sets_per_week > a.sets_per_week ? b : a));
    return { muscle: busiest, setsPerWeek: busiest.sets_per_week };
  };
  return PAIRS.flatMap(({ key, sides }) => {
    const [a, b] = sides.map(side);
    if (!a || !b) return [];
    const [strong, weak] = a.setsPerWeek >= b.setsPerWeek ? [a, b] : [b, a];
    if (strong.setsPerWeek < IMBALANCE_MIN_SETS) return [];
    const ratio = weak.setsPerWeek > 0 ? strong.setsPerWeek / weak.setsPerWeek : Infinity;
    return ratio >= IMBALANCE_RATIO ? [{ pair: key, strong, weak, ratio }] : [];
  }).sort((x, y) => y.ratio - x.ratio);
}

/** One Hevy group and the muscles it lumps together. */
export interface HiddenSplit {
  group: string;
  /** Hevy's own count: whole sets of exercises whose primary group it is. */
  hevySetsPerWeek: number;
  muscles: MuscleLine[];
}

/**
 * The Hevy group whose muscles differ the most: the clearest example of what a single
 * number hides. Undefined when no group shows a real difference.
 */
export function mostHiddenSplit(
  muscles: MuscleLine[],
  hevyGroups: GroupLine[],
): HiddenSplit | undefined {
  return hiddenSplits(muscles, hevyGroups)[0];
}

/** The Hevy groups whose muscles differ by at least twice, the biggest difference first. */
export function hiddenSplits(muscles: MuscleLine[], hevyGroups: GroupLine[]): HiddenSplit[] {
  const candidates = hevyGroups.flatMap((group) => {
    const parts = muscles
      .filter((m) => m.hevy_group === group.group && !ACCESSORY_MUSCLES.has(m.id))
      .sort((a, b) => b.sets_per_week - a.sets_per_week);
    if (parts.length < 2) return [];
    const top = parts[0].sets_per_week;
    const bottom = parts[parts.length - 1].sets_per_week;
    if (top < IMBALANCE_MIN_SETS) return [];
    const spread = bottom > 0 ? top / bottom : Infinity;
    return spread >= IMBALANCE_RATIO
      ? [
          {
            split: { group: group.group, hevySetsPerWeek: group.sets_per_week, muscles: parts },
            spread,
          },
        ]
      : [];
  });
  candidates.sort(
    (a, b) => b.spread - a.spread || b.split.hevySetsPerWeek - a.split.hevySetsPerWeek,
  );
  return candidates.map((candidate) => candidate.split);
}

/** How many times more sets the busiest muscle of a split gets than the least busy one. */
export function spreadOf(split: HiddenSplit): number {
  const values = split.muscles.map((m) => m.sets_per_week);
  const bottom = Math.min(...values);
  return bottom > 0 ? Math.max(...values) / bottom : Infinity;
}

/** An exercise worth adding for a muscle, and how many sets a week would close the gap. */
export interface Recommendation {
  exercise: LibraryExercise;
  weight: number;
  /** Sets per week of this exercise alone that would reach the growth zone. */
  sets: number;
  /** Already done over the period: doing a bit more of it is the easy way. */
  known: boolean;
}

/**
 * What to add to bring a muscle into the growth zone: exercises where it does most of the
 * work, those the user already does first (the most targeted of them first), then staples,
 * then the most targeted; one variant per movement.
 */
export function recommendations(library: Library, muscleId: string, limit = 3): Recommendation[] {
  const muscle = library.muscles.find((m) => m.id === muscleId);
  if (!muscle) return [];
  const missing = GROWTH_FROM - muscle.sets_per_week;
  if (missing <= 0) return [];
  const specificity = (e: LibraryExercise) =>
    e.muscles[muscleId] / Object.values(e.muscles).reduce((sum, w) => sum + w, 0);
  const ranked = library.exercises
    .filter((e) => (e.muscles[muscleId] ?? 0) >= 0.75 && !isCompetitionLift(e))
    .sort(
      (a, b) =>
        Number(b.working_sets > 0) - Number(a.working_sets > 0) ||
        (a.working_sets > 0 && b.muscles[muscleId] - a.muscles[muscleId]) ||
        Number(!!b.common) - Number(!!a.common) ||
        b.muscles[muscleId] - a.muscles[muscleId] ||
        specificity(b) - specificity(a) ||
        a.title.localeCompare(b.title),
    );
  const movements = new Set<string>();
  const picked: Recommendation[] = [];
  for (const exercise of ranked) {
    const movement = movementOf(exercise.title);
    if (movements.has(movement)) continue;
    movements.add(movement);
    const weight = exercise.muscles[muscleId];
    picked.push({
      exercise,
      weight,
      sets: Math.max(1, Math.ceil(missing / weight)),
      known: exercise.working_sets > 0,
    });
    if (picked.length === limit) break;
  }
  return picked;
}

/** "Lateral Raise (Cable)" and "Lateral Raise (Dumbbell)" are one movement. */
function movementOf(title: string): string {
  return title
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim()
    .toLowerCase();
}
