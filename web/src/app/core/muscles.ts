import { Lang } from './i18n';
import { LibraryExercise, MuscleInfo, MuscleWeights, Region } from './models';

export const REGIONS: Region[] = ['chest', 'shoulders', 'arms', 'back', 'core', 'legs', 'neck'];

/** How much one set of an exercise counts for a muscle, from the prime mover down. */
export type Level = 'target' | 'strong' | 'synergist' | 'minor';

export const LEVELS: { level: Level; weight: number }[] = [
  { level: 'target', weight: 1 },
  { level: 'strong', weight: 0.75 },
  { level: 'synergist', weight: 0.5 },
  { level: 'minor', weight: 0.25 },
];

/** The level closest to a weight: estimates from Hevy's groups can fall in between. */
export function levelOf(weight: number): Level {
  return LEVELS.reduce((best, candidate) =>
    Math.abs(candidate.weight - weight) < Math.abs(best.weight - weight) ? candidate : best,
  ).level;
}

export function weightOf(level: Level): number {
  return LEVELS.find((l) => l.level === level)!.weight;
}

export function muscleName(muscle: MuscleInfo, lang: Lang): string {
  return lang === 'fr' ? muscle.name_fr : muscle.name;
}

/** The name for lists and charts, where space is short. */
export function shortName(muscle: MuscleInfo, lang: Lang): string {
  return (lang === 'fr' ? muscle.short_fr : muscle.short) ?? muscleName(muscle, lang);
}

/** The muscles of a profile, heaviest first, then in the referential's order. */
export function byWeight(weights: MuscleWeights, muscles: MuscleInfo[]): MuscleInfo[] {
  const order = new Map(muscles.map((m, index) => [m.id, index]));
  return muscles
    .filter((m) => weights[m.id] !== undefined)
    .sort((a, b) => weights[b.id] - weights[a.id] || order.get(a.id)! - order.get(b.id)!);
}

/** Weightlifting competition lifts are tracked on their own, not on the muscle map. */
export function isCompetitionLift(exercise: LibraryExercise): boolean {
  return (
    exercise.weightlifting !== undefined &&
    exercise.weightlifting !== 'pull' &&
    exercise.weightlifting !== 'squat'
  );
}
