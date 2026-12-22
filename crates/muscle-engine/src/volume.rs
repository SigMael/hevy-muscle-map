use std::collections::{BTreeMap, HashMap};
use std::fmt;

use chrono::Datelike;

use crate::hevy::{ExerciseTemplate, Workout};
use crate::{Attribution, Catalog, MuscleId, NotAttributed, Overrides, Profile, Source};

/// Fractional working sets for one muscle.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Volume {
    pub sets: f64,
    /// Part of `sets` that comes from an estimate (a guess or Hevy's groups), not from a
    /// checked mapping.
    pub estimated_sets: f64,
}

/// Where the working sets of a period went.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct VolumeReport {
    pub workouts: usize,
    pub working_sets: usize,
    pub by_muscle: BTreeMap<MuscleId, Volume>,
    /// Working sets not attributed to any muscle, by reason.
    pub not_attributed: BTreeMap<NotAttributed, usize>,
    /// Working sets attributed by an estimate (a guess or the fallback), by exercise
    /// template id: the exercises most worth mapping.
    pub estimated_exercises: BTreeMap<String, usize>,
}

/// An ISO 8601 week, such as `2026-W51`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Week {
    pub year: i32,
    pub week: u32,
}

impl fmt::Display for Week {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}-W{:02}", self.year, self.week)
    }
}

impl Week {
    /// The week of the workout's start, in the time zone the workout was recorded in.
    pub fn of(workout: &Workout) -> Self {
        let iso = workout.start_time.iso_week();
        Self {
            year: iso.year(),
            week: iso.week(),
        }
    }
}

pub struct VolumeCalculator<'a> {
    catalog: &'a Catalog,
    templates: HashMap<&'a str, &'a ExerciseTemplate>,
    overrides: &'a Overrides,
}

impl<'a> VolumeCalculator<'a> {
    pub fn new(
        catalog: &'a Catalog,
        templates: &'a [ExerciseTemplate],
        overrides: &'a Overrides,
    ) -> Self {
        let templates = templates
            .iter()
            .map(|template| (template.id.as_str(), template))
            .collect();
        Self {
            catalog,
            templates,
            overrides,
        }
    }

    pub fn report<'w>(&self, workouts: impl IntoIterator<Item = &'w Workout>) -> VolumeReport {
        let mut report = VolumeReport::default();
        for workout in workouts {
            self.add_workout(&mut report, workout);
        }
        report
    }

    pub fn weekly<'w>(
        &self,
        workouts: impl IntoIterator<Item = &'w Workout>,
    ) -> BTreeMap<Week, VolumeReport> {
        let mut weeks: BTreeMap<Week, VolumeReport> = BTreeMap::new();
        for workout in workouts {
            self.add_workout(weeks.entry(Week::of(workout)).or_default(), workout);
        }
        weeks
    }

    fn add_workout(&self, report: &mut VolumeReport, workout: &Workout) {
        report.workouts += 1;
        for exercise in &workout.exercises {
            let sets = exercise.working_sets();
            if sets == 0 {
                continue;
            }
            report.working_sets += sets;
            let id = exercise.exercise_template_id.as_str();
            let template = self.templates.get(id).copied();
            match self.catalog.attribute(id, template, self.overrides) {
                Attribution::Muscles { profile, source } => {
                    add_muscles(report, id, &profile, source, sets);
                }
                Attribution::NotAttributed(reason) => {
                    *report.not_attributed.entry(reason).or_default() += sets;
                }
            }
        }
    }
}

fn add_muscles(
    report: &mut VolumeReport,
    id: &str,
    profile: &Profile,
    source: Source,
    sets: usize,
) {
    let estimated = source.is_estimate();
    if estimated {
        *report.estimated_exercises.entry(id.to_owned()).or_default() += sets;
    }
    for (muscle, weight) in profile {
        let volume = report.by_muscle.entry(muscle.clone()).or_default();
        let added = weight * sets as f64;
        volume.sets += added;
        if estimated {
            volume.estimated_sets += added;
        }
    }
}

/// Weight of a set for each secondary group of its exercise, in Hevy.
const HEVY_SECONDARY_WEIGHT: f64 = 0.5;

