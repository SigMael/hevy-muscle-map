//! Suggests, for a custom exercise, the built-in exercise whose mapping it should reuse.
//!
//! Only the user's own exercise and our curated catalog are compared: nothing is learned
//! from other users' data. The user confirms every suggestion before it is used.

use std::collections::{BTreeSet, HashMap};

use crate::Catalog;
use crate::hevy::ExerciseTemplate;
use crate::text::{self, EQUIPMENT, MODIFIERS, MUSCLE_WORDS};

/// Weight of a modifier word ("seated", "single"...) relative to a movement word.
const MODIFIER_WEIGHT: f64 = 0.3;
/// Weight of a muscle name ("biceps", "delt"...) relative to a movement word.
const MUSCLE_WORD_WEIGHT: f64 = 0.5;
/// Added to the score when the equipment matches fully.
const EQUIPMENT_BONUS: f64 = 0.15;
/// Taken from the score when both exercises name their equipment and none is shared.
const EQUIPMENT_PENALTY: f64 = 0.25;
/// Lowest confidence at which a suggestion counts a custom exercise the user has not
/// associated yet. Below it, Hevy's groups say more than the title does.
const GUESS_CONFIDENCE: Confidence = Confidence::Medium;
/// The same when Hevy's group says nothing: without a guess the sets would count for no
/// muscle at all, so a weaker match, shown to the user as one to confirm, is still better.
const GUESS_SCORE_WITHOUT_GROUP: f64 = 0.35;
/// Hevy groups that say nothing about the exercise.
const UNKNOWN_GROUPS: &[&str] = &["other", "full_body"];
/// Groups people take for one another: an abductor machine is often filed under glutes, a
/// row under lats.
const NEIGHBOURS: &[(&str, &str)] = &[
    ("glutes", "abductors"),
    ("glutes", "hamstrings"),
    ("glutes", "lower_back"),
    ("lats", "upper_back"),
    ("upper_back", "traps"),
    ("upper_back", "shoulders"),
    ("biceps", "forearms"),
];
/// On the chest, the angle of the bench decides which part works: a flat fly says little of
/// an incline one, whatever else the titles share.
const ANGLES: &[&str] = &["incline", "decline"];
const OTHER_ANGLE_FACTOR: f64 = 0.7;
/// What a title that only names a muscle leaves unsaid: a "seated calf" is a calf raise.
const IMPLIED: &[(&str, &[&str])] = &[
    ("calf", &["raise"]),
    ("biceps", &["curl"]),
    ("hamstring", &["leg", "curl"]),
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Confidence {
    Low,
    Medium,
    High,
    /// Same words once normalised, such as a custom copy of a built-in exercise.
    Exact,
}

impl Confidence {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Low => "low",
            Self::Medium => "medium",
            Self::High => "high",
            Self::Exact => "exact",
        }
    }

    fn of(score: f64) -> Self {
        match score {
            s if s >= 0.75 => Self::High,
            s if s >= 0.5 => Self::Medium,
            _ => Self::Low,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Suggestion {
    /// The built-in exercise whose mapping is suggested.
    pub template_id: String,
    pub title: String,
    /// Higher is better; 1 or more is a near-perfect match.
    pub score: f64,
    pub confidence: Confidence,
}

/// What a title says, split by role.
struct Features {
    movement: BTreeSet<String>,
    muscles: BTreeSet<String>,
    modifiers: BTreeSet<String>,
    equipment: BTreeSet<String>,
}

impl Features {
    fn of(template: &ExerciseTemplate) -> Self {
        let mut features = Self {
            movement: BTreeSet::new(),
            muscles: BTreeSet::new(),
            modifiers: BTreeSet::new(),
            equipment: BTreeSet::new(),
        };
        for token in text::tokens(&template.title) {
            let word = token.as_str();
            let class = if EQUIPMENT.contains(&word) {
                &mut features.equipment
            } else if MODIFIERS.contains(&word) {
                &mut features.modifiers
            } else if MUSCLE_WORDS.contains(&word) {
                &mut features.muscles
            } else {
                &mut features.movement
            };
            class.insert(token);
        }
        if features.movement.is_empty()
            && let Some((_, implied)) = IMPLIED.iter().find(|(m, _)| features.muscles.contains(*m))
        {
            features.movement = implied.iter().map(|word| (*word).to_owned()).collect();
        }
        if let Some(equipment) = hevy_equipment(template) {
            features.equipment.insert(equipment.to_owned());
        }
        features
    }

    fn same_words(&self, other: &Self) -> bool {
        self.movement == other.movement
            && self.muscles == other.muscles
            && self.modifiers == other.modifiers
            && self.equipment == other.equipment
    }

    fn words(&self) -> impl Iterator<Item = &String> {
        self.movement
            .iter()
            .chain(&self.muscles)
            .chain(&self.modifiers)
    }
}

/// Hevy's equipment field, when it tells us something.
fn hevy_equipment(template: &ExerciseTemplate) -> Option<&'static str> {
    match template.equipment.as_deref()? {
        "barbell" => Some("barbell"),
        "dumbbell" => Some("dumbbell"),
        "kettlebell" => Some("kettlebell"),
        "machine" => Some("machine"),
        "plate" => Some("plate"),
        "resistance_band" => Some("band"),
        "suspension" => Some("suspension"),
        _ => None,
    }
}

pub struct Suggester<'a> {
    candidates: Vec<(&'a ExerciseTemplate, Features)>,
    /// Inverse document frequency of each word across built-in titles: rare words weigh more.
    idf: HashMap<String, f64>,
}

impl<'a> Suggester<'a> {
    /// Candidates are the built-in exercises of `templates` that the catalog maps.
    pub fn new(catalog: &Catalog, templates: &'a [ExerciseTemplate]) -> Self {
        let candidates: Vec<_> = templates
            .iter()
            .filter(|template| !template.is_custom && catalog.mapping(&template.id).is_some())
            .map(|template| (template, Features::of(template)))
            .collect();
        let mut frequency: HashMap<String, usize> = HashMap::new();
        for (_, features) in &candidates {
            for word in features.words() {
                *frequency.entry(word.clone()).or_default() += 1;
            }
        }
        let count = candidates.len() as f64;
        let idf = frequency
            .into_iter()
            .map(|(word, n)| (word, (count / n as f64).ln() + 1.0))
            .collect();
        Self { candidates, idf }
    }

    /// The best `limit` built-in exercises for `custom`, best first. Empty when no
    /// built-in exercise shares a movement word with it.
    pub fn suggest(&self, custom: &ExerciseTemplate, limit: usize) -> Vec<Suggestion> {
        let features = Features::of(custom);
        let mut suggestions: Vec<Suggestion> = self
            .candidates
            .iter()
            .filter_map(|(candidate, candidate_features)| {
                let (score, confidence) = if features.same_words(candidate_features) {
                    (1.0, Confidence::Exact)
                } else {
                    let score = self.score(custom, &features, candidate, candidate_features)?;
                    (score, Confidence::of(score))
                };
                Some(Suggestion {
                    template_id: candidate.id.clone(),
                    title: candidate.title.clone(),
                    score,
                    confidence,
                })
            })
            .collect();
        suggestions.sort_by(|a, b| {
            (b.confidence, b.score)
                .partial_cmp(&(a.confidence, a.score))
                .unwrap()
                .then(a.title.len().cmp(&b.title.len()))
        });
        suggestions.truncate(limit);
        suggestions
    }

    /// The built-in exercise `custom` most likely is, when the match is close enough to
    /// count it as that exercise rather than from its Hevy groups.
    pub fn guess(&self, custom: &ExerciseTemplate) -> Option<Suggestion> {
        self.suggest(custom, 1)
            .into_iter()
            .next()
            .filter(|suggestion| {
                suggestion.confidence >= GUESS_CONFIDENCE
                    || (UNKNOWN_GROUPS.contains(&custom.primary_muscle_group.as_str())
                        && suggestion.score >= GUESS_SCORE_WITHOUT_GROUP)
            })
    }

    fn score(
        &self,
        custom: &ExerciseTemplate,
        features: &Features,
        candidate: &ExerciseTemplate,
        candidate_features: &Features,
    ) -> Option<f64> {
        if features.movement.is_disjoint(&candidate_features.movement) {
            return None;
        }
        let words = self.word_similarity(features, candidate_features);
        let (mine, theirs) = (&features.equipment, &candidate_features.equipment);
        let equipment = if !mine.is_empty() && !theirs.is_empty() && mine.is_disjoint(theirs) {
            -EQUIPMENT_PENALTY
        } else {
            EQUIPMENT_BONUS * jaccard(mine, theirs)
        };
        let angle = angle_factor(custom, features, candidate_features);
        Some((words + equipment) * angle * group_factor(custom, candidate))
    }

    /// Weighted share of words in common, movement words counting more than modifiers and
    /// rare words more than common ones. Words that no built-in title uses are ignored:
    /// they cannot tell candidates apart. Muscle names only count when both titles have
    /// some: otherwise the Hevy group already says it.
    fn word_similarity(&self, custom: &Features, candidate: &Features) -> f64 {
        let (mut shared, mut all) = (0.0, 0.0);
        let compare_muscles = !custom.muscles.is_empty() && !candidate.muscles.is_empty();
        let no_muscles = BTreeSet::new();
        let (my_muscles, their_muscles) = if compare_muscles {
            (&custom.muscles, &candidate.muscles)
        } else {
            (&no_muscles, &no_muscles)
        };
        let classes = [
            (&custom.movement, &candidate.movement, 1.0),
            (my_muscles, their_muscles, MUSCLE_WORD_WEIGHT),
            (&custom.modifiers, &candidate.modifiers, MODIFIER_WEIGHT),
        ];
        for (mine, theirs, factor) in classes {
            for word in mine.union(theirs) {
                let weight = self.idf.get(word).map_or(0.0, |idf| idf * factor);
                all += weight;
                if mine.contains(word) && theirs.contains(word) {
                    shared += weight;
                }
            }
        }
        if all == 0.0 { 0.0 } else { shared / all }
    }
}

fn jaccard(a: &BTreeSet<String>, b: &BTreeSet<String>) -> f64 {
    let union = a.union(b).count();
    if union == 0 {
        0.0
    } else {
        a.intersection(b).count() as f64 / union as f64
    }
}

fn angle_factor(custom: &ExerciseTemplate, mine: &Features, theirs: &Features) -> f64 {
    let same = ANGLES
        .iter()
        .all(|angle| mine.movement.contains(*angle) == theirs.movement.contains(*angle));
    if same || custom.primary_muscle_group != "chest" {
        1.0
    } else {
        OTHER_ANGLE_FACTOR
    }
}

/// How much Hevy's own classification of both exercises agrees.
fn group_factor(custom: &ExerciseTemplate, candidate: &ExerciseTemplate) -> f64 {
    let (mine, theirs) = (
        &custom.primary_muscle_group,
        &candidate.primary_muscle_group,
    );
    let neighbours =
        |(a, b): &(&str, &str)| (a == mine && b == theirs) || (a == theirs && b == mine);
    if mine == theirs {
        1.0
    } else if UNKNOWN_GROUPS.contains(&mine.as_str()) {
        0.85
    } else if NEIGHBOURS.iter().any(neighbours)
        || candidate.secondary_muscle_groups.contains(mine)
        || custom.secondary_muscle_groups.contains(theirs)
    {
        0.8
    } else {
        0.55
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::tests::{FALLBACK, referential};

    fn built_in(id: &str, title: &str, group: &str, equipment: &str) -> ExerciseTemplate {
        ExerciseTemplate {
            id: id.to_owned(),
            title: title.to_owned(),
            primary_muscle_group: group.to_owned(),
            secondary_muscle_groups: Vec::new(),
            equipment: Some(equipment.to_owned()),
            is_custom: false,
        }
    }

    fn custom(title: &str, group: &str, equipment: &str) -> ExerciseTemplate {
        ExerciseTemplate {
            is_custom: true,
            ..built_in("custom", title, group, equipment)
        }
    }

    fn built_ins() -> Vec<ExerciseTemplate> {
        vec![
            built_in("CABLE_CURL", "Bicep Curl (Cable)", "biceps", "machine"),
            built_in("PLATE_CURL", "Plate Curl", "biceps", "plate"),
            built_in("HAMMER_CABLE", "Hammer Curl (Cable)", "biceps", "machine"),
            built_in("ROPE_CURL", "Rope Cable Curl", "biceps", "machine"),
            built_in(
                "SEATED_ROW",
                "Seated Row (Machine)",
                "upper_back",
                "machine",
            ),
            built_in(
                "STRAIGHT_ARM",
                "Rope Straight Arm Pulldown",
                "lats",
                "machine",
            ),
            built_in(
                "ROPE_PUSHDOWN",
                "Triceps Rope Pushdown",
                "triceps",
                "machine",
            ),
            built_in("SEATED_CALF", "Seated Calf Raise", "calves", "machine"),
            built_in(
                "STANDING_CALF",
                "Standing Calf Raise (Machine)",
                "calves",
                "machine",
            ),
            built_in(
                "ABDUCTION",
                "Hip Abduction (Machine)",
                "abductors",
                "machine",
            ),
            built_in("FLY", "Chest Fly (Dumbbell)", "chest", "dumbbell"),
            built_in(
                "INCLINE_FLY",
                "Incline Chest Fly (Dumbbell)",
                "chest",
                "dumbbell",
            ),
            built_in("CABLE_FLY", "Seated Chest Flys (Cable)", "chest", "machine"),
            built_in("KNEELING_PUSHUP", "Kneeling Push Up", "chest", "none"),
            built_in("OBLIQUE", "Oblique Crunch", "abdominals", "none"),
        ]
    }

    fn guessed(title: &str, group: &str, equipment: &str) -> Option<String> {
        let templates = built_ins();
        let catalog = catalog_of(&templates);
        Suggester::new(&catalog, &templates)
            .guess(&custom(title, group, equipment))
            .map(|suggestion| suggestion.template_id)
    }

    fn catalog_of(templates: &[ExerciseTemplate]) -> Catalog {
        let exercises: String = templates
            .iter()
            .map(|t| format!("[exercise.{}]\ntitle = \"{}\"\nkind = \"strength\"\nmuscles = {{ brachialis = 1.0 }}\n", t.id, t.id))
            .collect();
        Catalog::from_toml(&exercises, FALLBACK, &referential()).unwrap()
    }

    fn best(title: &str, group: &str, equipment: &str) -> Suggestion {
        let templates = built_ins();
        let catalog = catalog_of(&templates);
        Suggester::new(&catalog, &templates)
            .suggest(&custom(title, group, equipment), 1)
            .remove(0)
    }

    #[test]
    fn a_french_title_with_the_same_words_is_an_exact_match() {
        let suggestion = best("Tirage horizontal assis à la machine", "lats", "machine");

        assert_eq!(
            (suggestion.template_id.as_str(), suggestion.confidence),
            ("SEATED_ROW", Confidence::Exact)
        );
    }

    #[test]
    fn prefers_the_built_in_with_the_same_equipment() {
        let suggestion = best("Curl poulie avec cuff", "biceps", "machine");

        assert_eq!(suggestion.template_id, "CABLE_CURL");
        assert!(suggestion.confidence >= Confidence::High, "{suggestion:?}");
    }

    #[test]
    fn a_rope_curl_is_not_taken_for_a_plain_curl() {
        assert_eq!(
            best("Rope curl à la poulie, prise neutre", "biceps", "machine").template_id,
            "ROPE_CURL"
        );
    }

    #[test]
    fn hevy_group_breaks_ambiguous_titles() {
        let as_triceps = best("Rope Pulldown", "triceps", "machine");
        let as_lats = best("Rope Pulldown", "lats", "machine");

        assert_eq!(as_triceps.template_id, "ROPE_PUSHDOWN");
        assert_eq!(as_lats.template_id, "STRAIGHT_ARM");
        assert!(
            as_triceps.confidence <= Confidence::Medium,
            "an ambiguous title is never sure: {as_triceps:?}"
        );
    }

    #[test]
    fn guesses_only_from_a_close_enough_match() {
        let templates = built_ins();
        let catalog = catalog_of(&templates);
        let suggester = Suggester::new(&catalog, &templates);

        let close = suggester.guess(&custom("Curl poulie avec cuff", "biceps", "machine"));
        let unrelated = suggester.guess(&custom("Brachial cable", "other", "none"));

        assert_eq!(close.map(|s| s.template_id), Some("CABLE_CURL".to_owned()));
        assert_eq!(unrelated, None);
    }

    #[test]
    fn a_title_that_only_names_the_muscle_is_its_usual_movement() {
        assert_eq!(
            guessed("Seated Calf", "calves", "machine").as_deref(),
            Some("SEATED_CALF")
        );
        assert_eq!(
            guessed("Mollets debout machine", "calves", "machine").as_deref(),
            Some("STANDING_CALF")
        );
    }

    #[test]
    fn a_group_often_taken_for_another_does_not_hide_a_clear_title() {
        assert_eq!(
            guessed("Machine à abducteurs", "glutes", "machine").as_deref(),
            Some("ABDUCTION")
        );
    }

    #[test]
    fn the_angle_of_a_chest_exercise_matters_more_than_its_equipment() {
        assert_eq!(
            guessed("Incline Cable Fly", "chest", "machine").as_deref(),
            Some("INCLINE_FLY")
        );
    }

    #[test]
    fn a_weak_match_only_counts_when_hevy_has_no_group_to_offer() {
        assert_eq!(
            guessed("Obliques", "other", "none").as_deref(),
            Some("OBLIQUE")
        );
        assert_eq!(guessed("Obliques", "lower_back", "none"), None);
    }

    #[test]
    fn a_shared_posture_is_not_a_shared_movement() {
        assert_eq!(guessed("Kneeling Glute Machine", "glutes", "machine"), None);
    }

    #[test]
    fn suggests_nothing_without_a_movement_in_common() {
        let templates = built_ins();
        let catalog = catalog_of(&templates);

        let suggestions = Suggester::new(&catalog, &templates)
            .suggest(&custom("Brachial cable", "other", "none"), 3);

        assert!(suggestions.is_empty(), "{suggestions:?}");
    }
}
