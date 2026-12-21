//! The user's custom exercises: suggestions, and the corrections they choose.
//!
//! - `GET /api/custom-exercises?weeks=52`: custom exercises used over the period, most used
//!   first, with their current correction, the muscles they count for and the best built-in
//!   matches. The muscles of the referential come along, for the muscle editor.
//! - `PUT /api/corrections/{template_id}`: `{"same_as": "<built-in id>"}` or
//!   `{"muscles": {"brachialis": 1.0, ...}}`, in the user's own muscles. Built-in exercises
//!   take `muscles` too: the user's say on how an exercise works them.
//! - `PUT /api/corrections`: several corrections at once, by template id, all or nothing.
//! - `DELETE /api/corrections/{template_id}`: back to the estimate from Hevy's groups.

use std::collections::{BTreeMap, HashSet};

use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum_extra::extract::SignedCookieJar;
use chrono::{DateTime, Utc};
use muscle_engine::{
    Attribution, ExerciseKind, ExerciseMapping, MuscleId, MuscleSetup, Overrides, Source, Suggester,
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
/// More than a user has custom exercises, low enough to fit in one request.
const MAX_CORRECTIONS_AT_ONCE: usize = 500;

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
    /// Where `muscles` comes from: `correction`, `guess` (the first suggestion, until the
    /// user confirms it), `groups` (Hevy's groups) or `none` (not counted: Hevy files it
    /// under a group that says nothing about muscles, such as "other").
    source: &'static str,
    /// What one working set counts for now. Empty when not counted.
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
    let overrides = overrides_of(engine, account, corrections, setup);
    let suggester = Suggester::new(&engine.catalog, &account.templates);

    let mut exercises: Vec<_> = account
        .templates
        .iter()
        .filter(|t| t.is_custom && sets.contains_key(t.id.as_str()))
        .map(|template| {
            let attribution = engine
                .catalog
                .attribute(&template.id, Some(template), &overrides);
            let (source, muscles) = match attribution {
                Attribution::Muscles { profile, source } => (
                    source_code(source),
                    setup
                        .apply(
                            &engine.referential,
                            &template.id,
                            &profile,
                            &engine.catalog.details(&template.id, &overrides),
                        )
                        .into_iter()
                        .map(|(muscle, weight)| (muscle.to_string(), weight))
                        .collect(),
                ),
                Attribution::NotAttributed(_) => ("none", BTreeMap::new()),
            };
            CustomExercise {
                template_id: template.id.clone(),
                title: template.title.clone(),
                working_sets: sets[template.id.as_str()],
                correction: corrections.get(&template.id).cloned(),
                source,
                muscles,
                suggestions: suggester
                    .suggest(template, SUGGESTIONS_SHOWN)
                    .into_iter()
                    .map(|s| SuggestionLine {
                        template_id: s.template_id,
                        title: s.title,
                        confidence: s.confidence.as_str(),
                    })
                    .collect(),
            }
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
    put_all(
        State(state),
        jar,
        Json(BTreeMap::from([(template_id, correction)])),
    )
    .await
}

/// Saves several corrections at once, such as every suggestion the user accepted. Nothing
/// is saved unless all of them are valid.
pub async fn put_all(
    State(state): State<AppState>,
    jar: SignedCookieJar,
    Json(corrections): Json<BTreeMap<String, Correction>>,
) -> Result<StatusCode, ApiError> {
    let user_id = session_user(&jar)?;
    if corrections.is_empty() || corrections.len() > MAX_CORRECTIONS_AT_ONCE {
        return Err(ApiError::BadRequest(
            "between 1 and 500 corrections at once",
        ));
    }
    let account = synced_account(&state, &user_id).await?;
    let setup = state.store.setup(&user_id).await?;
    let known = setup.known(&state.engine.referential);
    for (template_id, correction) in &corrections {
        check(&state.engine, &account, template_id, correction)?;
        let mapping = mapping_of(&state.engine, correction)?;
        Overrides::default()
            .insert(template_id, mapping, &known)
            .map_err(|_| ApiError::BadRequest("unknown muscle or weight outside (0, 1]"))?;
    }
    for (template_id, correction) in corrections {
        state
            .store
            .save_correction(&user_id, &template_id, correction)
            .await?;
    }
    Ok(StatusCode::NO_CONTENT)
}

/// A custom exercise takes either kind of correction; a built-in one only takes muscles.
fn check(
    engine: &Engine,
    account: &Account,
    template_id: &str,
    correction: &Correction,
) -> Result<(), ApiError> {
    let template = account.templates.iter().find(|t| t.id == template_id);
    let built_in = engine.catalog.mapping(template_id).is_some();
    match (template.map(|t| t.is_custom), correction) {
        (Some(true), _) => Ok(()),
        (Some(false), Correction::Muscles(_)) => Ok(()),
        (None, Correction::Muscles(_)) if built_in => Ok(()),
        (Some(false), Correction::SameAs(_)) | (None, Correction::SameAs(_)) if built_in => Err(
            ApiError::BadRequest("a built-in exercise takes muscles, not another exercise"),
        ),
        _ => Err(ApiError::BadRequest("unknown exercise")),
    }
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

/// The engine overrides for the user's corrections, plus a guess for each custom exercise
/// they did and have not corrected, whose title matches a built-in exercise closely enough. A
/// correction that no longer resolves (a built-in exercise removed from the catalog, a
/// muscle the user removed) is skipped: the exercise's usual profile applies again.
pub fn overrides_of(
    engine: &Engine,
    account: &Account,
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
    // Only exercises that appear in a workout can change a count.
    let used: HashSet<&str> = account
        .workouts
        .values()
        .flat_map(|w| &w.exercises)
        .map(|e| e.exercise_template_id.as_str())
        .collect();
    let suggester = Suggester::new(&engine.catalog, &account.templates);
    let guesses: Vec<_> = account
        .templates
        .iter()
        .filter(|t| t.is_custom && used.contains(t.id.as_str()) && !overrides.is_corrected(&t.id))
        .filter_map(|t| Some((t.id.as_str(), suggester.guess(t)?.template_id)))
        .collect();
    for (template_id, built_in) in guesses {
        overrides.guess(template_id, &built_in);
    }
    overrides
}

fn source_code(source: Source) -> &'static str {
    match source {
        Source::Override => "correction",
        Source::Guess => "guess",
        Source::Fallback => "groups",
        // A custom exercise is never in the catalog.
        Source::Curated => "groups",
    }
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
