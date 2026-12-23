/**
 * What the numbers say, worked out for the user: where each muscle stands, how what is
 * done compares to what is planned, how antagonist muscles compare, what Hevy's coarse groups hide, and what to add. Pure
 * functions of the API's data.
 */
import { Goals, isIgnored, missingSets, targetOf } from './goals';
import { GroupLine, LibraryExercise, MuscleLine } from './models';
import { Zone, zoneOf } from './zones';

/** What to say of a muscle: how far it is from its target, or else its zone. */
export type Verdict = Exclude<Zone, 'low'> | 'ignored' | 'short' | 'kept';

export function verdictOf(goals: Goals, muscle: MuscleLine): Verdict {
  const zone = zoneOf(muscle.sets_per_week);
  if (isIgnored(goals, muscle.id)) return 'ignored';
  if (zone === 'none') return 'none';
  if (missingSets(goals, muscle) > 0) return 'short';
  // Its target is under the least with a detectable gain.
  return zone === 'low' ? 'kept' : zone;
}

/** What a muscle was planned to get in a week, and what it got. */
export interface PlannedAndDone {
  muscle: MuscleLine;
  planned: number;
  done: number;
}

/** From how many sets, and how much of the larger number, a difference is worth a look. */
const NOTABLE_SETS = 2;
const NOTABLE_SHARE = 0.25;

/**
 * The sets a week done against those planned: which muscles got notably less, notably more,
 * the widest gap first, and which got about what was planned. Ignored ones aside.
 */
export function plannedAndDone(
  program: MuscleLine[],
  done: MuscleLine[],
  goals: Goals,
): Record<'less' | 'more' | 'same', PlannedAndDone[]> {
  const doneById = new Map(done.map((m) => [m.id, m.sets_per_week]));
  const lines = program
    .filter((m) => !isIgnored(goals, m.id))
    .map((muscle) => ({
      muscle,
      planned: muscle.sets_per_week,
      done: doneById.get(muscle.id) ?? 0,
    }));
  const gap = (line: PlannedAndDone) => Math.round(line.done) - Math.round(line.planned);
  const notable = (line: PlannedAndDone) =>
    Math.abs(gap(line)) >=
    Math.max(NOTABLE_SETS, NOTABLE_SHARE * Math.max(line.planned, line.done));
  return {
    less: lines.filter((l) => notable(l) && gap(l) < 0).sort((a, b) => gap(a) - gap(b)),
    more: lines.filter((l) => notable(l) && gap(l) > 0).sort((a, b) => gap(b) - gap(a)),
    same: lines.filter((l) => !notable(l)),
  };
}

export type PairKey = 'delts' | 'thighs' | 'torso' | 'arms';

/** Antagonist muscles worth keeping in balance. A side counts its busiest muscle. */
const PAIRS: { key: PairKey; sides: [string[], string[]] }[] = [
  { key: 'delts', sides: [['delt_front'], ['delt_rear']] },
  {
    key: 'torso',
    sides: [
      ['chest_sternal', 'chest_clavicular'],
      ['mid_traps', 'lats'],
    ],
  },
  {
    key: 'arms',
    sides: [
      ['biceps_brachii', 'brachialis'],
      ['triceps_long', 'triceps_lateral_medial'],
    ],
  },
  { key: 'thighs', sides: [['quadriceps'], ['hamstrings']] },
];

/**
 * Where two sides stop being even: a reading aid of ours, as no study gives a ratio of sets
 * to respect. From half as much again the pair leans, from twice as much it is uneven.
 */
export const LEANS_FROM = 1.5;
const UNEVEN_FROM = 2;
/** Below this, one side out-training the other is noise. */
const IMBALANCE_MIN_SETS = 4;

export interface Side {
  muscle: MuscleLine;
  setsPerWeek: number;
}

/**
 * How two antagonist muscles compare. `wanted`: uneven, but no more than between the two goals.
 * `light`: neither gets enough sets to tell.
 */
export type BalanceState = 'even' | 'leans' | 'uneven' | 'wanted' | 'light';

export interface Balance {
  pair: PairKey;
  /** In the order of the pair's name: front then rear. */
  sides: [Side, Side];
  strong: Side;
  weak: Side;
  /** How many times more sets the strong side gets. */
  ratio: number;
  state: BalanceState;
}

