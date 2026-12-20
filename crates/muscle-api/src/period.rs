//! The period a page looks at: the last `weeks` weeks of workouts.

use std::collections::HashMap;

use chrono::{DateTime, Duration, Utc};
use muscle_engine::hevy::Workout;

use crate::error::ApiError;
use crate::store::Account;

const MAX_WEEKS: u32 = 520;

/// The `weeks` query parameter, or `default` when absent.
pub fn weeks(param: Option<u32>, default: u32) -> Result<u32, ApiError> {
    let weeks = param.unwrap_or(default);
    if (1..=MAX_WEEKS).contains(&weeks) {
        Ok(weeks)
    } else {
        Err(ApiError::BadRequest("weeks must be between 1 and 520"))
    }
}

/// The workouts started in the `weeks` weeks before `now`.
pub fn workouts(account: &Account, weeks: u32, now: DateTime<Utc>) -> Vec<&Workout> {
    let since = now - Duration::weeks(i64::from(weeks));
    account
        .workouts
        .values()
        .filter(|w| w.start_time >= since)
        .collect()
}

/// Working sets (warm-ups left out) per exercise template.
pub fn working_sets<'w>(workouts: &[&'w Workout]) -> HashMap<&'w str, usize> {
    let mut sets = HashMap::new();
    for exercise in workouts.iter().flat_map(|w| &w.exercises) {
        *sets
            .entry(exercise.exercise_template_id.as_str())
            .or_default() += exercise.working_sets();
    }
    sets
}
