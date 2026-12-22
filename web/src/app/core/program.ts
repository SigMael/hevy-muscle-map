/**
 * What a program of saved routines would bring each muscle in a week, before doing it: the
 * planned sets, against what each muscle needs. Pure functions of the API's data.
 */
import { missingSets, recommendations, targetOf } from './insights';
import { Library, MuscleInfo, MuscleLine, Routine, RoutineExercise } from './models';
import { byWeight } from './muscles';
import { ACCESSORY_MUSCLES, HIGH_ABOVE } from './zones';

export const DAYS_PER_WEEK = 7;
/** The longest cycle to plan for, in days. */
export const LONGEST_CYCLE = 28;
/** An exercise mostly for a muscle: at least "strong" (three dots of four). */
const MOSTLY = 0.75;
/** The most sets worth adding to one exercise in one session. */
const SETS_ADDED_AT_MOST = 3;

/** The routines of one folder; null for Hevy's default one. */
export function routinesIn(routines: Routine[], folder: number | null): Routine[] {
  return routines.filter((r) => r.folder_id === folder);
}

/** The folder the user works on: the one with the last routine changed. */
export function currentFolder(routines: Routine[]): number | null {
  const [latest] = [...routines].sort((a, b) =>
    (b.updated_at ?? '').localeCompare(a.updated_at ?? ''),
  );
  return latest?.folder_id ?? null;
}

export function setsOf(routine: Routine): number {
  return routine.exercises.reduce((sum, e) => sum + e.working_sets, 0);
}

/** The sets one session brings each muscle, by id. */
export function sessionVolume(routine: Routine): Map<string, number> {
  const volume = new Map<string, number>();
  for (const exercise of routine.exercises) {
    for (const [muscle, weight] of Object.entries(exercise.muscles)) {
      volume.set(muscle, (volume.get(muscle) ?? 0) + weight * exercise.working_sets);
    }
  }
  return volume;
}

/** The muscles a session is for: those it gives the most sets, the biggest first. */
export function mainMuscles(routine: Routine, muscles: MuscleInfo[], limit = 3): MuscleInfo[] {
  return byWeight(Object.fromEntries(sessionVolume(routine)), muscles).slice(0, limit);
}

/**
 * Every muscle with the sets a week the program would bring, each routine done once in
 * a cycle of so many days. A week is what the studies count in, whatever the cycle.
 */
export function planned(
  muscles: MuscleLine[],
  routines: Routine[],
  cycleDays: number,
): MuscleLine[] {
  const turns = DAYS_PER_WEEK / cycleDays;
  const volumes = routines.map(sessionVolume);
  const estimated = routines.map((r) =>
    sessionVolume({ ...r, exercises: r.exercises.filter(isEstimated) }),
  );
  const total = (parts: Map<string, number>[], id: string) =>
    parts.reduce((sum, volume) => sum + (volume.get(id) ?? 0), 0);
  return muscles.map((muscle) => {
    const sets = total(volumes, muscle.id);
    return {
      ...muscle,
      sets_per_week: Math.round(sets * turns * 100) / 100,
      estimated_share: sets > 0 ? total(estimated, muscle.id) / sets : 0,
      by_week: undefined,
    };
  });
}

/**
 * How long a cycle of so many sessions takes someone who trains so often: a week without
 * any workout to tell.
 */
export function usualCycle(sessions: number, workoutsPerWeek: number): number {
  if (workoutsPerWeek <= 0) return DAYS_PER_WEEK;
  const days = Math.round((DAYS_PER_WEEK * sessions) / workoutsPerWeek);
  return Math.min(LONGEST_CYCLE, Math.max(1, days));
}

/** A custom exercise the user has not matched yet. */
export function isEstimated(exercise: RoutineExercise): boolean {
  return exercise.source === 'guess' || exercise.source === 'estimate';
}

/** How the program meets the user's need, muscle by muscle; small accessory ones aside. */
export interface Coverage {
  /** The muscles that reach their target, out of `total`. */
  covered: number;
  total: number;
  /** Those that do not: the user's priorities first, then the furthest from its target. */
  short: MuscleLine[];
  /** Those above the volume where more brings the least. */
  high: MuscleLine[];
}

export function coverageOf(lines: MuscleLine[], focus: string[]): Coverage {
  const counted = lines.filter((m) => !ACCESSORY_MUSCLES.has(m.id) || focus.includes(m.id));
  const missing = (m: MuscleLine) => missingSets(m.sets_per_week, focus.includes(m.id));
  const short = counted
    .filter((m) => missing(m) > 0)
    .sort(
      (a, b) =>
        Number(focus.includes(b.id)) - Number(focus.includes(a.id)) || missing(b) - missing(a),
    );
  return {
    covered: counted.length - short.length,
    total: counted.length,
    short,
    high: counted.filter((m) => m.sets_per_week > HIGH_ABOVE),
  };
}

