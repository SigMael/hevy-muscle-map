/** Shapes of the muscle-api JSON responses. */

export interface Report {
  weeks: number;
  /** The weeks the averages are taken over: fewer than `weeks` for a recent account. */
  averaged_weeks: number;
  /** Those without any workout. */
  empty_weeks: number;
  workouts: number;
  working_sets: number;
  /** The weeks averaged, oldest first. */
  by_week: WeekLine[];
  muscles: MuscleLine[];
  weightlifting: LiftLine[];
  not_attributed: ReasonLine[];
  estimated_exercises: ExerciseLine[];
  hevy_groups: GroupLine[];
}

/** A muscle of the referential. */
export interface MuscleInfo {
  id: string;
  name: string;
  name_fr: string;
  /** Shorter names for lists; the full name when absent. */
  short?: string;
  short_fr?: string;
  /** Where it comes from: the referential, or the user's own list. */
  origin?: MuscleOrigin;
  renamed?: boolean;
  region: Region;
  hevy_group: string;
  /** A part's muscle of the default list. */
  part_of?: string;
  /** Why a lifter would follow it (optional muscles and parts). */
  why?: string;
  why_fr?: string;
}

export type MuscleOrigin = 'referential' | 'added' | 'part' | 'merged';

export interface MuscleLine extends MuscleInfo {
  sets_per_week: number;
  /** Share of the sets estimated (custom exercises not matched yet), 0 to 1. */
  estimated_share: number;
  /** In the report only: its sets in each of the report's weeks. */
  by_week?: number[];
}

/** Seven days of the period. */
export interface WeekLine {
  /** Its first day, as `2026-12-14`. */
  start: string;
  workouts: number;
  working_sets: number;
}

export type Region = 'chest' | 'shoulders' | 'arms' | 'back' | 'core' | 'legs' | 'neck';

export type LiftFamily = 'snatch' | 'clean' | 'jerk' | 'clean_and_jerk' | 'pull' | 'squat';

export interface LiftLine {
  family: LiftFamily;
  sets: number;
  reps: number;
  tonnage_kg: number;
}

export interface ReasonLine {
  reason: string;
  sets: number;
}

export interface ExerciseLine {
  template_id: string;
  title: string;
  sets: number;
}

export interface GroupLine {
  group: string;
  sets_per_week: number;
}

/** How far the first import of a user's workouts is. */
export interface ImportProgress {
  done: boolean;
  /** Pages of ten workouts. */
  pages_read: number;
  /** 0 until known. */
  page_count: number;
}

/** Weight of each muscle in one working set, by muscle id: 1, 0.75, 0.5 or 0.25. */
export type MuscleWeights = Record<string, number>;

export type Correction = { same_as: string } | { muscles: MuscleWeights };

export interface CustomExercises {
  muscles: MuscleInfo[];
  exercises: CustomExercise[];
}

export interface CustomExercise {
  template_id: string;
  title: string;
  working_sets: number;
  correction: Correction | null;
  /**
   * Where `muscles` comes from: the user's correction, a guess (the first suggestion, until
   * confirmed), Hevy's groups, or nothing (Hevy's group says nothing about muscles).
   */
  source: 'correction' | 'guess' | 'groups' | 'none';
  /** What one set counts for now; empty when not counted. */
  muscles: MuscleWeights;
  suggestions: Suggestion[];
}

/** Every exercise that trains a muscle, with the user's sets over the period. */
export interface Library {
  weeks: number;
  /** The weeks the averages are taken over, as in the report. */
  averaged_weeks: number;
  muscles: MuscleLine[];
  exercises: LibraryExercise[];
}

export interface LibraryExercise {
  template_id: string;
  title: string;
  equipment?: string;
  custom: boolean;
  /** A staple most lifters know, preferred when suggesting what to add. */
  common?: boolean;
  /** `guess` and `estimate` are estimates: a custom exercise the user has not matched. */
  source: 'curated' | 'correction' | 'guess' | 'estimate';
  /** Competition lifts (snatch, clean, jerk, clean and jerk) stay out of the muscle map. */
  weightlifting?: LiftFamily;
  muscles: MuscleWeights;
  working_sets: number;
}

export interface Suggestion {
  template_id: string;
  title: string;
  confidence: 'exact' | 'high' | 'medium' | 'low';
}

/**
 * The user's own muscle list, built from the referential's anatomy (see the engine's
 * setup): optional muscles added, muscles detailed into their anatomical parts, merges,
 * hidden muscles, names, and the user's weights for added muscles and parts.
 */
export interface MuscleSetup {
  added: string[];
  splits: string[];
  merges: Merge[];
  hidden: string[];
  names: Record<string, string>;
  /** By muscle, then exercise template id; 0: not worked. */
  weights: Record<string, MuscleWeights>;
}

export type Point = [number, number, number];

export interface Merge {
  id: string;
  name: string;
  muscles: string[];
}

export interface MyMuscles {
  /** The default list. */
  base: MuscleInfo[];
  /** Optional muscles (origin `added`) and anatomical parts (origin `part`, `part_of`). */
  catalog: MuscleInfo[];
  setup: MuscleSetup;
}

export const EMPTY_SETUP: MuscleSetup = {
  added: [],
  splits: [],
  merges: [],
  hidden: [],
  names: {},
  weights: {},
};
