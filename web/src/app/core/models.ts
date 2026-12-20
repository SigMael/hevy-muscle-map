/** Shapes of the muscle-api JSON responses. */

export interface Report {
  weeks: number;
  workouts: number;
  working_sets: number;
  muscles: MuscleLine[];
  weightlifting: LiftLine[];
  not_attributed: ReasonLine[];
  estimated_exercises: ExerciseLine[];
  hevy_groups: GroupLine[];
}

export interface MuscleLine {
  id: string;
  name: string;
  name_fr: string;
  region: Region;
  hevy_group: string;
  sets_per_week: number;
  /** Share of the sets estimated from Hevy's groups, 0 to 1. */
  estimated_share: number;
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

export type Correction = { same_as: string } | { muscles: Record<string, number> };

export interface CustomExercise {
  template_id: string;
  title: string;
  working_sets: number;
  correction: Correction | null;
  suggestions: Suggestion[];
}

export interface Suggestion {
  template_id: string;
  title: string;
  confidence: 'exact' | 'high' | 'medium' | 'low';
}
