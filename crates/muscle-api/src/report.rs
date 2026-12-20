//! `GET /api/report`: the fine-grained muscle report of the connected user.

use axum::Json;
use axum::extract::{Query, State};
use axum_extra::extract::SignedCookieJar;
use chrono::{Duration, Utc};
use muscle_engine::{NotAttributed, VolumeCalculator, hevy_primary_groups};
use serde::{Deserialize, Serialize};

use crate::AppState;
use crate::auth::session_user;
use crate::corrections::overrides_of;
use crate::error::ApiError;
use crate::sync::synced_account;

const DEFAULT_WEEKS: u32 = 12;
const MAX_WEEKS: u32 = 520;
const ESTIMATED_EXERCISES_SHOWN: usize = 20;

#[derive(Deserialize)]
pub struct ReportParams {
    weeks: Option<u32>,
}

#[derive(Serialize)]
pub struct Report {
    weeks: u32,
    workouts: usize,
    working_sets: usize,
    muscles: Vec<MuscleLine>,
    weightlifting: Vec<LiftLine>,
    not_attributed: Vec<ReasonLine>,
    /// Custom exercises counted from Hevy's groups, most used first: worth mapping.
    estimated_exercises: Vec<ExerciseLine>,
    /// Hevy's own split, for comparison.
    hevy_groups: Vec<GroupLine>,
}

#[derive(Serialize)]
struct MuscleLine {
    id: String,
    name: String,
    name_fr: String,
    region: String,
    hevy_group: String,
    sets_per_week: f64,
    /// Share of the sets estimated from Hevy's groups, between 0 and 1.
    estimated_share: f64,
}

#[derive(Serialize)]
struct LiftLine {
    family: &'static str,
    sets: usize,
    reps: u64,
    tonnage_kg: f64,
}

#[derive(Serialize)]
struct ReasonLine {
    reason: &'static str,
    sets: usize,
}

#[derive(Serialize)]
struct ExerciseLine {
    template_id: String,
    title: String,
    sets: usize,
}

#[derive(Serialize)]
struct GroupLine {
    group: String,
    sets_per_week: f64,
}

pub async fn report(
    State(state): State<AppState>,
    jar: SignedCookieJar,
    Query(params): Query<ReportParams>,
) -> Result<Json<Report>, ApiError> {
    let user_id = session_user(&jar)?;
    let weeks = params.weeks.unwrap_or(DEFAULT_WEEKS);
    if !(1..=MAX_WEEKS).contains(&weeks) {
        return Err(ApiError::BadRequest("weeks must be between 1 and 520"));
    }
    let account = synced_account(&state, &user_id).await?;
    let since = Utc::now() - Duration::weeks(i64::from(weeks));
    let period: Vec<_> = account
        .workouts
        .values()
        .filter(|w| w.start_time >= since)
        .collect();

    let engine = &state.engine;
    let corrections = state.store.corrections(&user_id).await?;
    let overrides = overrides_of(engine, &corrections);
    let calculator = VolumeCalculator::new(&engine.catalog, &account.templates, &overrides);
    let volume = calculator.report(period.iter().copied());
    let per_week = |sets: f64| round(sets / f64::from(weeks));

    let muscles = engine
        .referential
        .muscles()
        .iter()
        .map(|muscle| {
            let v = volume
                .by_muscle
                .get(&muscle.id)
                .copied()
                .unwrap_or_default();
            MuscleLine {
                id: muscle.id.to_string(),
                name: muscle.name.clone(),
                name_fr: muscle.name_fr.clone(),
                region: muscle.region.clone(),
                hevy_group: muscle.hevy_group.clone(),
                sets_per_week: per_week(v.sets),
                estimated_share: if v.sets > 0.0 {
                    round(v.estimated_sets / v.sets)
                } else {
                    0.0
                },
            }
        })
        .collect();
    let weightlifting = volume
        .weightlifting
        .iter()
        .map(|(family, v)| LiftLine {
            family: family.as_str(),
            sets: v.sets,
            reps: v.reps,
            tonnage_kg: round(v.tonnage_kg),
        })
        .collect();
    let not_attributed = volume
        .not_attributed
        .iter()
        .map(|(reason, &sets)| ReasonLine {
            reason: reason_code(reason),
            sets,
        })
        .collect();
    let titles: std::collections::HashMap<&str, &str> = account
        .templates
        .iter()
        .map(|t| (t.id.as_str(), t.title.as_str()))
        .collect();
    let mut estimated_exercises: Vec<_> = volume
        .estimated_exercises
        .iter()
        .map(|(id, &sets)| ExerciseLine {
            template_id: id.clone(),
            title: titles.get(id.as_str()).copied().unwrap_or(id).to_owned(),
            sets,
        })
        .collect();
    estimated_exercises.sort_by(|a, b| b.sets.cmp(&a.sets).then(a.title.cmp(&b.title)));
    estimated_exercises.truncate(ESTIMATED_EXERCISES_SHOWN);
    let hevy_groups = hevy_primary_groups(period.iter().copied(), &account.templates)
        .into_iter()
        .map(|(group, sets)| GroupLine {
            group,
            sets_per_week: per_week(sets as f64),
        })
        .collect();

    Ok(Json(Report {
        weeks,
        workouts: volume.workouts,
        working_sets: volume.working_sets,
        muscles,
        weightlifting,
        not_attributed,
        estimated_exercises,
        hevy_groups,
    }))
}

fn reason_code(reason: &NotAttributed) -> &'static str {
    match reason {
        NotAttributed::Kind(kind) => kind.as_str(),
        NotAttributed::NoMuscleGroup => "no_muscle_group",
        NotAttributed::UnknownTemplate => "unknown_exercise",
        NotAttributed::CompetitionLift => "weightlifting",
    }
}

/// Two decimals are plenty for sets per week.
fn round(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}
