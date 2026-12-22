/**
 * What a program of saved routines would bring each muscle in a week, before doing it: the
 * planned sets, against what each muscle needs. Pure functions of the API's data.
 */
import { MuscleInfo, MuscleLine, Routine, RoutineExercise } from './models';
import { byWeight } from './muscles';

export const DAYS_PER_WEEK = 7;
/** The longest cycle to plan for, in days. */
export const LONGEST_CYCLE = 28;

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
export function mainMuscles(routine: Routine, muscles: MuscleInfo[], limit: number): MuscleInfo[] {
  return byWeight(Object.fromEntries(sessionVolume(routine)), muscles).slice(0, limit);
}

/** An exercise of a session, and what its sets count for on one muscle. */
export interface Contribution {
  exercise: RoutineExercise;
  weight: number;
  sets: number;
}

/** Where a muscle's sets come from in a session, the biggest part first. */
export function contributions(routine: Routine, muscle: string): Contribution[] {
  return routine.exercises
    .map((exercise) => {
      const weight = exercise.muscles[muscle] ?? 0;
      return { exercise, weight, sets: weight * exercise.working_sets };
    })
    .filter((part) => part.sets > 0)
    .sort((a, b) => b.sets - a.sets);
}

/**
 * Every muscle with the sets one session brings it: `sets_per_week` holds those of the
 * session, for what draws a figure.
 */
export function inSession(muscles: MuscleLine[], routine: Routine): MuscleLine[] {
  return planned(muscles, [routine], DAYS_PER_WEEK);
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

/** An exercise of the program to confirm, and the sets a cycle has of it. */
export interface Unconfirmed {
  exercise: RoutineExercise;
  sets: number;
}

/** The program's exercises whose muscles are not confirmed, the most sets first. */
export function toConfirm(routines: Routine[]): Unconfirmed[] {
  const byId = new Map<string, Unconfirmed>();
  for (const exercise of routines.flatMap((r) => r.exercises)) {
    if (!isUnconfirmed(exercise)) continue;
    const sets = (byId.get(exercise.template_id)?.sets ?? 0) + exercise.working_sets;
    byId.set(exercise.template_id, { exercise, sets });
  }
  return [...byId.values()].sort((a, b) => b.sets - a.sets);
}

/** Share of the program's sets that count with muscles sourced or confirmed, 0 to 1. */
export function confirmedShare(routines: Routine[]): number {
  const exercises = routines.flatMap((r) => r.exercises);
  const sets = (list: RoutineExercise[]) => list.reduce((sum, e) => sum + e.working_sets, 0);
  const total = sets(exercises);
  return total > 0 ? 1 - sets(exercises.filter(isUnconfirmed)) / total : 1;
}

/** Estimated, or counted for no muscle at all. */
export function isUnconfirmed(exercise: RoutineExercise): boolean {
  return isEstimated(exercise) || exercise.source === 'none';
}

/** Where a muscle's sets come from in a whole program, in sets a week, biggest first. */
export function weeklyContributions(
  routines: Routine[],
  muscle: string,
  cycleDays: number,
): (Contribution & { routine: Routine })[] {
  const turns = DAYS_PER_WEEK / cycleDays;
  return routines
    .flatMap((routine) =>
      contributions(routine, muscle).map((part) => ({
        ...part,
        routine,
        sets: part.sets * turns,
      })),
    )
    .sort((a, b) => b.sets - a.sets);
}