/** Every pair of antagonist muscles, but those with a side the user ignores. */
export function balances(muscles: MuscleLine[], goals: Goals): Balance[] {
  const side = (ids: string[]): Side | undefined => {
    const lines = muscles.filter((m) => ids.includes(m.id) && !isIgnored(goals, m.id));
    if (lines.length === 0) return undefined;
    const busiest = lines.reduce((a, b) => (b.sets_per_week > a.sets_per_week ? b : a));
    return { muscle: busiest, setsPerWeek: busiest.sets_per_week };
  };
  return PAIRS.flatMap(({ key, sides }) => {
    const [a, b] = sides.map(side);
    if (!a || !b) return [];
    const [strong, weak] = a.setsPerWeek >= b.setsPerWeek ? [a, b] : [b, a];
    const ratio =
      weak.setsPerWeek > 0
        ? strong.setsPerWeek / weak.setsPerWeek
        : strong.setsPerWeek > 0
          ? Infinity
          : 1;
    const wanted = targetOf(goals, strong.muscle.id) / targetOf(goals, weak.muscle.id);
    return [
      { pair: key, sides: [a, b], strong, weak, ratio, state: stateOf(strong, ratio, wanted) },
    ];
  });
}

function stateOf(strong: Side, ratio: number, wanted: number): BalanceState {
  if (strong.setsPerWeek < IMBALANCE_MIN_SETS) return 'light';
  if (ratio < LEANS_FROM) return 'even';
  if (ratio <= wanted) return 'wanted';
  return ratio < UNEVEN_FROM ? 'leans' : 'uneven';
}

/** The pairs where one side gets at least twice the sets of the other, worst first. */
export function imbalances(muscles: MuscleLine[], goals: Goals): Balance[] {
  return balances(muscles, goals)
    .filter((balance) => balance.state === 'uneven')
    .sort((x, y) => y.ratio - x.ratio);
}

/** One Hevy group, with its one number, and the muscles it lumps together. */
export interface GroupComparison {
  group: string;
  /** Hevy's own count: 1 for an exercise's primary group, 0.5 for each secondary one. */
  hevySetsPerWeek: number;
  /** Busiest first; those the user ignores aside. */
  muscles: MuscleLine[];
}

/**
 * Every Hevy group next to its muscles: first those whose muscles differ by at least twice,
 * the biggest difference first, as they show best what a single number hides; then the
 * others, by Hevy's count.
 */
export function comparisons(
  muscles: MuscleLine[],
  hevyGroups: GroupLine[],
  goals: Goals,
): GroupComparison[] {
  const telling = (c: GroupComparison) => (hidesADifference(c) ? spreadOf(c) : 0);
  return hevyGroups
    .map((group) => ({
      group: group.group,
      hevySetsPerWeek: group.sets_per_week,
      muscles: muscles
        .filter((m) => m.hevy_group === group.group && !isIgnored(goals, m.id))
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
    spreadOf(comparison) >= UNEVEN_FROM
  );
}

/** How many times more sets a group's busiest muscle gets than its least busy one. */
export function spreadOf(comparison: GroupComparison): number {
  const values = comparison.muscles.map((m) => m.sets_per_week);
  const bottom = Math.min(...values);
  return bottom > 0 ? Math.max(...values) / bottom : Infinity;
}

/** An exercise worth adding for a muscle. */
export interface Recommendation {
  exercise: LibraryExercise;
  weight: number;
  /** Already in the program: a set more of it is the easy way. */
  planned: boolean;
}

/**
 * What would bring a muscle more sets: exercises where it does most of the
 * work, those of the program first (the most targeted of them first), then those the user has
 * done, then staples, then the most targeted; one variant per movement.
 */
export function recommendations(
  exercises: LibraryExercise[],
  program: ReadonlySet<string>,
  muscleId: string,
  limit = 3,
): Recommendation[] {
  const isPlanned = (e: LibraryExercise) => program.has(e.template_id);
  const specificity = (e: LibraryExercise) =>
    e.muscles[muscleId] / Object.values(e.muscles).reduce((sum, w) => sum + w, 0);
  const ranked = exercises
    .filter((e) => (e.muscles[muscleId] ?? 0) >= 0.75)
    .sort(
      (a, b) =>
        Number(isPlanned(b)) - Number(isPlanned(a)) ||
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
    picked.push({
      exercise,
      weight: exercise.muscles[muscleId],
      planned: isPlanned(exercise),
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
