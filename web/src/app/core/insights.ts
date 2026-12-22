/**
 * What the numbers say, worked out for the user: how far each muscle is from its target,
 * what is moving, the imbalances worth knowing, what Hevy's coarse groups hide, and what to
 * add. Pure functions of the API's data.
 */
import { GroupLine, Library, LibraryExercise, MuscleLine } from './models';
import { isCompetitionLift } from './muscles';
import { ACCESSORY_MUSCLES, GROWTH_FROM, SOLID_FROM, Zone, zoneOf } from './zones';

/** The sets a week worth aiming for: more for the few muscles the user wants to bring up. */
export function targetOf(focused: boolean): number {
  return focused ? SOLID_FROM : GROWTH_FROM;
}

/** Whole sets a week a muscle lacks to reach its target; 0 once there. */
export function missingSets(setsPerWeek: number, focused: boolean): number {
  return Math.max(0, Math.ceil(targetOf(focused) - setsPerWeek));
}

export type Verdict = Zone | 'focus';

/** What to say of a muscle: its zone, or how far one the user wants to bring up still is. */
export function verdictOf(setsPerWeek: number, focused: boolean): Verdict {
  return focused && missingSets(setsPerWeek, true) > 0 ? 'focus' : zoneOf(setsPerWeek);
}

/**
 * The muscles outside the user's focus that get too little to grow, in the list's order:
 * worth knowing, not a ranking. Small accessory muscles aside.
 */
export function underMinimum(muscles: MuscleLine[], focus: string[]): MuscleLine[] {
  return muscles.filter(
    (m) => !focus.includes(m.id) && !ACCESSORY_MUSCLES.has(m.id) && m.sets_per_week < GROWTH_FROM,
  );
}

/**
 * How a muscle's volume moves: the average of the period's last half less that of the half
 * before (the oldest week of an odd number aside). Undefined under four weeks.
 */
export function trendOf(byWeek: number[]): number | undefined {
  const half = Math.floor(byWeek.length / 2);
  if (half < 2) return undefined;
  const average = (weeks: number[]) => weeks.reduce((sum, sets) => sum + sets, 0) / half;
  return average(byWeek.slice(-half)) - average(byWeek.slice(-2 * half, -half));
}

/** The user's focus first, then the muscles whose volume moved the most. */
export function movers(muscles: MuscleLine[], focus: string[], limit = 8): MuscleLine[] {
  const move = (m: MuscleLine) => Math.abs(trendOf(m.by_week ?? []) ?? 0);
  const others = muscles
    .filter((m) => !focus.includes(m.id) && !ACCESSORY_MUSCLES.has(m.id))
    .sort((a, b) => move(b) - move(a));
  return [...muscles.filter((m) => focus.includes(m.id)), ...others].slice(0, limit);
}

export type PairKey = 'delts' | 'thighs' | 'torso' | 'arms';

/** Opposite sides worth keeping in balance. A side counts its busiest muscle. */
const PAIRS: { key: PairKey; sides: [string[], string[]] }[] = [
  { key: 'delts', sides: [['delt_front'], ['delt_rear']] },
  { key: 'thighs', sides: [['quadriceps'], ['hamstrings']] },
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

/** One Hevy group, with its one number, and the muscles it lumps together. */
export interface GroupComparison {
  group: string;
  /** Hevy's own count: 1 for an exercise's primary group, 0.5 for each secondary one. */
  hevySetsPerWeek: number;
  /** Busiest first; small accessory muscles aside. */
  muscles: MuscleLine[];
}

/**
 * Every Hevy group next to its muscles: first those whose muscles differ by at least twice,
 * the biggest difference first, as they show best what a single number hides; then the
 * others, by Hevy's count.
 */
export function comparisons(muscles: MuscleLine[], hevyGroups: GroupLine[]): GroupComparison[] {
  const telling = (c: GroupComparison) => (hidesADifference(c) ? spreadOf(c) : 0);
  return hevyGroups
    .map((group) => ({
      group: group.group,
      hevySetsPerWeek: group.sets_per_week,
      muscles: muscles
        .filter((m) => m.hevy_group === group.group && !ACCESSORY_MUSCLES.has(m.id))
        .sort((a, b) => b.sets_per_week - a.sets_per_week),
    }))
    .filter((c) => c.muscles.length > 0)
    .sort((a, b) => {
      const [x, y] = [telling(a), telling(b)];
      // Two infinite spreads subtract to NaN: Hevy's count decides then too.
      return (x === y ? 0 : y - x) || b.hevySetsPerWeek - a.hevySetsPerWeek;
    });
}

/** Whether a group's one number hides muscles trained very differently. */
export function hidesADifference(comparison: GroupComparison): boolean {
  const [busiest] = comparison.muscles;
  return (
    comparison.muscles.length > 1 &&
    busiest.sets_per_week >= IMBALANCE_MIN_SETS &&
    spreadOf(comparison) >= IMBALANCE_RATIO
  );
}

/** How many times more sets a group's busiest muscle gets than its least busy one. */
export function spreadOf(comparison: GroupComparison): number {
  const values = comparison.muscles.map((m) => m.sets_per_week);
  const bottom = Math.min(...values);
  return bottom > 0 ? Math.max(...values) / bottom : Infinity;
}

/** An exercise worth adding for a muscle, and how many sets a week would close the gap. */
export interface Recommendation {
  exercise: LibraryExercise;
  weight: number;
  /** Sets per week of this exercise alone that would reach the target. */
  sets: number;
  /** Already done over the period: doing a bit more of it is the easy way. */
  known: boolean;
}

/**
 * What to add to bring a muscle to `target` sets a week: exercises where it does most of the
 * work, those the user already does first (the most targeted of them first), then staples,
 * then the most targeted; one variant per movement.
 */
export function recommendations(
  library: Library,
  muscleId: string,
  target: number,
  limit = 3,
): Recommendation[] {
  const muscle = library.muscles.find((m) => m.id === muscleId);
  if (!muscle) return [];
  const missing = target - muscle.sets_per_week;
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
