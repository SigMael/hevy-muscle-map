//! The user's custom exercises: suggestions, and the corrections they choose.
//!
//! - `GET /api/custom-exercises?weeks=52`: custom exercises used over the period, most used
//!   first, with their current correction and the best built-in matches.
//! - `PUT /api/corrections/{template_id}`: `{"same_as": "<built-in id>"}` or
//!   `{"muscles": {"brachialis": 1.0, ...}}`.
//! - `DELETE /api/corrections/{template_id}`: back to the estimate from Hevy's groups.

use std::collections::{BTreeMap, HashMap};

use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum_extra::extract::SignedCookieJar;
use chrono::{Duration, Utc};
use muscle_engine::{ExerciseKind, ExerciseMapping, MuscleId, Overrides, Suggester};
use serde::{Deserialize, Serialize};

use crate::auth::session_user;
use crate::error::ApiError;
use crate::store::{Account, Correction};
use crate::sync::synced_account;
use crate::{AppState, Engine};

const SUGGESTIONS_SHOWN: usize = 3;
const DEFAULT_WEEKS: i64 = 52;

#[derive(Deserialize)]
pub struct ListParams {
    weeks: Option<u32>,
}

#[derive(Serialize)]
pub struct CustomExercise {
    template_id: String,
    title: String,
    working_sets: usize,
    correction: Option<Correction>,
    suggestions: Vec<SuggestionLine>,
}

#[derive(Serialize)]
struct SuggestionLine {
    template_id: String,
    title: String,
    confidence: &'static str,
}

pub async fn list(
    State(state): State<AppState>,
    jar: SignedCookieJar,
    Query(params): Query<ListParams>,
) -> Result<Json<Vec<CustomExercise>>, ApiError> {
    let user_id = session_user(&jar)?;
    let account = synced_account(&state, &user_id).await?;
    let corrections = state.store.corrections(&user_id).await?;
    let weeks = params.weeks.map_or(DEFAULT_WEEKS, i64::from);
    let sets = working_sets_since(&account, Utc::now() - Duration::weeks(weeks));
    let suggester = Suggester::new(&state.engine.catalog, &account.templates);

    let mut customs: Vec<_> = account
        .templates
        .iter()
        .filter(|t| t.is_custom && sets.contains_key(t.id.as_str()))
        .map(|template| CustomExercise {
            template_id: template.id.clone(),
            title: template.title.clone(),
            working_sets: sets[template.id.as_str()],
            correction: corrections.get(&template.id).cloned(),
            suggestions: suggester
                .suggest(template, SUGGESTIONS_SHOWN)
                .into_iter()
                .map(|s| SuggestionLine {
                    template_id: s.template_id,
                    title: s.title,
                    confidence: s.confidence.as_str(),
                })
                .collect(),
        })
        .collect();
    customs.sort_by(|a, b| {
        b.working_sets
            .cmp(&a.working_sets)
            .then(a.title.cmp(&b.title))
    });
    Ok(Json(customs))
}

pub async fn put(
    State(state): State<AppState>,
    jar: SignedCookieJar,
    Path(template_id): Path<String>,
    Json(correction): Json<Correction>,
) -> Result<StatusCode, ApiError> {
    let user_id = session_user(&jar)?;
    let account = synced_account(&state, &user_id).await?;
    let is_own_custom = account
        .templates
        .iter()
        .any(|t| t.id == template_id && t.is_custom);
    if !is_own_custom {
        return Err(ApiError::BadRequest(
            "only your own custom exercises can be corrected",
        ));
    }
    let mapping = mapping_of(&state.engine, &correction)?;
    Overrides::default()
        .insert(&template_id, mapping, &state.engine.referential)
        .map_err(|_| ApiError::BadRequest("unknown muscle or weight outside (0, 1]"))?;
    state
        .store
        .save_correction(&user_id, &template_id, correction)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn delete(
    State(state): State<AppState>,
    jar: SignedCookieJar,
    Path(template_id): Path<String>,
) -> Result<StatusCode, ApiError> {
    let user_id = session_user(&jar)?;
    state
        .store
        .delete_correction(&user_id, &template_id)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

/// The engine overrides for the user's corrections. A correction that no longer resolves
/// (a built-in exercise removed from the catalog) is skipped: the estimate applies again.
pub fn overrides_of(engine: &Engine, corrections: &BTreeMap<String, Correction>) -> Overrides {
    let mut overrides = Overrides::default();
    for (template_id, correction) in corrections {
        if let Ok(mapping) = mapping_of(engine, correction) {
            let _ = overrides.insert(template_id, mapping, &engine.referential);
        }
    }
    overrides
}

fn mapping_of(engine: &Engine, correction: &Correction) -> Result<ExerciseMapping, ApiError> {
    match correction {
        Correction::SameAs(built_in) => engine
            .catalog
            .mapping(built_in)
            .cloned()
            .ok_or(ApiError::BadRequest("unknown built-in exercise")),
        Correction::Muscles(muscles) => Ok(ExerciseMapping {
            kind: ExerciseKind::Strength,
            muscles: muscles
                .iter()
                .map(|(id, weight)| (MuscleId::new(id.as_str()), *weight))
                .collect(),
            weightlifting: None,
        }),
    }
}

fn working_sets_since(account: &Account, since: chrono::DateTime<Utc>) -> HashMap<&str, usize> {
    let mut sets = HashMap::new();
    let exercises = account
        .workouts
        .values()
        .filter(|w| w.start_time >= since)
        .flat_map(|w| &w.exercises);
    for exercise in exercises {
        *sets
            .entry(exercise.exercise_template_id.as_str())
            .or_default() += exercise.working_sets();
    }
    sets
}
