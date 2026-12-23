/**
 * What to change in a program so that its muscles reach their goals, with as few changes as
 * possible: sets moved inside a session first, then sets added to an exercise already there,
 * and a new exercise only when none of the program's does the job. Pure functions of the
 * API's data; nothing is ever written to Hevy.
 */
import { Goals, coverageOf, isIgnored, missingSets, targetOf } from './goals';
import { LEANS_FROM, PairKey, imbalances, recommendations } from './insights';
import { LibraryExercise, MuscleLine, MuscleWeights, Routine, RoutineExercise } from './models';
import { DAYS_PER_WEEK, isUnconfirmed, planned, setsOf } from './program';

/** Past this many, it is another program. */
const MOST_CHANGES = 5;
const MOST_NEW_EXERCISES = 1;
/**
 * An exercise is for a muscle when a set of it counts for at least this much; where the
 * program has none, one that counts for half a set will do.
 */
const TARGETED = 0.75;
const HELPFUL = 0.5;

/*
 * What keeps a proposal reasonable. Choices of ours, not norms: no study says how to spread
 * the sets of a session over its exercises.
 */
const MOST_ADDED_PER_EXERCISE = 3;
/** A new exercise aside, which the user has to ask for. */
const MOST_ADDED_PER_SESSION = 4;
const MOST_SETS_PER_EXERCISE = 6;
const MOST_TAKEN_PER_EXERCISE = 1;
const LEAST_SETS_LEFT = 2;
const NEW_EXERCISE_SETS = { least: 2, most: 4 };
/** A muscle gives sets away as long as it keeps this many times its goal. */
const TO_SPARE = 1.5;
/** Rounded averages: a hundredth of a set is not a difference. */
const EPSILON = 0.05;
/** A goal is met once the sets round to it. */
const ROUNDS_UP = 0.5 - EPSILON;

/** Sets more, or fewer, of one exercise of a session. */
export interface Move {
  routineId: string;
  /** Its place in the session; undefined for an exercise that is not in it. */
  index?: number;
  exercise: RoutineExercise;
  sets: number;
}

export interface Change {
  /** The muscle it is for: there is one change at most for each. */
  muscle: string;
  /** The sets added first, then those taken away. */
  moves: Move[];
  /** The sets a cycle it adds; 0 when it only moves some. */
  cost: number;
  /** It brings an exercise the program does not have. */
  isNew: boolean;
  /** The muscle has its sets, but far fewer than the opposite side: this is for balance. */
  pair?: PairKey;
}

/**
 * The changes that bring the program closest to the goals: those that make do with its own
 * exercises, what matters most first; then those that even out two antagonist muscles; then the
 * new exercises nothing else can replace. These come last for the others not to count on
 * them, as the user may well not want any.
 */
export function proposeChanges(
  routines: Routine[],
  muscles: MuscleLine[],
  goals: Goals,
  cycleDays: number,
  library: LibraryExercise[],
): Change[] {
  const read = (changes: Change[]) => planned(muscles, applyChanges(routines, changes), cycleDays);
  const program = read([]);
  const short = coverageOf(program, goals).short.map((m) => m.id);
  const trained = (id: string) =>
    routines.some((r) => r.exercises.some((e) => (e.muscles[id] ?? 0) >= HELPFUL));
  const changes: Change[] = [];
  const spares = (tried: Change[]) =>
    leavesEnough(program, read(onlyCuts(changes)), read(onlyCuts(tried)), goals);

  const propose = (ids: string[], most: number, change: Proposal) => {
    const end = changes.length + most;
    for (const id of ids) {
      if (changes.length === end) return;
      const muscle = read(changes).find((m) => m.id === id)!;
      // One of the changes before may have been enough.
      if (missingSets(goals, muscle) === 0) continue;
      // What is missing, in sets of one cycle.
      const missing =
        (targetOf(goals, id) - ROUNDS_UP - muscle.sets_per_week) * (cycleDays / DAYS_PER_WEEK);
      const proposal = change(id, missing);
      if (proposal) changes.push(proposal);
    }
  };

  propose(short.filter(trained), MOST_CHANGES, (id, missing) => {
    const moves = moreSets(routines, changes, id, missing);
    if (moves.length === 0) return undefined;
    return withSwaps(routines, changes, { muscle: id, moves, cost: 0, isNew: false }, spares);
  });
  for (const { pair, strong, weak } of imbalances(read(changes), goals)) {
    const id = weak.muscle.id;
    if (changes.length === MOST_CHANGES || changes.some((c) => c.muscle === id)) continue;
    const missing =
      (strong.setsPerWeek / LEANS_FROM - weak.setsPerWeek) * (cycleDays / DAYS_PER_WEEK);
    const moves = moreSets(routines, changes, id, missing);
    if (moves.length === 0) continue;
    const change = { muscle: id, moves, cost: 0, isNew: false, pair };
    changes.push(withSwaps(routines, changes, change, spares, strong.muscle.id));
  }
  propose(
    short.filter((id) => !trained(id)),
    MOST_NEW_EXERCISES,
    (id, missing) => newExercise(routines, id, missing, library),
  );
  return changes;
}

