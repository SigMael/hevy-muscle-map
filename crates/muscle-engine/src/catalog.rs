use std::collections::{BTreeMap, HashMap, HashSet};

use serde::Deserialize;

use crate::hevy::ExerciseTemplate;
use crate::{DataError, LiftFamily, MuscleId, Referential};

/// Weight of each muscle in one working set of an exercise, between 0 (excluded) and 1.
pub type Profile = BTreeMap<MuscleId, f64>;

/// Weight given to each Hevy secondary group when falling back on Hevy's classification.
const SECONDARY_GROUP_WEIGHT: f64 = 0.5;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ExerciseKind {
    /// Resistance work, attributed to muscles.
    Strength,
    Cardio,
    Conditioning,
    Mobility,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ExerciseMapping {
    pub kind: ExerciseKind,
    /// Weights on the muscles of the default list.
    pub muscles: Profile,
    /// Weights on optional muscles, and on parts where they differ from their whole muscle
    /// (0 for a part the exercise does not work). Used only for users who have them.
    pub details: Profile,
    /// Set when the exercise belongs to olympic weightlifting.
    pub weightlifting: Option<LiftFamily>,
}

/// Where an exercise's muscle profile comes from, from most to least trusted.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Source {
    /// The user's own correction.
    Override,
    /// Our curated mapping of a Hevy built-in exercise.
    Curated,
    /// A custom exercise counted as the built-in exercise it most likely is, until the
    /// user confirms it: an estimate.
    Guess,
    /// Derived from Hevy's primary and secondary groups: an estimate.
    Fallback,
}

impl Source {
    /// Whether the profile is our estimate rather than a mapping someone checked.
    pub fn is_estimate(self) -> bool {
        matches!(self, Self::Guess | Self::Fallback)
    }
}

/// Why a set is not attributed to any muscle.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum NotAttributed {
    /// Cardio, conditioning or mobility work.
    Kind(ExerciseKind),
    /// Hevy files the exercise under `full_body`, `cardio` or `other`, which say nothing about muscles.
    NoMuscleGroup,
    /// The workout references an exercise template we do not know.
    UnknownTemplate,
    /// A weightlifting competition lift, kept out of the muscle map: see the weightlifting view.
    CompetitionLift,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Attribution {
    Muscles { profile: Profile, source: Source },
    NotAttributed(NotAttributed),
}

/// Curated mappings of Hevy built-in exercises, plus the per-group fallback profiles.
#[derive(Debug, Clone)]
pub struct Catalog {
    exercises: HashMap<String, ExerciseMapping>,
    titles: HashMap<String, String>,
    /// Staples most lifters know, preferred when suggesting an exercise.
    common: HashSet<String>,
    fallback: HashMap<String, Profile>,
}

/// What is known about one user's exercises beyond the catalog, keyed by exercise
/// template id: their own corrections (same format as the catalog), then, for custom
/// exercises they have not corrected, the built-in exercise each most likely is.
#[derive(Debug, Clone, Default)]
pub struct Overrides {
    corrections: HashMap<String, ExerciseMapping>,
    guesses: HashMap<String, String>,
}

#[derive(Deserialize)]
struct RawExercises {
    #[serde(default)]
    exercise: HashMap<String, RawExercise>,
}

#[derive(Deserialize)]
struct RawExercise {
    title: String,
    kind: ExerciseKind,
    #[serde(default)]
    muscles: Profile,
    #[serde(default)]
    details: Profile,
    #[serde(default)]
    weightlifting: Option<LiftFamily>,
    #[serde(default)]
    common: bool,
}

#[derive(Deserialize)]
struct RawFallback {
    group: HashMap<String, Profile>,
}

