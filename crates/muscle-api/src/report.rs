//! `GET /api/report`: the fine-grained muscle report of the connected user.

use std::collections::HashMap;

use axum::Json;
use axum::extract::{Query, State};
use axum_extra::extract::SignedCookieJar;
use chrono::{DateTime, NaiveDate, Utc};
use muscle_engine::{
    ListedMuscle, Muscle, MuscleId, MuscleSetup, NotAttributed, Origin, Overrides,
    VolumeCalculator, VolumeReport, hevy_group_sets,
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
    /// The weeks the averages are taken over: fewer than `weeks` for a recent account.
    averaged_weeks: u32,
    /// Those without any workout.
    empty_weeks: u32,
    workouts: usize,
    working_sets: usize,
    /// The weeks averaged, oldest first; each muscle's `by_week` follows the same order.
    by_week: Vec<WeekLine>,
    muscles: Vec<MuscleLine>,
    weightlifting: Vec<LiftLine>,
    not_attributed: Vec<ReasonLine>,
    /// Custom exercises counted from Hevy's groups, most used first: worth mapping.
    estimated_exercises: Vec<ExerciseLine>,
    /// Hevy's own count, for comparison.
    hevy_groups: Vec<GroupLine>,
}

/// A muscle of the user's list, as the front names and groups it.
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
    /// `referential`, or the user's own: `added`, `part` (of a split muscle) or `merged`.
    origin: &'static str,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    renamed: bool,
    /// The muscle of the default list a part belongs to.
    #[serde(skip_serializing_if = "Option::is_none")]
    part_of: Option<String>,
    /// Why a lifter would follow it (optional muscles and parts).
    #[serde(skip_serializing_if = "Option::is_none")]
    why: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    why_fr: Option<String>,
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
    let setup = state.store.setup(&user_id).await?;
    let overrides = overrides_of(&state.engine, &account, &corrections, &setup);
    Ok(Json(build(
        &state.engine,
        &account,
        &overrides,
        &setup,
        weeks,
        Utc::now(),
    )))
}

/// The report of the `weeks` weeks before `now`, in the user's muscles.
pub fn build(
    engine: &Engine,
    account: &Account,
    overrides: &Overrides,
    setup: &MuscleSetup,
    weeks: u32,
    now: DateTime<Utc>,
) -> Report {
    let period = period::workouts(account, weeks, now);
    let calculator = VolumeCalculator::new(&engine.catalog, &account.templates, overrides)
        .with_setup(setup, &engine.referential);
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
    let mut muscles = muscle_lines(engine, setup, &volume, span.weeks);
    for line in &mut muscles {
        let id = MuscleId::new(line.muscle.id.as_str());
        line.by_week = volume_by_week
            .iter()
            .map(|week| round(week.by_muscle.get(&id).map_or(0.0, |v| v.sets)))
            .collect();
    }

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
        weightlifting,
        not_attributed,
        estimated_exercises,
        hevy_groups,
    }
}

/// The referential's muscles as they come, for the page where the user builds their list.
pub fn base_infos(engine: &Engine) -> Vec<MuscleInfo> {
    engine
        .referential
        .muscles()
        .iter()
        .map(|muscle| info_of(muscle.clone(), Origin::Referential, false))
        .collect()
}

/// The muscles a user can add or detail theirs into, with why they would.
pub fn catalog_infos(engine: &Engine) -> Vec<MuscleInfo> {
    engine
        .referential
        .all()
        .iter()
        .filter(|muscle| !muscle.is_default())
        .map(|muscle| {
            let origin = if muscle.optional {
                Origin::Added
            } else {
                Origin::Part
            };
            info_of(muscle.clone(), origin, false)
        })
        .collect()
}

/// The user's muscles, in display order.
pub fn muscle_infos(engine: &Engine, setup: &MuscleSetup) -> Vec<MuscleInfo> {
    setup
        .listed(&engine.referential)
        .into_iter()
        .map(
            |ListedMuscle {
                 muscle,
                 origin,
                 renamed,
             }| info_of(muscle, origin, renamed),
        )
        .collect()
}

fn info_of(muscle: Muscle, origin: Origin, renamed: bool) -> MuscleInfo {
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
        part_of: muscle.part_of.map(|id| id.to_string()),
        why: muscle.why,
        why_fr: muscle.why_fr,
        origin: match origin {
            Origin::Referential => "referential",
            Origin::Added => "added",
            Origin::Part => "part",
            Origin::Merged => "merged",
        },
        renamed,
    }
}

/// Every muscle of the user's list with its sets per week over the period.
pub fn muscle_lines(
    engine: &Engine,
    setup: &MuscleSetup,
    volume: &VolumeReport,
    weeks: u32,
) -> Vec<MuscleLine> {
    muscle_infos(engine, setup)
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
        NotAttributed::CompetitionLift => "weightlifting",
    }
}

/// Two decimals are plenty for sets per week.
pub fn round(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}