type Proposal = (muscle: string, missing: number) => Change | undefined;

/** The program once changed; the routines given are left as they are. */
export function applyChanges(routines: Routine[], changes: Change[]): Routine[] {
  const moves = changes.flatMap((c) => c.moves);
  return routines.map((routine) => {
    const own = moves.filter((m) => m.routineId === routine.id);
    if (own.length === 0) return routine;
    const exercises = routine.exercises.map((exercise, index) => ({
      ...exercise,
      working_sets: exercise.working_sets + total(own.filter((m) => m.index === index)),
    }));
    const added = own
      .filter((m) => m.index === undefined)
      .map((m) => ({ ...m.exercise, working_sets: m.sets }));
    return { ...routine, exercises: [...exercises, ...added] };
  });
}

/** A set count that changes in a session; `before` is 0 for a new exercise. */
export interface Edit {
  title: string;
  before: number;
  after: number;
}

export interface SessionEdits {
  routine: Routine;
  before: number;
  after: number;
  edits: Edit[];
}

/** What to do in Hevy, session by session; those that stay as they are aside. */
export function editsOf(routines: Routine[], changes: Change[]): SessionEdits[] {
  return applyChanges(routines, changes)
    .map((after, i) => {
      const routine = routines[i];
      const edits = after.exercises
        .map((exercise, index) => ({
          title: exercise.title,
          before: routine.exercises[index]?.working_sets ?? 0,
          after: exercise.working_sets,
        }))
        .filter((edit) => edit.before !== edit.after);
      return { routine, before: setsOf(routine), after: setsOf(after), edits };
    })
    .filter((session) => session.edits.length > 0);
}

/**
 * Sets more of the exercises of the program that are for this muscle, one at a time: on the
 * one it does the most work in, then on the one with the fewest sets, so that they spread.
 */
function moreSets(routines: Routine[], changes: Change[], muscle: string, missing: number): Move[] {
  const before = changes.flatMap((c) => c.moves);
  const weights = routines.flatMap((r) => r.exercises.map((e) => e.muscles[muscle] ?? 0));
  const least = Math.max(...weights) >= TARGETED ? TARGETED : HELPFUL;
  const adds: Move[] = [];
  let left = missing;
  while (left > EPSILON) {
    const [best] = routines
      .filter((routine) => added(routine.id, [...before, ...adds]) < MOST_ADDED_PER_SESSION)
      .flatMap((routine) =>
        routine.exercises.map((exercise, index) => {
          const own = at(routine.id, index, [...before, ...adds]);
          return {
            slot: { routineId: routine.id, index, exercise },
            weight: exercise.muscles[muscle] ?? 0,
            sets: exercise.working_sets + total(own),
            more: total(own),
          };
        }),
      )
      .filter(
        (s) =>
          s.weight >= least &&
          s.more >= 0 &&
          s.more < MOST_ADDED_PER_EXERCISE &&
          s.sets < MOST_SETS_PER_EXERCISE,
      )
      .sort((a, b) => b.weight - a.weight || a.sets - b.sets);
    if (!best) break;
    push(adds, best.slot, 1);
    left -= best.weight;
  }
  return adds;
}

/**
 * The same change with, for each set added, one taken from the same session where `allowed`:
 * the session lasts as long. From the exercise with the most sets, then from the last one,
 * as the first ones of a session matter more; or first from what trains the muscle to
 * `relieve`.
 */
