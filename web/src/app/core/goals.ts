/**
 * What the user wants of each muscle: how much it matters, and so the sets a week it aims
 * for. Everything the app says of "enough" is measured against this.
 */
import { MuscleLine } from './models';
import { NOT_TRAINED, restColor } from './zones';

/** From what matters the most to what does not. */
export const CATEGORIES = ['priority', 'maintain', 'low', 'ignore'] as const;
export type Category = (typeof CATEGORIES)[number];
/** Those with a number of sets to aim for. */
export type TargetedCategory = Exclude<Category, 'ignore'>;

export interface Goals {
  /** Sets a week to aim for. */
  targets: Record<TargetedCategory, number>;
  /** By muscle id; a muscle left out is in its default category. */
  muscles: Record<string, Category>;
}

/** The most sets a week a category may aim for: the API refuses more. */
export const MOST_SETS = 40;
/** Past this many priorities, none really is one. */
export const MANY_PRIORITIES = 6;

/**
 * - priority, 10: where the zone of solid volume starts (see `zones.ts`).
 * - maintain, 4: the least with a detectable gain, so nothing is lost.
 * - low, 2: our choice. In young adults, a third of the sets, and even a ninth, kept the
 *   muscle gained (Bickel et al. 2011).
 */
export const DEFAULT_GOALS: Goals = {
  targets: { priority: 10, maintain: 4, low: 2 },
  muscles: {},
};

/** Small muscles most people do not train on purpose: ignored unless the user says else. */
const ACCESSORY_MUSCLES = new Set([
  'neck',
  'hip_flexors',
  'forearm_flexors',
  'forearm_extensors',
  'brachioradialis',
]);

export function categoryOf(goals: Goals, muscleId: string): Category {
  return goals.muscles[muscleId] ?? (ACCESSORY_MUSCLES.has(muscleId) ? 'ignore' : 'maintain');
}

export function isIgnored(goals: Goals, muscleId: string): boolean {
  return categoryOf(goals, muscleId) === 'ignore';
}

/** The sets a week a muscle aims for; 0 when ignored. */
export function targetOf(goals: Goals, muscleId: string): number {
  const category = categoryOf(goals, muscleId);
  return category === 'ignore' ? 0 : goals.targets[category];
}

/**
 * Whole sets a week a muscle lacks to reach its target; 0 once there. What a set counts for
 * on a muscle is an estimate: half a set is not a gap, and the app shows whole sets.
 */
export function missingSets(goals: Goals, muscle: MuscleLine): number {
  return Math.max(0, targetOf(goals, muscle.id) - Math.round(muscle.sets_per_week));
}

/** How far a muscle is on the way to its target, in percent. */
export function goalShare(goals: Goals, muscle: MuscleLine): number {
  const target = targetOf(goals, muscle.id);
  return target > 0 ? Math.min(100, (100 * muscle.sets_per_week) / target) : 100;
}

export function inCategory<T extends { id: string }>(
  goals: Goals,
  muscles: T[],
  category: Category,
): T[] {
  return muscles.filter((m) => categoryOf(goals, m.id) === category);
}

/** The same goals with some muscles moved to a category. */
export function withCategory(goals: Goals, muscleId: string, category: Category): Goals {
  return { ...goals, muscles: { ...goals.muscles, [muscleId]: category } };
}

/**
 * The same goals with another number of sets for a category. Categories keep their order:
 * one that matters more never aims for less.
 */
export function withTarget(goals: Goals, category: TargetedCategory, sets: number): Goals {
  const { least, most } = targetRange(goals, category);
  const within = Math.min(most, Math.max(least, sets));
  return { ...goals, targets: { ...goals.targets, [category]: within } };
}

export function targetRange(
  { targets }: Goals,
  category: TargetedCategory,
): { least: number; most: number } {
  switch (category) {
    case 'priority':
      return { least: targets.maintain, most: MOST_SETS };
    case 'maintain':
      return { least: targets.low, most: targets.priority };
    case 'low':
      return { least: 1, most: targets.maintain };
  }
}

/** How the volume meets the goals, muscle by muscle; ignored ones aside. */
export interface Coverage {
  /** The muscles that reach their target, out of `total`. */
  covered: number;
  total: number;
  /** Those that do not: what matters the most first, then the furthest from its target. */
  short: MuscleLine[];
}

export function coverageOf(muscles: MuscleLine[], goals: Goals): Coverage {
  const counted = muscles.filter((m) => !isIgnored(goals, m.id));
  const rank = (m: MuscleLine) => CATEGORIES.indexOf(categoryOf(goals, m.id));
  const short = counted
    .filter((m) => missingSets(goals, m) > 0)
    .sort((a, b) => rank(a) - rank(b) || goalShare(goals, a) - goalShare(goals, b));
  return { covered: counted.length - short.length, total: counted.length, short };
}

/**
 * One violet, deeper with what matters more, as blue is for the volume. Not blue, so that a
 * figure painted by category is never read as one painted by volume.
 */
const LIGHT: Record<TargetedCategory, string> = {
  priority: '#4a31b0',
  maintain: '#8a74ea',
  low: '#b9acf5',
};
const DARK: Record<TargetedCategory, string> = {
  priority: '#6a4ce2',
  maintain: '#9887ef',
  low: '#c9c0f8',
};

/** On the figure, a muscle below its goal: orange, the one colour far from every violet. */
export function belowColor(dark: boolean): string {
  return dark ? '#f0a03c' : '#e8890c';
}

/** Where a muscle stands, for a figure that says what the program lacks. */
export type Standing = 'none' | 'below' | 'reached' | 'ignored';

export function standingOf(goals: Goals, muscle: MuscleLine): Standing {
  if (isIgnored(goals, muscle.id)) return 'ignored';
  if (missingSets(goals, muscle) === 0) return 'reached';
  return muscle.sets_per_week < 0.05 ? 'none' : 'below';
}

/** Orange and red are what to look at; what is fine is blue, as the volume it has. */
export function standingColor(standing: Standing, dark: boolean): string {
  switch (standing) {
    case 'none':
      return NOT_TRAINED;
    case 'below':
      return belowColor(dark);
    case 'reached':
      return dark ? '#6aabf1' : '#338ced';
    case 'ignored':
      return restColor(dark);
  }
}

export function categoryColor(category: Category, dark: boolean): string {
  if (category === 'ignore') return dark ? '#b4b4b4' : '#d9d9d9';
  return (dark ? DARK : LIGHT)[category];
}
