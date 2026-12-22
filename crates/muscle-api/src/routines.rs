//! `GET /api/routines`: the user's saved routines and their folders, with what one working
//! set of each exercise counts for, next to the volume of their last weeks. The front adds
//! the sessions of a program up, so that trying another number of sessions is immediate.
//!
//! Routines are read from Hevy each time and never kept: they change often, and they may
//! only be read with a permission that users connected before this page did not give.

use std::collections::{BTreeMap, HashMap, HashSet};

use axum::Json;
use axum::extract::State;
use axum_extra::extract::SignedCookieJar;
use chrono::{DateTime, Utc};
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

/// Long enough for a week off not to matter.
const WEEKS: u32 = 12;

#[derive(Serialize)]
pub struct Routines {
    /// The weeks `muscles` and `workouts_per_week` are averaged over.
    averaged_weeks: u32,
    workouts_per_week: f64,
    /// Every muscle with its sets per week today.
    muscles: Vec<MuscleLine>,
    /// In the user's order.
    folders: Vec<FolderLine>,
    /// Those without a working set are left out.
    routines: Vec<RoutineLine>,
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
    let routines = routines.map_err(|error| match error {
        // The token is valid: what is missing is the permission.
        HevyError::Unauthorized => ApiError::RoutinesNotAllowed,
        error => error.into(),
    })?;
    // Without the folders, the routines can still be read as one list.
    let folders = folders.unwrap_or_else(|error| {
        tracing::warn!(%error, "routine folders not read");
        Vec::new()
    });
    // A new program may use custom exercises created since the last sync.
    let planned = routines
        .iter()
        .flat_map(|r| &r.exercises)
        .map(|e| e.exercise_template_id.as_str());
    know_templates(&state, &user_id, &mut account, planned).await?;
    let routines = build(
        &state.engine,
        &account,
        &corrections,
        &routines,
        folders,
        Utc::now(),
    );
    WithGoals::read(&state, &user_id, routines).await
}

pub fn build(
    engine: &Engine,
    account: &Account,
    corrections: &BTreeMap<String, Correction>,
    routines: &[Routine],
    mut folders: Vec<RoutineFolder>,
    now: DateTime<Utc>,
) -> Routines {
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

    Routines {
        averaged_weeks: span.weeks,
        workouts_per_week: round(volume.workouts as f64 / f64::from(span.weeks)),
        muscles: muscle_lines(engine, &volume, span.weeks),
        folders: folders
            .into_iter()
            .map(|folder| FolderLine {
                id: folder.id,
                title: folder.title,
            })
            .collect(),
        routines: routines
            .iter()
            .map(|routine| routine_line(engine, &templates, &overrides, routine))
            .filter(|routine| !routine.exercises.is_empty())
            .collect(),
    }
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