impl Catalog {
    pub fn from_toml(
        exercises: &str,
        fallback: &str,
        referential: &Referential,
    ) -> Result<Self, DataError> {
        let mut catalog = Self {
            exercises: HashMap::new(),
            titles: HashMap::new(),
            common: HashSet::new(),
            fallback: HashMap::new(),
        };
        for entry in parse_exercises(exercises, referential)? {
            if entry.common {
                catalog.common.insert(entry.id.clone());
            }
            catalog.titles.insert(entry.id.clone(), entry.title);
            catalog.exercises.insert(entry.id, entry.mapping);
        }
        let raw: RawFallback = toml::from_str(fallback)?;
        for (group, profile) in &raw.group {
            validate_profile(
                &format!("fallback for group `{group}`"),
                profile,
                referential,
            )?;
        }
        catalog.fallback = raw.group;
        Ok(catalog)
    }

    pub fn len(&self) -> usize {
        self.exercises.len()
    }

    /// The weightlifting family of an exercise, from the user's overrides first.
    pub fn weightlifting(&self, template_id: &str, overrides: &Overrides) -> Option<LiftFamily> {
        self.mapping_for(template_id, overrides)
            .and_then(|(mapping, _)| mapping.weightlifting)
    }

    /// Whether a built-in exercise is a staple most lifters know.
    pub fn is_common(&self, template_id: &str) -> bool {
        self.common.contains(template_id)
    }

    /// The curated mapping of a built-in exercise.
    /// What one set of `template_id` gives optional muscles and parts, beyond its profile.
    pub fn details(&self, template_id: &str, overrides: &Overrides) -> Profile {
        self.mapping_for(template_id, overrides)
            .map(|(mapping, _)| mapping.details.clone())
            .unwrap_or_default()
    }

    pub fn mapping(&self, template_id: &str) -> Option<&ExerciseMapping> {
        self.exercises.get(template_id)
    }

    pub fn is_empty(&self) -> bool {
        self.exercises.is_empty()
    }

    /// Every mapped built-in exercise as `(template id, English title, mapping)`, in no order.
    pub fn exercises(&self) -> impl Iterator<Item = (&str, &str, &ExerciseMapping)> {
        self.exercises
            .iter()
            .map(|(id, mapping)| (id.as_str(), self.titles[id].as_str(), mapping))
    }

    /// How one working set of `template_id` is attributed. `template` is Hevy's
    /// definition of the exercise, used for the fallback; `None` when it is unknown.
    pub fn attribute(
        &self,
        template_id: &str,
        template: Option<&ExerciseTemplate>,
        overrides: &Overrides,
    ) -> Attribution {
        if let Some((mapping, source)) = self.mapping_for(template_id, overrides) {
            return attribution_of(mapping, source);
        }
        match template {
            Some(template) => self.fallback_for(template),
            None => Attribution::NotAttributed(NotAttributed::UnknownTemplate),
        }
    }

    /// The mapping an exercise is counted with, short of the fallback on Hevy's groups.
    fn mapping_for<'m>(
        &'m self,
        template_id: &str,
        overrides: &'m Overrides,
    ) -> Option<(&'m ExerciseMapping, Source)> {
        if let Some(mapping) = overrides.corrections.get(template_id) {
            return Some((mapping, Source::Override));
        }
        if let Some(mapping) = self.exercises.get(template_id) {
            return Some((mapping, Source::Curated));
        }
        overrides
            .guesses
            .get(template_id)
            .and_then(|built_in| self.exercises.get(built_in))
            .map(|mapping| (mapping, Source::Guess))
    }

    fn fallback_for(&self, template: &ExerciseTemplate) -> Attribution {
        let Some(primary) = self.fallback.get(&template.primary_muscle_group) else {
            return Attribution::NotAttributed(NotAttributed::NoMuscleGroup);
        };
        let mut profile = primary.clone();
        let secondaries = template
            .secondary_muscle_groups
            .iter()
            .filter_map(|group| self.fallback.get(group));
        for secondary in secondaries {
            for (muscle, weight) in secondary {
                let total = profile.entry(muscle.clone()).or_default();
                *total = (*total + weight * SECONDARY_GROUP_WEIGHT).min(1.0);
            }
        }
        Attribution::Muscles {
            profile,
            source: Source::Fallback,
        }
    }
}

