use std::collections::{BTreeMap, HashMap};
use std::fmt;

use chrono::Datelike;

use crate::hevy::{ExerciseTemplate, Workout, WorkoutExercise};
use crate::{
    Attribution, Catalog, LiftFamily, LiftVolume, MuscleId, MuscleSetup, NotAttributed, Overrides,
    Profile, Referential, Source,
};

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
    /// Olympic weightlifting, by family.
    pub weightlifting: BTreeMap<LiftFamily, LiftVolume>,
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
    setup: Option<(&'a MuscleSetup, &'a Referential)>,
    competition_lifts_in_muscles: bool,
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
            setup: None,
            competition_lifts_in_muscles: false,
        }
    }

    /// Counts in the user's own muscle list rather than the referential's.
    pub fn with_setup(mut self, setup: &'a MuscleSetup, referential: &'a Referential) -> Self {
        self.setup = Some((setup, referential));
        self
    }

    /// Also counts the weightlifting competition lifts in the muscle map.
    pub fn with_competition_lifts_in_muscles(mut self) -> Self {
        self.competition_lifts_in_muscles = true;
        self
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
            if let Some(family) = self.catalog.weightlifting(id, self.overrides) {
                add_lift(report.weightlifting.entry(family).or_default(), exercise);
                if family.is_competition_lift() && !self.competition_lifts_in_muscles {
                    *report
                        .not_attributed
                        .entry(NotAttributed::CompetitionLift)
                        .or_default() += sets;
                    continue;
                }
            }
            let template = self.templates.get(id).copied();
            match self.catalog.attribute(id, template, self.overrides) {
                Attribution::Muscles { profile, source } => {
                    let profile = match self.setup {
                        Some((setup, referential)) => setup.apply(
                            referential,
                            id,
                            &profile,
                            &self.catalog.details(id, self.overrides),
                        ),
                        None => profile,
                    };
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

fn add_lift(volume: &mut LiftVolume, exercise: &WorkoutExercise) {
    for set in exercise.sets.iter().filter(|set| set.is_working()) {
        let reps = set.reps.unwrap_or(0);
        volume.sets += 1;
        volume.reps += u64::from(reps);
        volume.tonnage_kg += f64::from(reps) * set.weight_kg.unwrap_or(0.0);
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

    /// A workout of working sets given as `(reps, kg)` per exercise.
    fn lifting(exercises: &[(&str, &[(u32, f64)])]) -> Workout {
        let exercises: Vec<_> = exercises
            .iter()
            .map(|(id, sets)| {
                let sets: Vec<_> = sets
                    .iter()
                    .map(|(reps, kg)| serde_json::json!({ "type": "normal", "reps": reps, "weight_kg": kg }))
                    .collect();
                serde_json::json!({ "exercise_template_id": id, "sets": sets })
            })
            .collect();
        let start = "2026-12-14T18:00:00+00:00";
        serde_json::from_value(
            serde_json::json!({ "id": start, "start_time": start, "exercises": exercises }),
        )
        .unwrap()
    }

    #[test]
    fn keeps_competition_lifts_out_of_the_muscle_map_and_tracks_them_as_weightlifting() {
        let catalog = catalog();
        let overrides = Overrides::default();
        let calculator = VolumeCalculator::new(&catalog, &[], &overrides);
        let session = lifting(&[
            ("LIFT_SNATCH", &[(2, 60.0), (2, 60.0), (2, 60.0)]),
            ("LIFT_PULL", &[(3, 100.0), (3, 100.0)]),
        ]);

        let report = calculator.report([&session]);

        let snatch = LiftVolume {
            sets: 3,
            reps: 6,
            tonnage_kg: 360.0,
        };
        let pull = LiftVolume {
            sets: 2,
            reps: 6,
            tonnage_kg: 600.0,
        };
        assert_eq!(report.weightlifting[&LiftFamily::Snatch], snatch);
        assert_eq!(report.weightlifting[&LiftFamily::Pull], pull);
        assert_eq!(report.not_attributed[&NotAttributed::CompetitionLift], 3);
        let flexors = Volume {
            sets: 2.0,
            estimated_sets: 0.0,
        };
        assert_eq!(
            report.by_muscle[&MuscleId::new("forearm_flexors")],
            flexors,
            "only the pull counts"
        );
    }

    #[test]
    fn can_count_competition_lifts_in_the_muscle_map_too() {
        let catalog = catalog();
        let overrides = Overrides::default();
        let calculator =
            VolumeCalculator::new(&catalog, &[], &overrides).with_competition_lifts_in_muscles();
        let session = lifting(&[("LIFT_SNATCH", &[(2, 60.0), (2, 60.0)])]);

        let report = calculator.report([&session]);

        assert_eq!(
            report.by_muscle[&MuscleId::new("forearm_flexors")].sets,
            1.0
        );
        assert!(
            !report
                .not_attributed
                .contains_key(&NotAttributed::CompetitionLift)
        );
        assert_eq!(report.weightlifting[&LiftFamily::Snatch].sets, 2);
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
