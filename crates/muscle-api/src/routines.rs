//! `GET /api/routines`: the user's saved routines and their folders, with what one working
//! set of each exercise counts for, next to the volume of their last weeks. The front adds
//! the sessions of a program up, so that trying another number of sessions is immediate.
//!
//! Routines are read from Hevy each time and never kept: they change often, and they may
//! only be read with a permission that users connected before this page did not give. Without
//! a routine to read, the sessions of the last days of training stand in for them: the front
//! shows them the same way.

use std::collections::{BTreeMap, HashMap, HashSet};

use axum::Json;
use axum::extract::State;
use axum_extra::extract::SignedCookieJar;
use chrono::{DateTime, Duration, Utc};
use muscle_engine::hevy::ExerciseTemplate;
use muscle_engine::{Overrides, VolumeCalculator};
use serde::Serialize;

use crate::auth::session_user;
use crate::corrections::overrides_with_planned;
use crate::error::ApiError;
use crate::goals::WithGoals;
use crate::hevy::{HevyError, Routine, RoutineFolder};
use crate::library::weights_of;
use crate::report::{MuscleLine, muscle_lines, round};
use crate::store::{Account, Correction};
use crate::sync::{access_token, know_templates, synced_account};
use crate::{AppState, Engine, period};

/// Long enough to tell a habit from a busy week.
const WEEKS: u32 = 12;
/// The days before their last workout that stand for a program, for a user without routines.
const RECENT_DAYS: i64 = 7;

#[derive(Serialize)]
pub struct Routines {
    /// The weeks `muscles` is averaged over.
    averaged_weeks: u32,
    /// Over the same weeks, but those without a workout.
    workouts_per_week: f64,
    /// Every muscle with its sets per week today.
    muscles: Vec<MuscleLine>,
    /// In the user's order.
    folders: Vec<FolderLine>,
    /// Those without a working set are left out.
    routines: Vec<RoutineLine>,
    /// False when Hevy did not let the app read them: connecting again gives the permission.
    routines_allowed: bool,
    /// When there is no routine: the sessions of the last seven days of training, oldest
    /// first, each with no title and its start as `updated_at`.
    recent: Vec<RoutineLine>,
}

#[derive(Serialize)]
struct FolderLine {
    id: i64,
    title: String,
}

#[derive(Serialize)]
struct RoutineLine {
    id: String,
    title: String,
    /// None in Hevy's default folder.
    folder_id: Option<i64>,
    updated_at: Option<DateTime<Utc>>,
    exercises: Vec<ExerciseLine>,
}

#[derive(Serialize)]
struct ExerciseLine {
    template_id: String,
    title: String,
    working_sets: usize,
    /// As in the library, or `none` when it counts for no muscle.
    source: &'static str,
    muscles: BTreeMap<String, f64>,
}

pub async fn routines(
    State(state): State<AppState>,
    jar: SignedCookieJar,
) -> Result<Json<WithGoals<Routines>>, ApiError> {
    let user_id = session_user(&jar)?;
    let mut account = synced_account(&state, &user_id).await?;
    let corrections = state.store.corrections(&user_id).await?;
    let token = access_token(&state, &user_id).await?;
    let (routines, folders) = tokio::join!(
        state.hevy.routines(&token),
        state.hevy.routine_folders(&token)
    );
    let routines = match routines {
        Ok(routines) => Some(routines),
        // The token is valid: what is missing is the permission.
        Err(HevyError::Unauthorized) => None,
        Err(error) => return Err(error.into()),
    };
    // Without the folders, the routines can still be read as one list.
    let folders = folders.unwrap_or_else(|error| {
        tracing::warn!(%error, "routine folders not read");
        Vec::new()
    });
    // A new program may use custom exercises created since the last sync.
    let planned = routines
        .iter()
        .flatten()
        .flat_map(|r| &r.exercises)
        .map(|e| e.exercise_template_id.as_str());
    know_templates(&state, &user_id, &mut account, planned).await?;
    let routines = build(
        &state.engine,
        &account,
        &corrections,
        routines.as_deref(),
        folders,
        Utc::now(),
    );
    WithGoals::read(&state, &user_id, routines).await
}

/// `routines` is None when Hevy did not let the app read them.
pub fn build(
    engine: &Engine,
    account: &Account,
    corrections: &BTreeMap<String, Correction>,
    routines: Option<&[Routine]>,
    mut folders: Vec<RoutineFolder>,
    now: DateTime<Utc>,
) -> Routines {
    let routines_allowed = routines.is_some();
    let routines = routines.unwrap_or_default();
    let planned: HashSet<&str> = routines
        .iter()
        .flat_map(|r| &r.exercises)
        .map(|e| e.exercise_template_id.as_str())
        .collect();
    let overrides = overrides_with_planned(engine, account, corrections, &planned);
    let templates: HashMap<&str, &ExerciseTemplate> = account
        .templates
        .iter()
        .map(|t| (t.id.as_str(), t))
        .collect();
    let span = period::span(account, WEEKS, now);
    let volume = VolumeCalculator::new(&engine.catalog, &account.templates, &overrides)
        .report(period::workouts(account, WEEKS, now));
    folders.sort_by_key(|folder| folder.index);
    let lines_of = |routines: &[Routine]| -> Vec<RoutineLine> {
        routines
            .iter()
            .map(|routine| routine_line(engine, &templates, &overrides, routine))
            .filter(|routine| !routine.exercises.is_empty())
            .collect()
    };
    let routines = lines_of(routines);
    let recent = if routines.is_empty() {
        lines_of(&recent_sessions(account))
    } else {
        Vec::new()
    };

    Routines {
        averaged_weeks: span.weeks,
        workouts_per_week: round(span.pace(volume.workouts)),
        muscles: muscle_lines(engine, &volume, span.weeks),
        folders: folders
            .into_iter()
            .map(|folder| FolderLine {
                id: folder.id,
                title: folder.title,
            })
            .collect(),
        routines,
        routines_allowed,
        recent,
    }
}

/// The user's workouts of the seven days up to the last one, as if they were a program.
fn recent_sessions(account: &Account) -> Vec<Routine> {
    let mut workouts: Vec<_> = account.workouts.values().collect();
    workouts.sort_by_key(|workout| workout.start_time);
    let Some(last) = workouts.last().map(|workout| workout.start_time) else {
        return Vec::new();
    };
    workouts
        .into_iter()
        .filter(|workout| last - workout.start_time < Duration::days(RECENT_DAYS))
        .map(|workout| Routine {
            id: workout.id.clone(),
            title: String::new(),
            folder_id: None,
            updated_at: Some(workout.start_time.to_utc()),
            exercises: workout.exercises.clone(),
        })
        .collect()
}

fn routine_line(
    engine: &Engine,
    templates: &HashMap<&str, &ExerciseTemplate>,
    overrides: &Overrides,
    routine: &Routine,
) -> RoutineLine {
    let exercises = routine
        .exercises
        .iter()
        .filter(|exercise| exercise.working_sets() > 0)
        .map(|exercise| {
            let id = exercise.exercise_template_id.as_str();
            let (muscles, source) = weights_of(engine, id, templates.get(id).copied(), overrides)
                .unwrap_or((BTreeMap::new(), "none"));
            ExerciseLine {
                template_id: id.to_owned(),
                title: exercise.title.clone(),
                working_sets: exercise.working_sets(),
                source,
                muscles,
            }
        })
        .collect();
    RoutineLine {
        id: routine.id.clone(),
        title: routine.title.clone(),
        folder_id: routine.folder_id,
        updated_at: routine.updated_at,
        exercises,
    }
}
