//! The subset of Hevy API payloads the engine reads (`/v1/exercise_templates`, `/v1/workouts`).

use chrono::{DateTime, FixedOffset};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ExerciseTemplate {
    pub id: String,
    pub title: String,
    pub primary_muscle_group: String,
    #[serde(default)]
    pub secondary_muscle_groups: Vec<String>,
    /// `barbell`, `dumbbell`, `machine`, `resistance_band`... or `none`.
    #[serde(default)]
    pub equipment: Option<String>,
    #[serde(default)]
    pub is_custom: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Workout {
    pub id: String,
    pub start_time: DateTime<FixedOffset>,
    #[serde(default)]
    pub exercises: Vec<WorkoutExercise>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct WorkoutExercise {
    pub exercise_template_id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub sets: Vec<WorkoutSet>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct WorkoutSet {
    /// `warmup`, `normal`, `failure` or `dropset`.
    #[serde(rename = "type")]
    pub set_type: String,
    #[serde(default)]
    pub reps: Option<u32>,
    #[serde(default)]
    pub weight_kg: Option<f64>,
}

impl WorkoutSet {
    /// Warm-up sets do not count towards training volume.
    pub fn is_working(&self) -> bool {
        self.set_type != "warmup"
    }
}

impl WorkoutExercise {
    pub fn working_sets(&self) -> usize {
        self.sets.iter().filter(|set| set.is_working()).count()
    }
}
