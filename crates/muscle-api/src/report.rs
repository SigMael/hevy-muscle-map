//! `GET /api/report`: the fine-grained muscle report of the connected user.

use std::collections::HashMap;

use axum::Json;
use axum::extract::{Query, State};
use axum_extra::extract::SignedCookieJar;
use chrono::{DateTime, NaiveDate, Utc};
use muscle_engine::{
    Muscle, MuscleId, NotAttributed, Overrides, VolumeCalculator, VolumeReport, hevy_group_sets,
};
use serde::{Deserialize, Serialize};

use crate::auth::session_user;
use crate::corrections::overrides_of;
use crate::error::ApiError;
use crate::goals::WithGoals;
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
    /// The weeks the averages are taken over: fewer than `weeks` for a recent account.
    averaged_weeks: u32,
    /// Those without any workout.
    empty_weeks: u32,
    workouts: usize,
    working_sets: usize,
    /// The weeks averaged, oldest first; each muscle's `by_week` follows the same order.
    by_week: Vec<WeekLine>,
    muscles: Vec<MuscleLine>,
    not_attributed: Vec<ReasonLine>,
    /// Custom exercises counted from Hevy's groups, most used first: worth mapping.
    estimated_exercises: Vec<ExerciseLine>,
    /// Hevy's own count, for comparison.
    hevy_groups: Vec<GroupLine>,
}

/// A muscle, as the front names and groups it.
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
    /// Sets in each week of the period, oldest first. In the report only.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    by_week: Vec<f64>,
}

/// Seven days of the period.
#[derive(Serialize)]
struct WeekLine {
    start: NaiveDate,
    workouts: usize,
    working_sets: usize,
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
) -> Result<Json<WithGoals<Report>>, ApiError> {
    let user_id = session_user(&jar)?;
    let weeks = period::weeks(params.weeks, DEFAULT_WEEKS)?;
    let account = synced_account(&state, &user_id).await?;
    let corrections = state.store.corrections(&user_id).await?;
    let overrides = overrides_of(&state.engine, &account, &corrections);
    let report = build(&state.engine, &account, &overrides, weeks, Utc::now());
    WithGoals::read(&state, &user_id, report).await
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
    let span = period::span(account, weeks, now);
    let volume_by_week: Vec<_> = period::by_week(&period, span, now)
        .into_iter()
        .map(|week| calculator.report(week))
        .collect();
    let by_week = period::week_starts(span, now)
        .into_iter()
        .zip(&volume_by_week)
        .map(|(start, week)| WeekLine {
            start,
            workouts: week.workouts,
            working_sets: week.working_sets,
        })
        .collect();
    let mut muscles = muscle_lines(engine, &volume, span.weeks);
    for line in &mut muscles {
        let id = MuscleId::new(line.muscle.id.as_str());
        line.by_week = volume_by_week
            .iter()
            .map(|week| round(week.by_muscle.get(&id).map_or(0.0, |v| v.sets)))
            .collect();
    }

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
    let hevy_groups = hevy_group_sets(period.iter().copied(), &account.templates)
        .into_iter()
        .map(|(group, sets)| GroupLine {
            group,
            sets_per_week: round(sets / f64::from(span.weeks)),
        })
        .collect();

    Report {
        weeks,
        averaged_weeks: span.weeks,
        empty_weeks: span.empty_weeks,
        workouts: volume.workouts,
        working_sets: volume.working_sets,
        by_week,
        muscles,
        not_attributed,
        estimated_exercises,
        hevy_groups,
    }
}

/// The muscles, in display order.
pub fn muscle_infos(engine: &Engine) -> Vec<MuscleInfo> {
    engine
        .referential
        .muscles()
        .iter()
        .cloned()
        .map(info_of)
        .collect()
}

fn info_of(muscle: Muscle) -> MuscleInfo {
    MuscleInfo {
        id: muscle.id.to_string(),
        short: muscle.short.clone().unwrap_or_else(|| muscle.name.clone()),
        short_fr: muscle
            .short_fr
            .clone()
            .unwrap_or_else(|| muscle.name_fr.clone()),
        name: muscle.name,
        name_fr: muscle.name_fr,
        region: muscle.region,
        hevy_group: muscle.hevy_group,
    }
}

/// Every muscle with its sets per week over the period.
pub fn muscle_lines(engine: &Engine, volume: &VolumeReport, weeks: u32) -> Vec<MuscleLine> {
    muscle_infos(engine)
        .into_iter()
        .map(|info| {
            let v = volume
                .by_muscle
                .get(&MuscleId::new(info.id.as_str()))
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
                by_week: vec![],
            }
        })
        .collect()
}

fn reason_code(reason: &NotAttributed) -> &'static str {
    match reason {
        NotAttributed::Kind(kind) => kind.as_str(),
        NotAttributed::NoMuscleGroup => "no_muscle_group",
        NotAttributed::UnknownTemplate => "unknown_exercise",
        NotAttributed::Weightlifting => "weightlifting",
    }
}

/// Two decimals are plenty for sets per week.
pub fn round(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}
