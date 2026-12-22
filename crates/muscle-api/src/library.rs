//! `GET /api/exercises?weeks=12`: every exercise that trains a muscle, with the weight of
//! each muscle in one working set and how many working sets the user did over the period.
//! The front ranks them per muscle. The snatch, the clean and the jerk are listed without
//! muscles, so that a custom variant of them can be matched.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use axum::Json;
use axum::extract::{Query, State};
use axum_extra::extract::SignedCookieJar;
use chrono::{DateTime, Utc};
use muscle_engine::hevy::ExerciseTemplate;
use muscle_engine::{Attribution, NotAttributed, Overrides, Source, VolumeCalculator};
use serde::{Deserialize, Serialize};

use crate::auth::session_user;
use crate::corrections::overrides_of;
use crate::error::ApiError;
use crate::goals::WithGoals;
use crate::report::{MuscleLine, muscle_lines};
use crate::store::Account;
use crate::sync::synced_account;
use crate::{AppState, Engine, period};

const DEFAULT_WEEKS: u32 = 12;

#[derive(Deserialize)]
pub struct LibraryParams {
    weeks: Option<u32>,
}

#[derive(Serialize)]
pub struct Library {
    weeks: u32,
    /// The weeks the averages are taken over, as in the report.
    averaged_weeks: u32,
    /// Every muscle with its sets per week, as in the report.
    muscles: Vec<MuscleLine>,
    /// Sorted by title.
    exercises: Vec<LibraryExercise>,
}

#[derive(Serialize)]
struct LibraryExercise {
    template_id: String,
    title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    equipment: Option<String>,
    custom: bool,
    /// A staple most lifters know, preferred when suggesting what to add.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    common: bool,
    /// `curated` (our mapping of a built-in exercise), `correction` (the user's own) or
    /// `estimate` (from Hevy's groups).
    source: &'static str,
    /// Empty when its sets count for no muscle.
    muscles: BTreeMap<String, f64>,
    working_sets: usize,
}

pub async fn library(
    State(state): State<AppState>,
    jar: SignedCookieJar,
    Query(params): Query<LibraryParams>,
) -> Result<Json<WithGoals<Library>>, ApiError> {
    let user_id = session_user(&jar)?;
    let weeks = period::weeks(params.weeks, DEFAULT_WEEKS)?;
    let account = synced_account(&state, &user_id).await?;
    let corrections = state.store.corrections(&user_id).await?;
    let overrides = overrides_of(&state.engine, &account, &corrections);
    let library = build(&state.engine, &account, &overrides, weeks, Utc::now());
    WithGoals::read(&state, &user_id, library).await
}

/// The library over the `weeks` weeks before `now`: our built-in catalog, the user's
/// custom exercises and any built-in exercise Hevy added since our mapping.
pub fn build(
    engine: &Engine,
    account: &Account,
    overrides: &Overrides,
    weeks: u32,
    now: DateTime<Utc>,
) -> Library {
    let workouts = period::workouts(account, weeks, now);
    let sets = period::working_sets(&workouts);
    let volume = VolumeCalculator::new(&engine.catalog, &account.templates, overrides)
        .report(workouts.iter().copied());
    let templates: HashMap<&str, _> = account
        .templates
        .iter()
        .map(|t| (t.id.as_str(), t))
        .collect();
    let catalog_titles: HashMap<&str, &str> = engine
        .catalog
        .exercises()
        .map(|(id, title, _)| (id, title))
        .collect();
    let ids: BTreeSet<&str> = catalog_titles
        .keys()
        .copied()
        .chain(templates.keys().copied())
        .collect();

    let mut exercises: Vec<_> = ids
        .into_iter()
        .filter_map(|id| {
            let template = templates.get(id).copied();
            let (muscles, source) = weights_of(engine, id, template, overrides)?;
            Some(LibraryExercise {
                template_id: id.to_owned(),
                title: template
                    .map(|t| t.title.as_str())
                    .or_else(|| catalog_titles.get(id).copied())
                    .unwrap_or(id)
                    .to_owned(),
                equipment: template
                    .and_then(|t| t.equipment.clone())
                    .filter(|e| e != "none"),
                custom: template.is_some_and(|t| t.is_custom),
                common: engine.catalog.is_common(id),
                source,
                muscles,
                working_sets: sets.get(id).copied().unwrap_or_default(),
            })
        })
        .collect();
    exercises.sort_by(|a, b| {
        a.title
            .cmp(&b.title)
            .then(a.template_id.cmp(&b.template_id))
    });

    let averaged_weeks = period::span(account, weeks, now).weeks;

    Library {
        weeks,
        averaged_weeks,
        muscles: muscle_lines(engine, &volume, averaged_weeks),
        exercises,
    }
}

/// What one working set of an exercise counts for, and where that comes from. None when it
/// trains no muscle we know of; a snatch, a clean or a jerk has no muscles.
pub fn weights_of(
    engine: &Engine,
    template_id: &str,
    template: Option<&ExerciseTemplate>,
    overrides: &Overrides,
) -> Option<(BTreeMap<String, f64>, &'static str)> {
    match engine.catalog.attribute(template_id, template, overrides) {
        Attribution::Muscles { profile, source } => {
            let weights = profile
                .into_iter()
                .map(|(muscle, weight)| (muscle.to_string(), weight))
                .collect();
            Some((weights, source_code(source)))
        }
        Attribution::NotAttributed(NotAttributed::Weightlifting)
            if engine.catalog.mapping(template_id).is_some() =>
        {
            Some((BTreeMap::new(), source_code(Source::Curated)))
        }
        Attribution::NotAttributed(_) => None,
    }
}

fn source_code(source: Source) -> &'static str {
    match source {
        Source::Override => "correction",
        Source::Curated => "curated",
        Source::Guess => "guess",
        Source::Fallback => "estimate",
    }
}