function withSwaps(
  routines: Routine[],
  changes: Change[],
  change: Change,
  allowed: (changes: Change[]) => boolean,
  relieve?: string,
): Change {
  const relief = (e: RoutineExercise) => (relieve ? (e.muscles[relieve] ?? 0) : 0);
  const before = changes.flatMap((c) => c.moves);
  const cuts: Move[] = [];
  for (const add of change.moves) {
    const routine = routines.find((r) => r.id === add.routineId)!;
    for (let set = 0; set < add.sets; set++) {
      const best = routine.exercises
        .map((exercise, index) => {
          const own = at(routine.id, index, [...before, ...change.moves, ...cuts]);
          return {
            slot: { routineId: routine.id, index, exercise },
            sets: exercise.working_sets + total(own),
            fed: own.some((m) => m.sets > 0),
            taken: -total(own),
          };
        })
        // Its muscles are only guessed: nothing to take a decision on.
        .filter(
          (s) => !isUnconfirmed(s.slot.exercise) && Object.keys(s.slot.exercise.muscles).length,
        )
        .filter((s) => !s.fed && s.taken < MOST_TAKEN_PER_EXERCISE && s.sets > LEAST_SETS_LEFT)
        .sort(
          (a, b) =>
            relief(b.slot.exercise) - relief(a.slot.exercise) ||
            b.sets - a.sets ||
            b.slot.index - a.slot.index,
        )
        .find((s) => {
          const tried = copy(cuts);
          push(tried, s.slot, -1);
          return allowed([...changes, { ...change, moves: [...change.moves, ...tried] }]);
        });
      if (!best) break;
      push(cuts, best.slot, -1);
    }
  }
  const moves = [...change.moves, ...cuts];
  return { ...change, moves, cost: total(moves) };
}

/** An exercise for this muscle the program lacks, in the session that suits it best. */
function newExercise(
  routines: Routine[],
  muscle: string,
  missing: number,
  library: LibraryExercise[],
): Change | undefined {
  const known = new Set(routines.flatMap((r) => r.exercises.map((e) => e.template_id)));
  const unknown = library.filter((e) => !known.has(e.template_id));
  const [best] = recommendations(unknown, new Set(), muscle, 1);
  if (!best) return undefined;
  const { exercise } = best;
  const sets = Math.min(
    NEW_EXERCISE_SETS.most,
    Math.max(NEW_EXERCISE_SETS.least, Math.ceil(missing / best.weight)),
  );
  const fit = new Map(routines.map((r) => [r, likeness(r, exercise.muscles)]));
  const [routine] = [...routines].sort(
    (a, b) => fit.get(b)! - fit.get(a)! || setsOf(a) - setsOf(b),
  );
  const { template_id, title, source, muscles } = exercise;
  const move = {
    routineId: routine.id,
    exercise: { template_id, title, source, muscles, working_sets: 0 },
    sets,
  };
  return { muscle, moves: [move], cost: sets, isNew: true };
}

/** How much of a session already goes to the muscles of an exercise, 0 to 1. */
function likeness(routine: Routine, muscles: MuscleWeights): number {
  const shared = routine.exercises.reduce(
    (sum, e) =>
      sum +
      e.working_sets *
        Object.entries(muscles).reduce((s, [id, w]) => s + w * (e.muscles[id] ?? 0), 0),
    0,
  );
  return shared / (setsOf(routine) || 1);
}

/**
 * Whether the sets taken away can be spared, the sets added set aside: the user may refuse
 * some of the changes and keep the others. A muscle short of its goal loses nothing; one
 * that gives most of a set away keeps well over its goal, the others keep theirs; and no two
 * sides become unbalanced.
 */
function leavesEnough(
  program: MuscleLine[],
  before: MuscleLine[],
  after: MuscleLine[],
  goals: Goals,
): boolean {
  const spared = after.every((muscle, i) => {
    const lost = before[i].sets_per_week - muscle.sets_per_week;
    if (isIgnored(goals, muscle.id) || lost < 0.01) return true;
    if (missingSets(goals, program[i]) > 0) return false;
    const target = targetOf(goals, muscle.id);
    const largest = Math.max(...after.map((m, j) => before[j].sets_per_week - m.sets_per_week));
    return muscle.sets_per_week >= target * (lost > largest / 2 ? TO_SPARE : 1);
  });
  return spared && imbalances(after, goals).length <= imbalances(before, goals).length;
}

function onlyCuts(changes: Change[]): Change[] {
  return changes.map((c) => ({ ...c, moves: c.moves.filter((m) => m.sets < 0) }));
}

function at(routineId: string, index: number, moves: Move[]): Move[] {
  return moves.filter((m) => m.routineId === routineId && m.index === index);
}

/** The sets a session gained. */
function added(routineId: string, moves: Move[]): number {
  return total(moves.filter((m) => m.routineId === routineId));
}

function total(moves: Move[]): number {
  return moves.reduce((sum, m) => sum + m.sets, 0);
}

function push(moves: Move[], slot: Omit<Move, 'sets'>, sets: number): void {
  const [same] = at(slot.routineId, slot.index!, moves);
  if (same) same.sets += sets;
  else moves.push({ ...slot, sets });
}

function copy(moves: Move[]): Move[] {
  return moves.map((m) => ({ ...m }));
}
