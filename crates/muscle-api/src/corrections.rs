//! The user's custom exercises: suggestions, and the corrections they choose.
//!
//! - `GET /api/custom-exercises?weeks=52`: custom exercises used over the period, most used
//!   first, with their current correction, the muscles they count for and the best built-in
//!   matches. The muscles of the referential come along, for the muscle editor.
//! - `PUT /api/corrections/{template_id}`: `{"same_as": "<built-in id>"}` or
//!   `{"muscles": {"brachialis": 1.0, ...}}`, in the user's own muscles. Built-in exercises
//!   take `muscles` too: the user's say on how an exercise works them.
//! - `DELETE /api/corrections/{template_id}`: back to the estimate from Hevy's groups.

use std::collections::BTreeMap;

use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum_extra::extract::SignedCookieJar;
use chrono::{DateTime, Utc};
use muscle_engine::{
    Attribution, ExerciseKind, ExerciseMapping, MuscleId, MuscleSetup, Overrides, Suggester,
};
use serde::{Deserialize, Serialize};

use crate::auth::session_user;
use crate::error::ApiError;
use crate::report::{MuscleInfo, muscle_infos};
use crate::store::{Account, Correction};
use crate::sync::synced_account;
use crate::{AppState, Engine, period};

const SUGGESTIONS_SHOWN: usize = 3;
const DEFAULT_WEEKS: u32 = 52;

#[derive(Deserialize)]
pub struct ListParams {
    weeks: Option<u32>,
}

#[derive(Serialize)]
pub struct CustomExercises {
    muscles: Vec<MuscleInfo>,
    exercises: Vec<CustomExercise>,
}

#[derive(Serialize)]
pub struct CustomExercise {
    template_id: String,
    title: String,
    working_sets: usize,
    correction: Option<Correction>,
    /// What one working set counts for now: the correction, else the estimate from Hevy's
    /// groups. Empty when Hevy's group says nothing about muscles.
    muscles: BTreeMap<String, f64>,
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
) -> Result<Json<CustomExercises>, ApiError> {
    let user_id = session_user(&jar)?;
    let weeks = period::weeks(params.weeks, DEFAULT_WEEKS)?;
    let account = synced_account(&state, &user_id).await?;
    let corrections = state.store.corrections(&user_id).await?;
    let setup = state.store.setup(&user_id).await?;
    Ok(Json(build(
        &state.engine,
        &account,
        &corrections,
        &setup,
        weeks,
        Utc::now(),
    )))
}

/// The custom exercises used in the `weeks` weeks before `now`.
pub fn build(
    engine: &Engine,
    account: &Account,
    corrections: &BTreeMap<String, Correction>,
    setup: &MuscleSetup,
    weeks: u32,
    now: DateTime<Utc>,
) -> CustomExercises {
    let workouts = period::workouts(account, weeks, now);
    let sets = period::working_sets(&workouts);
    let overrides = overrides_of(engine, corrections, setup);
    let suggester = Suggester::new(&engine.catalog, &account.templates);

    let mut exercises: Vec<_> = account
        .templates
        .iter()
        .filter(|t| t.is_custom && sets.contains_key(t.id.as_str()))
        .map(|template| CustomExercise {
            template_id: template.id.clone(),
            title: template.title.clone(),
            working_sets: sets[template.id.as_str()],
            correction: corrections.get(&template.id).cloned(),
            muscles: match engine
                .catalog
                .attribute(&template.id, Some(template), &overrides)
            {
                Attribution::Muscles { profile, .. } => setup
                    .apply(
                        &engine.referential,
                        &template.id,
                        &profile,
                        &engine.catalog.details(&template.id, &overrides),
                    )
                    .into_iter()
                    .map(|(muscle, weight)| (muscle.to_string(), weight))
                    .collect(),
                Attribution::NotAttributed(_) => BTreeMap::new(),
            },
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
    exercises.sort_by(|a, b| {
        b.working_sets
            .cmp(&a.working_sets)
            .then(a.title.cmp(&b.title))
    });
    CustomExercises {
        muscles: muscle_infos(engine, setup),
        exercises,
    }
}

pub async fn put(
    State(state): State<AppState>,
    jar: SignedCookieJar,
    Path(template_id): Path<String>,
    Json(correction): Json<Correction>,
) -> Result<StatusCode, ApiError> {
    let user_id = session_user(&jar)?;
    let account = synced_account(&state, &user_id).await?;
    let template = account.templates.iter().find(|t| t.id == template_id);
    let built_in = state.engine.catalog.mapping(&template_id).is_some();
    match (template.map(|t| t.is_custom), &correction) {
        (Some(true), _) => {}
        (Some(false), Correction::Muscles(_)) => {}
        (None, Correction::Muscles(_)) if built_in => {}
        (Some(false), Correction::SameAs(_)) | (None, Correction::SameAs(_)) if built_in => {
            return Err(ApiError::BadRequest(
                "a built-in exercise takes muscles, not another exercise",
            ));
        }
        _ => return Err(ApiError::BadRequest("unknown exercise")),
    }
    let setup = state.store.setup(&user_id).await?;
    let mapping = mapping_of(&state.engine, &correction)?;
    Overrides::default()
        .insert(
            &template_id,
            mapping,
            &setup.known(&state.engine.referential),
        )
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
/// (a built-in exercise removed from the catalog, a muscle the user removed) is skipped:
/// the exercise's usual profile applies again.
pub fn overrides_of(
    engine: &Engine,
    corrections: &BTreeMap<String, Correction>,
    setup: &MuscleSetup,
) -> Overrides {
    let known = setup.known(&engine.referential);
    let mut overrides = Overrides::default();
    for (template_id, correction) in corrections {
        if let Ok(mapping) = mapping_of(engine, correction) {
            let _ = overrides.insert(template_id, mapping, &known);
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
            details: Default::default(),
            weightlifting: None,
        }),
    }
}