impl Overrides {
    pub fn from_toml(source: &str, referential: &Referential) -> Result<Self, DataError> {
        let entries = parse_exercises(source, referential)?;
        Ok(Self {
            corrections: entries
                .into_iter()
                .map(|entry| (entry.id, entry.mapping))
                .collect(),
            guesses: HashMap::new(),
        })
    }

    /// Counts the custom exercise `template_id` as the built-in exercise `built_in` until
    /// the user corrects it. A correction always wins over a guess.
    pub fn guess(&mut self, template_id: &str, built_in: &str) {
        self.guesses
            .insert(template_id.to_owned(), built_in.to_owned());
    }

    /// Whether the user corrected this exercise.
    pub fn is_corrected(&self, template_id: &str) -> bool {
        self.corrections.contains_key(template_id)
    }

    /// Adds or replaces the correction of one exercise, after checking its muscles.
    /// The muscles may be any of the user's: optional ones and parts go to the details.
    pub fn insert(
        &mut self,
        template_id: &str,
        mut mapping: ExerciseMapping,
        referential: &Referential,
    ) -> Result<(), DataError> {
        let context = format!("correction of `{template_id}`");
        match (mapping.kind, mapping.muscles.is_empty()) {
            (ExerciseKind::Strength, true) => return Err(DataError::MissingMuscles { context }),
            (ExerciseKind::Strength, false) => {
                validate_profile(&context, &mapping.muscles, referential)?
            }
            (_, false) => return Err(DataError::UnexpectedMuscles { context }),
            (_, true) => {}
        }
        let (details, muscles) = mapping
            .muscles
            .into_iter()
            .partition(|(id, _)| referential.is_detail(id));
        mapping.muscles = muscles;
        mapping.details.extend::<Profile>(details);
        self.corrections.insert(template_id.to_owned(), mapping);
        Ok(())
    }
}

impl ExerciseKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Strength => "strength",
            Self::Cardio => "cardio",
            Self::Conditioning => "conditioning",
            Self::Mobility => "mobility",
        }
    }
}

/// Writes `(template id, title, mapping)` entries in the catalog's TOML format, which
/// [`Overrides::from_toml`] reads back.
pub fn exercises_to_toml<'m>(
    exercises: impl IntoIterator<Item = (&'m str, &'m str, &'m ExerciseMapping)>,
) -> String {
    let mut out = String::new();
    for (id, title, mapping) in exercises {
        out.push_str(&format!("[exercise.{}]\n", toml::Value::from(id)));
        out.push_str(&format!("title = {}\n", toml::Value::from(title)));
        out.push_str(&format!("kind = \"{}\"\n", mapping.kind.as_str()));
        if let Some(family) = mapping.weightlifting {
            out.push_str(&format!("weightlifting = \"{}\"\n", family.as_str()));
        }
        for (key, profile) in [("muscles", &mapping.muscles), ("details", &mapping.details)] {
            if !profile.is_empty() {
                let weights: Vec<String> = profile
                    .iter()
                    .map(|(muscle, weight)| format!("{muscle} = {weight:?}"))
                    .collect();
                out.push_str(&format!("{key} = {{ {} }}\n", weights.join(", ")));
            }
        }
        out.push('\n');
    }
    out
}

fn attribution_of(mapping: &ExerciseMapping, source: Source) -> Attribution {
    match mapping.kind {
        ExerciseKind::Strength => Attribution::Muscles {
            profile: mapping.muscles.clone(),
            source,
        },
        kind => Attribution::NotAttributed(NotAttributed::Kind(kind)),
    }
}

struct Entry {
    id: String,
    title: String,
    common: bool,
    mapping: ExerciseMapping,
}