/// Hevy's own "sets per muscle group": every set, warm-ups included, counts 1 for the
/// exercise's primary group and 0.5 for each secondary one. See
/// <https://help.hevyapp.com/hc/en-us/articles/44128140257431-How-Does-Sets-per-Muscle-Group-Work>.
pub fn hevy_group_sets<'w>(
    workouts: impl IntoIterator<Item = &'w Workout>,
    templates: &[ExerciseTemplate],
) -> BTreeMap<String, f64> {
    let templates: HashMap<&str, &ExerciseTemplate> =
        templates.iter().map(|t| (t.id.as_str(), t)).collect();
    let mut groups = BTreeMap::new();
    for exercise in workouts.into_iter().flat_map(|w| &w.exercises) {
        let Some(template) = templates.get(exercise.exercise_template_id.as_str()) else {
            continue;
        };
        let sets = exercise.sets.len() as f64;
        *groups
            .entry(template.primary_muscle_group.clone())
            .or_default() += sets;
        for group in &template.secondary_muscle_groups {
            *groups.entry(group.clone()).or_default() += sets * HEVY_SECONDARY_WEIGHT;
        }
    }
    groups
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ExerciseKind;
    use crate::catalog::tests::{catalog, template};

    fn workout(start: &str, exercises: &[(&str, &[&str])]) -> Workout {
        let exercises: Vec<_> = exercises
            .iter()
            .map(|(id, sets)| {
                let sets: Vec<_> = sets
                    .iter()
                    .map(|kind| serde_json::json!({ "type": kind }))
                    .collect();
                serde_json::json!({ "exercise_template_id": id, "sets": sets })
            })
            .collect();
        serde_json::from_value(
            serde_json::json!({ "id": start, "start_time": start, "exercises": exercises }),
        )
        .unwrap()
    }

    #[test]
    fn counts_fractional_working_sets_and_skips_warm_ups() {
        let catalog = catalog();
        let overrides = Overrides::default();
        let calculator = VolumeCalculator::new(&catalog, &[], &overrides);
        let session = workout(
            "2026-12-14T18:00:00+00:00",
            &[("HAMMER", &["warmup", "normal", "normal", "failure"])],
        );

        let report = calculator.report([&session]);

        assert_eq!(report.working_sets, 3);
        assert_eq!(
            report.by_muscle[&MuscleId::new("brachialis")],
            Volume {
                sets: 3.0,
                estimated_sets: 0.0
            }
        );
        assert_eq!(
            report.by_muscle[&MuscleId::new("biceps_brachii")],
            Volume {
                sets: 1.5,
                estimated_sets: 0.0
            }
        );
    }

    #[test]
    fn tracks_estimated_and_unattributed_sets_separately() {
        let catalog = catalog();
        let overrides = Overrides::default();
        let templates = [
            template("CUSTOM_CURL", "biceps", &[]),
            template("SNATCH", "full_body", &[]),
        ];
        let calculator = VolumeCalculator::new(&catalog, &templates, &overrides);
        let session = workout(
            "2026-12-14T18:00:00+00:00",
            &[
                ("CUSTOM_CURL", &["normal", "normal"]),
                ("SNATCH", &["normal"]),
                ("RUN", &["normal"]),
                ("GONE", &["normal"]),
            ],
        );

        let report = calculator.report([&session]);

        assert_eq!(
            report.by_muscle[&MuscleId::new("biceps_brachii")],
            Volume {
                sets: 2.0,
                estimated_sets: 2.0
            }
        );
        assert_eq!(report.estimated_exercises["CUSTOM_CURL"], 2);
        assert_eq!(report.not_attributed[&NotAttributed::NoMuscleGroup], 1);
        assert_eq!(
            report.not_attributed[&NotAttributed::Kind(ExerciseKind::Cardio)],
            1
        );
        assert_eq!(report.not_attributed[&NotAttributed::UnknownTemplate], 1);
    }

    #[test]
    fn keeps_snatches_cleans_and_jerks_out_of_the_muscles_but_not_pulls() {
        let catalog = catalog();
        let overrides = Overrides::default();
        let calculator = VolumeCalculator::new(&catalog, &[], &overrides);
        let session = workout(
            "2026-12-14T18:00:00+00:00",
            &[
                ("LIFT_SNATCH", &["normal", "normal", "normal"]),
                ("LIFT_PULL", &["normal", "normal"]),
            ],
        );

        let report = calculator.report([&session]);

        assert_eq!(report.working_sets, 5);
        assert_eq!(report.not_attributed[&NotAttributed::Weightlifting], 3);
        assert_eq!(
            report.by_muscle[&MuscleId::new("forearm_flexors")].sets,
            2.0
        );
    }

    #[test]
    fn counts_as_hevy_does_half_for_secondary_groups_and_warm_ups_included() {
        let templates = [
            template("PRESS", "chest", &["triceps", "shoulders"]),
            template("PUSHDOWN", "triceps", &[]),
        ];
        let session = workout(
            "2026-12-14T18:00:00+00:00",
            &[
                ("PRESS", &["warmup", "normal", "normal", "failure"]),
                ("PUSHDOWN", &["normal", "normal"]),
                ("GONE", &["normal"]),
            ],
        );

        let groups = hevy_group_sets([&session], &templates);

        assert_eq!(
            groups,
            BTreeMap::from([
                ("chest".to_owned(), 4.0),
                ("shoulders".to_owned(), 2.0),
                ("triceps".to_owned(), 4.0),
            ])
        );
    }

    #[test]
    fn groups_workouts_by_iso_week_in_their_own_time_zone() {
        let catalog = catalog();
        let overrides = Overrides::default();
        let calculator = VolumeCalculator::new(&catalog, &[], &overrides);
        // Sunday 23:30 in Paris is Sunday 22:30 UTC: still week 51, not week 52.
        let sunday_night = workout("2026-12-20T23:30:00+01:00", &[("HAMMER", &["normal"])]);
        let monday = workout(
            "2026-12-21T09:00:00+01:00",
            &[("HAMMER", &["normal", "normal"])],
        );

        let weeks = calculator.weekly([&sunday_night, &monday]);

        let summary: Vec<_> = weeks
            .iter()
            .map(|(week, report)| (week.to_string(), report.working_sets))
            .collect();
        assert_eq!(
            summary,
            [("2026-W51".to_owned(), 1), ("2026-W52".to_owned(), 2)]
        );
    }
}