/** A change to one session that brings a muscle to its target, or closer to it. */
export interface Fix {
  routine: Routine;
  /** An exercise of the session, or one to add to it. */
  exercise: RoutineExercise;
  /** Sets to add each time the session is done. */
  sets: number;
  /** Whether the exercise is not in the session yet. */
  added: boolean;
}

/**
 * The simplest change for a muscle under its target: more sets of an exercise of the program
 * that is mostly for it, or else an exercise to add, one the user knows first, to the
 * session that already trains it, or its region, the most.
 */
export function fixFor(
  muscle: MuscleLine,
  focused: boolean,
  routines: Routine[],
  cycleDays: number,
  library: Library | undefined,
): Fix | undefined {
  const turns = DAYS_PER_WEEK / cycleDays;
  const target = targetOf(focused);
  const missing = target - muscle.sets_per_week;
  if (routines.length === 0 || missing <= 0) return undefined;
  const setsOfWeight = (weight: number) =>
    Math.min(SETS_ADDED_AT_MOST, Math.ceil(missing / (weight * turns)));

  const planned = mostTargeted(muscle.id, routines);
  if (planned) {
    return { ...planned, sets: setsOfWeight(planned.exercise.muscles[muscle.id]), added: false };
  }
  if (!library) return undefined;
  const muscles = library.muscles.map((m) => (m.id === muscle.id ? muscle : m));
  const [best] = recommendations({ ...library, muscles }, muscle.id, target, 1);
  if (!best) return undefined;
  const { template_id, title, source, muscles: weights } = best.exercise;
  return {
    routine: sessionFor(muscle, routines, library.muscles),
    exercise: { template_id, title, source, muscles: weights, working_sets: 0 },
    sets: setsOfWeight(best.weight),
    added: true,
  };
}

/** The program with changes made to it: the saved routines are left as they are. */
export function withFixes(routines: Routine[], fixes: Fix[]): Routine[] {
  return routines.map((routine) => {
    const exercises = routine.exercises.map((e) => ({ ...e }));
    for (const fix of fixes.filter((f) => f.routine.id === routine.id)) {
      const planned = exercises.find((e) => e.template_id === fix.exercise.template_id);
      if (planned) planned.working_sets += fix.sets;
      else exercises.push({ ...fix.exercise, working_sets: fix.sets });
    }
    return { ...routine, exercises };
  });
}

/** Adds a change to the others: one line per exercise and session, whatever it took. */
export function addFix(fixes: Fix[], fix: Fix): Fix[] {
  const same = fixes.findIndex((f) => sameFix(f, fix));
  return same < 0
    ? [...fixes, fix]
    : fixes.map((f, index) => (index === same ? { ...f, sets: f.sets + fix.sets } : f));
}

export function sameFix(a: Fix, b: Fix): boolean {
  return a.routine.id === b.routine.id && a.exercise.template_id === b.exercise.template_id;
}

/** The planned exercise most for a muscle; between equals, the one with the fewest sets. */
function mostTargeted(
  muscleId: string,
  routines: Routine[],
): { routine: Routine; exercise: RoutineExercise } | undefined {
  const weight = (e: RoutineExercise) => e.muscles[muscleId] ?? 0;
  const share = (e: RoutineExercise) =>
    weight(e) / Object.values(e.muscles).reduce((sum, w) => sum + w, 0);
  return routines
    .flatMap((routine) => routine.exercises.map((exercise) => ({ routine, exercise })))
    .filter(({ exercise }) => weight(exercise) >= MOSTLY)
    .sort(
      ({ exercise: a }, { exercise: b }) =>
        weight(b) - weight(a) || share(b) - share(a) || a.working_sets - b.working_sets,
    )[0];
}

/** The session an exercise for this muscle fits best. */
function sessionFor(muscle: MuscleLine, routines: Routine[], muscles: MuscleInfo[]): Routine {
  const region = muscles.filter((m) => m.region === muscle.region).map((m) => m.id);
  const volumes = new Map(routines.map((r) => [r, sessionVolume(r)]));
  const own = (r: Routine) => volumes.get(r)!.get(muscle.id) ?? 0;
  const near = (r: Routine) => region.reduce((sum, id) => sum + (volumes.get(r)!.get(id) ?? 0), 0);
  return [...routines].sort((a, b) => own(b) - own(a) || near(b) - near(a))[0];
}
