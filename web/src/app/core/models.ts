/** Shapes of the muscle-api JSON responses. */
import type { Goals } from './goals';

/** Next to what they are compared to; null until the user sets some. */
interface WithGoals {
  goals?: Goals | null;
}

export interface Report extends WithGoals {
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
  region: Region;
  hevy_group: string;
}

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
   * confirmed), Hevy's groups, or nothing (Hevy's group says nothing about muscles). As
   * `weightlifting`, matched or likely a snatch, a clean or a jerk: no muscle either.
   */
  source: 'correction' | 'guess' | 'groups' | 'weightlifting' | 'none';
  /** What one set counts for now; empty when not counted. */
  muscles: MuscleWeights;
  suggestions: Suggestion[];
}

/** Every exercise that trains a muscle, with the user's sets over the period. */
export interface Library extends WithGoals {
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
  /** Empty for a snatch, a clean or a jerk: their sets count for no muscle. */
  muscles: MuscleWeights;
  working_sets: number;
}

/** The user's saved routines, next to the volume of their last weeks. */
export interface Routines extends WithGoals {
  /** The weeks `muscles` is averaged over. */
  averaged_weeks: number;
  /** Over the same weeks, but those without a workout. */
  workouts_per_week: number;
  muscles: MuscleLine[];
  /** In the user's order. */
  folders: RoutineFolder[];
  routines: Routine[];
  /** False when the app may not read them: connecting again gives the permission. */
  routines_allowed: boolean;
  /** Without routines: the sessions last done, untitled, their start as `updated_at`. */
  recent: Routine[];
}

export interface RoutineFolder {
  id: number;
  title: string;
}

export interface Routine {
  id: string;
  title: string;
  /** Null in Hevy's default folder. */
  folder_id: number | null;
  updated_at: string | null;
  exercises: RoutineExercise[];
}

export interface RoutineExercise {
  template_id: string;
  title: string;
  working_sets: number;
  /** As in the library, or `none`: it counts for no muscle. */
  source: LibraryExercise['source'] | 'none';
  muscles: MuscleWeights;
}

export interface Suggestion {
  template_id: string;
  title: string;
  confidence: 'exact' | 'high' | 'medium' | 'low';
}
