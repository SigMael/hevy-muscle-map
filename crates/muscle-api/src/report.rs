//! `GET /api/report`: the fine-grained muscle report of the connected user.

use std::collections::HashMap;

use axum::Json;
use axum::extract::{Query, State};
use axum_extra::extract::SignedCookieJar;
use chrono::{DateTime, Utc};
use muscle_engine::{
    NotAttributed, Overrides, VolumeCalculator, VolumeReport, hevy_primary_groups,
};
use serde::{Deserialize, Serialize};

use crate::auth::session_user;
use crate::corrections::overrides_of;
use crate::error::ApiError;
use crate::store::Account;
use crate::sync::synced_account;
use crate::{AppState, Engine, period};

const DEFAULT_WEEKS: u32 = 12;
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

/// A muscle of the referential, as the front names and groups it.
#[derive(Serialize)]
pub struct MuscleInfo {
    id: String,
    name: String,
    name_fr: String,
    /// The name again, shorter, for lists.
    short: String,
    short_fr: String,
    region: String,
    hevy_group: String,
}

#[derive(Serialize)]
pub struct MuscleLine {
    #[serde(flatten)]
    muscle: MuscleInfo,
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
    let weeks = period::weeks(params.weeks, DEFAULT_WEEKS)?;
    let account = synced_account(&state, &user_id).await?;
    let corrections = state.store.corrections(&user_id).await?;
    let overrides = overrides_of(&state.engine, &corrections);
    Ok(Json(build(
        &state.engine,
        &account,
        &overrides,
        weeks,
        Utc::now(),
    )))
}

/// The report of the `weeks` weeks before `now`.
pub fn build(
    engine: &Engine,
    account: &Account,
    overrides: &Overrides,
    weeks: u32,
    now: DateTime<Utc>,
) -> Report {
    let period = period::workouts(account, weeks, now);
    let calculator = VolumeCalculator::new(&engine.catalog, &account.templates, overrides);
    let volume = calculator.report(period.iter().copied());
    let per_week = |sets: f64| round(sets / f64::from(weeks));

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
    let titles: HashMap<&str, &str> = account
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

    Report {
        weeks,
        workouts: volume.workouts,
        working_sets: volume.working_sets,
        muscles: muscle_lines(engine, &volume, weeks),
        weightlifting,
        not_attributed,
        estimated_exercises,
        hevy_groups,
    }
}

/// Every muscle of the referential, in its order.
pub fn muscle_infos(engine: &Engine) -> Vec<MuscleInfo> {
    engine
        .referential
        .muscles()
        .iter()
        .map(|muscle| MuscleInfo {
            id: muscle.id.to_string(),
            name: muscle.name.clone(),
            name_fr: muscle.name_fr.clone(),
            short: muscle.short.clone().unwrap_or_else(|| muscle.name.clone()),
            short_fr: muscle
                .short_fr
                .clone()
                .unwrap_or_else(|| muscle.name_fr.clone()),
            region: muscle.region.clone(),
            hevy_group: muscle.hevy_group.clone(),
        })
        .collect()
}

/// Every muscle with its sets per week over the period.
pub fn muscle_lines(engine: &Engine, volume: &VolumeReport, weeks: u32) -> Vec<MuscleLine> {
    muscle_infos(engine)
        .into_iter()
        .zip(engine.referential.muscles())
        .map(|(info, muscle)| {
            let v = volume
                .by_muscle
                .get(&muscle.id)
                .copied()
                .unwrap_or_default();
            MuscleLine {
                muscle: info,
                sets_per_week: round(v.sets / f64::from(weeks)),
                estimated_share: if v.sets > 0.0 {
                    round(v.estimated_sets / v.sets)
                } else {
                    0.0
                },
            }
        })
        .collect()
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
pub fn round(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}