/// The entries of an exercises TOML file, checked.
fn parse_exercises(source: &str, referential: &Referential) -> Result<Vec<Entry>, DataError> {
    let raw: RawExercises = toml::from_str(source)?;
    raw.exercise
        .into_iter()
        .map(|(id, exercise)| {
            let context = format!("exercise `{}` ({id})", exercise.title);
            match (exercise.kind, exercise.muscles.is_empty()) {
                (ExerciseKind::Strength, true) => {
                    return Err(DataError::MissingMuscles { context });
                }
                (ExerciseKind::Strength, false) => {
                    validate_profile(&context, &exercise.muscles, referential)?;
                    validate_details(&context, &exercise.details, referential)?;
                    if let Some(detail) = exercise.muscles.keys().find(|m| referential.is_detail(m))
                    {
                        return Err(DataError::UnknownMuscle {
                            context: format!(
                                "{context}, muscles (optional muscles and parts go under details)"
                            ),
                            muscle: detail.to_string(),
                        });
                    }
                }
                (_, false) => return Err(DataError::UnexpectedMuscles { context }),
                (_, true) => {}
            }
            Ok(Entry {
                id,
                title: exercise.title,
                common: exercise.common,
                mapping: ExerciseMapping {
                    kind: exercise.kind,
                    muscles: exercise.muscles,
                    details: exercise.details,
                    weightlifting: exercise.weightlifting,
                },
            })
        })
        .collect()
}

fn validate_profile(
    context: &str,
    profile: &Profile,
    referential: &Referential,
) -> Result<(), DataError> {
    for (muscle, &value) in profile {
        if !referential.contains(muscle) {
            return Err(DataError::UnknownMuscle {
                context: context.to_owned(),
                muscle: muscle.to_string(),
            });
        }
        if !(value > 0.0 && value <= 1.0) {
            return Err(DataError::InvalidCoefficient {
                context: context.to_owned(),
                muscle: muscle.to_string(),
                value,
            });
        }
    }
    Ok(())
}

/// Details name optional muscles and parts only; a part may be 0: not worked.
fn validate_details(
    context: &str,
    details: &Profile,
    referential: &Referential,
) -> Result<(), DataError> {
    for (muscle, &value) in details {
        let Some(found) = referential.get(muscle).filter(|m| !m.is_default()) else {
            return Err(DataError::UnknownMuscle {
                context: format!("{context}, details"),
                muscle: muscle.to_string(),
            });
        };
        let zero_allowed = found.part_of.is_some() && value == 0.0;
        if !(zero_allowed || (value > 0.0 && value <= 1.0)) {
            return Err(DataError::InvalidCoefficient {
                context: context.to_owned(),
                muscle: muscle.to_string(),
                value,
            });
        }
    }
    Ok(())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub(crate) const MUSCLES: &str = r#"
        [[muscle]]
        id = "biceps_brachii"
        name = "Biceps brachii"
        name_fr = "Biceps brachial"
        region = "arms"
        hevy_group = "biceps"

        [[muscle]]
        id = "brachialis"
        name = "Brachialis"
        name_fr = "Brachial"
        region = "arms"
        hevy_group = "biceps"

        [[muscle]]
        id = "forearm_flexors"
        name = "Forearm flexors"
        name_fr = "Fléchisseurs"
        region = "arms"
        hevy_group = "forearms"
    "#;

    pub(crate) const EXERCISES: &str = r#"
        [exercise."HAMMER"]
        title = "Hammer Curl"
        common = true
        kind = "strength"
        muscles = { brachialis = 1.0, biceps_brachii = 0.5 }

        [exercise."RUN"]
        title = "Running"
        kind = "cardio"

        [exercise."LIFT_SNATCH"]
        title = "Snatch"
        kind = "strength"
        weightlifting = "snatch"
        muscles = { forearm_flexors = 0.5 }

        [exercise."LIFT_PULL"]
        title = "Clean Pull"
        kind = "strength"
        weightlifting = "pull"
        muscles = { forearm_flexors = 1.0 }
    "#;

    pub(crate) const FALLBACK: &str = r#"
        [group.biceps]
        biceps_brachii = 1.0
        brachialis = 0.5

        [group.forearms]
        forearm_flexors = 1.0
        brachialis = 0.75
    "#;

    pub(crate) fn referential() -> Referential {
        Referential::from_toml(MUSCLES).unwrap()
    }

    pub(crate) fn catalog() -> Catalog {
        Catalog::from_toml(EXERCISES, FALLBACK, &referential()).unwrap()
    }

    pub(crate) fn template(id: &str, primary: &str, secondary: &[&str]) -> ExerciseTemplate {
        ExerciseTemplate {
            id: id.to_owned(),
            title: id.to_owned(),
            primary_muscle_group: primary.to_owned(),
            secondary_muscle_groups: secondary.iter().map(|s| (*s).to_owned()).collect(),
            equipment: None,
            is_custom: true,
        }
    }

    fn profile(entries: &[(&str, f64)]) -> Profile {
        entries
            .iter()
            .map(|(muscle, weight)| (MuscleId::new(*muscle), *weight))
            .collect()
    }

    #[test]
    fn uses_the_curated_mapping_of_a_known_exercise() {
        let attribution = catalog().attribute("HAMMER", None, &Overrides::default());

        assert_eq!(
            attribution,
            Attribution::Muscles {
                profile: profile(&[("brachialis", 1.0), ("biceps_brachii", 0.5)]),
                source: Source::Curated,
            }
        );
    }

    #[test]
    fn user_overrides_win_over_the_curated_mapping() {
        let overrides = Overrides::from_toml(
            r#"
            [exercise."HAMMER"]
            title = "Hammer Curl"
            kind = "strength"
            muscles = { brachialis = 1.0 }
            "#,
            &referential(),
        )
        .unwrap();

        let attribution = catalog().attribute("HAMMER", None, &overrides);

        assert_eq!(
            attribution,
            Attribution::Muscles {
                profile: profile(&[("brachialis", 1.0)]),
                source: Source::Override
            }
        );
    }

    #[test]
    fn lists_every_built_in_exercise_with_its_title() {
        let catalog = catalog();
        let mut listed: Vec<_> = catalog
            .exercises()
            .map(|(id, title, mapping)| (id, title, mapping.kind))
            .collect();
        listed.sort();

        assert_eq!(
            listed,
            [
                ("HAMMER", "Hammer Curl", ExerciseKind::Strength),
                ("LIFT_PULL", "Clean Pull", ExerciseKind::Strength),
                ("LIFT_SNATCH", "Snatch", ExerciseKind::Strength),
                ("RUN", "Running", ExerciseKind::Cardio),
            ]
        );
        assert!(catalog.is_common("HAMMER"));
        assert!(!catalog.is_common("RUN"));
    }

    #[test]
    fn cardio_is_not_attributed_to_muscles() {
        let attribution = catalog().attribute("RUN", None, &Overrides::default());

        assert_eq!(
            attribution,
            Attribution::NotAttributed(NotAttributed::Kind(ExerciseKind::Cardio))
        );
    }

    #[test]
    fn falls_back_on_hevy_groups_with_secondary_groups_at_half_weight_capped_at_one() {
        let custom = template("CUSTOM", "biceps", &["forearms"]);

        let attribution = catalog().attribute("CUSTOM", Some(&custom), &Overrides::default());

        assert_eq!(
            attribution,
            Attribution::Muscles {
                profile: profile(&[
                    ("biceps_brachii", 1.0),
                    ("brachialis", 0.875),
                    ("forearm_flexors", 0.5)
                ]),
                source: Source::Fallback,
            }
        );
    }

    #[test]
    fn a_guess_counts_a_custom_exercise_as_its_built_in_even_without_a_muscle_group() {
        let unknown_group = template("CUSTOM", "other", &[]);
        let mut overrides = Overrides::default();
        overrides.guess("CUSTOM", "HAMMER");

        let attribution = catalog().attribute("CUSTOM", Some(&unknown_group), &overrides);

        assert_eq!(
            attribution,
            Attribution::Muscles {
                profile: profile(&[("brachialis", 1.0), ("biceps_brachii", 0.5)]),
                source: Source::Guess,
            }
        );
        assert!(Source::Guess.is_estimate());
    }

    #[test]
    fn the_users_correction_wins_over_a_guess() {
        let mut overrides = Overrides::from_toml(
            r#"
            [exercise."CUSTOM"]
            title = "Custom"
            kind = "strength"
            muscles = { biceps_brachii = 1.0 }
            "#,
            &referential(),
        )
        .unwrap();
        overrides.guess("CUSTOM", "HAMMER");

        let attribution = catalog().attribute("CUSTOM", None, &overrides);

        assert_eq!(
            attribution,
            Attribution::Muscles {
                profile: profile(&[("biceps_brachii", 1.0)]),
                source: Source::Override,
            }
        );
        assert!(overrides.is_corrected("CUSTOM"));
    }

    #[test]
    fn groups_without_muscles_and_unknown_templates_are_not_attributed() {
        let catalog = catalog();
        let olympic_lift = template("SNATCH", "full_body", &[]);

        assert_eq!(
            catalog.attribute("SNATCH", Some(&olympic_lift), &Overrides::default()),
            Attribution::NotAttributed(NotAttributed::NoMuscleGroup)
        );
        assert_eq!(
            catalog.attribute("GONE", None, &Overrides::default()),
            Attribution::NotAttributed(NotAttributed::UnknownTemplate)
        );
    }

    #[test]
    fn written_exercises_read_back_as_overrides() {
        let catalog = catalog();
        let hammer = catalog.mapping("HAMMER").unwrap();

        let snatch = catalog.mapping("LIFT_SNATCH").unwrap();

        let written = exercises_to_toml([
            ("my-custom-id", "Curl \"marteau\" poulie", hammer),
            ("my-snatch", "Arraché technique", snatch),
        ]);
        let overrides = Overrides::from_toml(&written, &referential()).unwrap();

        assert_eq!(
            catalog.weightlifting("my-snatch", &overrides),
            Some(LiftFamily::Snatch)
        );
        assert_eq!(
            catalog.attribute("my-custom-id", None, &overrides),
            Attribution::Muscles {
                profile: hammer.muscles.clone(),
                source: Source::Override
            }
        );
    }

    #[test]
    fn rejects_unknown_muscles_and_out_of_range_coefficients() {
        let unknown = r#"
            [exercise."X"]
            title = "X"
            kind = "strength"
            muscles = { calves = 1.0 }
        "#;
        let too_heavy = r#"
            [exercise."X"]
            title = "X"
            kind = "strength"
            muscles = { brachialis = 1.5 }
        "#;

        assert!(matches!(
            Catalog::from_toml(unknown, FALLBACK, &referential()),
            Err(DataError::UnknownMuscle { muscle, .. }) if muscle == "calves"
        ));
        assert!(matches!(
            Catalog::from_toml(too_heavy, FALLBACK, &referential()),
            Err(DataError::InvalidCoefficient { value, .. }) if value == 1.5
        ));
    }

    #[test]
    fn rejects_strength_without_muscles_and_cardio_with_muscles() {
        let empty_strength = "[exercise.X]\ntitle = \"X\"\nkind = \"strength\"\n";
        let cardio_with_muscles =
            "[exercise.X]\ntitle = \"X\"\nkind = \"cardio\"\nmuscles = { brachialis = 1.0 }\n";

        assert!(matches!(
            Catalog::from_toml(empty_strength, FALLBACK, &referential()),
            Err(DataError::MissingMuscles { .. })
        ));
        assert!(matches!(
            Catalog::from_toml(cardio_with_muscles, FALLBACK, &referential()),
            Err(DataError::UnexpectedMuscles { .. })
        ));
    }
}
