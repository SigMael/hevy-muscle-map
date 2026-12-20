//! The user's own muscle list, built from the referential's anatomy: the default list, plus
//! optional muscles they add, minus muscles they hide, with some muscles detailed into their
//! anatomical parts and others merged. The setup turns any exercise profile into one written
//! with the user's muscles, so every count follows their list.
//!
//! - **Added** muscles are optional muscles of the referential: they get sets from the
//!   catalog's details, or from weights the user set.
//! - A **split** muscle gives way to its parts; each part is worked like the whole muscle
//!   by every exercise, unless the catalog or the user says otherwise for that exercise.
//! - **Merged** muscles become one, worked as much as the busiest of them.
//! - **Hidden** muscles are left out; **renamed** ones keep their counts.

use std::collections::{BTreeMap, BTreeSet, HashSet};

use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::{Muscle, MuscleId, Profile, Referential};

const MAX_NAME: usize = 40;
const MAX_WEIGHTED_EXERCISES: usize = 500;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct MuscleSetup {
    /// Optional muscles of the referential the user follows.
    #[serde(default)]
    pub added: BTreeSet<String>,
    /// Muscles of the default list shown as their anatomical parts.
    #[serde(default)]
    pub splits: BTreeSet<String>,
    #[serde(default)]
    pub merges: Vec<Merge>,
    /// Muscles left out of the list.
    #[serde(default)]
    pub hidden: BTreeSet<String>,
    /// The user's names for muscles of their list (merges carry their own).
    #[serde(default)]
    pub names: BTreeMap<String, String>,
    /// The user's weights for an added muscle or a part, by template id: 0 for an exercise
    /// that does not work it. They win over the catalog's.
    #[serde(default)]
    pub weights: BTreeMap<String, BTreeMap<String, f64>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Merge {
    pub id: String,
    pub name: String,
    /// Muscles of the default list, at least two.
    pub muscles: Vec<String>,
}

/// Where a muscle of the user's list comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Origin {
    Referential,
    Added,
    Part,
    Merged,
}

/// One muscle of the user's list, ready to show.
#[derive(Debug, Clone)]
pub struct ListedMuscle {
    pub muscle: Muscle,
    pub origin: Origin,
    /// Renamed by the user.
    pub renamed: bool,
}

#[derive(Debug, Error, PartialEq)]
pub enum SetupError {
    #[error("`{0}` is not a usable id: lowercase letters, digits, - and _ only")]
    BadId(String),
    #[error("`{0}` is used twice")]
    DuplicateId(String),
    #[error("a name must have 1 to 40 characters")]
    BadName,
    #[error("`{0}` is not a muscle of the list")]
    UnknownMuscle(String),
    #[error("`{0}` is not a muscle that can be added")]
    NotOptional(String),
    #[error("`{0}` has no anatomical parts to show")]
    NoParts(String),
    #[error("`{0}` is already split or merged")]
    Taken(String),
    #[error("a merge needs at least 2 muscles")]
    MergeCount,
    #[error("weights go from 0 to 1")]
    BadWeight,
}

impl MuscleSetup {
    pub fn is_empty(&self) -> bool {
        self == &Self::default()
    }

    /// Checks the setup against the referential it builds on.
    pub fn validate(&self, referential: &Referential) -> Result<(), SetupError> {
        let name = |name: &str| {
            let length = name.trim().chars().count();
            if (1..=MAX_NAME).contains(&length) {
                Ok(())
            } else {
                Err(SetupError::BadName)
            }
        };
        let default_muscle = |id: &str| match referential.get(&MuscleId::new(id)) {
            Some(muscle) if muscle.is_default() => Ok(()),
            _ => Err(SetupError::UnknownMuscle(id.to_owned())),
        };

        for id in &self.added {
            if !referential
                .get(&MuscleId::new(id.as_str()))
                .is_some_and(|m| m.optional)
            {
                return Err(SetupError::NotOptional(id.clone()));
            }
        }
        let mut taken = HashSet::new();
        for id in &self.splits {
            default_muscle(id)?;
            if referential.parts_of(id).next().is_none() {
                return Err(SetupError::NoParts(id.clone()));
            }
            taken.insert(id.as_str());
        }
        let mut merge_ids = HashSet::new();
        for merge in &self.merges {
            let valid = !merge.id.is_empty()
                && merge.id.len() <= 48
                && merge
                    .id
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_');
            if !valid {
                return Err(SetupError::BadId(merge.id.clone()));
            }
            if referential.contains(&MuscleId::new(merge.id.as_str()))
                || !merge_ids.insert(merge.id.as_str())
            {
                return Err(SetupError::DuplicateId(merge.id.clone()));
            }
            name(&merge.name)?;
            if merge.muscles.len() < 2 {
                return Err(SetupError::MergeCount);
            }
            for muscle in &merge.muscles {
                default_muscle(muscle)?;
                if !taken.insert(muscle.as_str()) {
                    return Err(SetupError::Taken(muscle.clone()));
                }
            }
        }

        let own = self.own_ids(referential);
        for id in &self.hidden {
            if !own.contains(id.as_str())
                && !merge_ids.contains(id.as_str())
                && default_muscle(id).is_err()
            {
                return Err(SetupError::UnknownMuscle(id.clone()));
            }
        }
        for (id, renamed) in &self.names {
            if !own.contains(id.as_str()) && default_muscle(id).is_err() {
                return Err(SetupError::UnknownMuscle(id.clone()));
            }
            name(renamed)?;
        }
        for (id, exercises) in &self.weights {
            if !own.contains(id.as_str()) {
                return Err(SetupError::UnknownMuscle(id.clone()));
            }
            let fine = exercises.len() <= MAX_WEIGHTED_EXERCISES
                && exercises
                    .iter()
                    .all(|(template, &w)| template.len() <= 64 && (0.0..=1.0).contains(&w));
            if !fine {
                return Err(SetupError::BadWeight);
            }
        }
        Ok(())
    }

    /// Every muscle a profile may name under this setup: the referential's, optional ones
    /// and parts included, and the user's merges. Corrections are checked against it.
    pub fn known(&self, referential: &Referential) -> Referential {
        let mut muscles: Vec<Muscle> = referential.all().to_vec();
        muscles.extend(self.merged(referential).into_iter().map(|l| l.muscle));
        Referential::from_muscles(muscles).expect("ids checked by validate")
    }

    /// The user's list, in display order: split muscles give way to their parts, merged ones
    /// to their merge, added ones follow the last muscle of their region; hidden ones are
    /// left out.
    pub fn listed(&self, referential: &Referential) -> Vec<ListedMuscle> {
        let merges = self.merged(referential);
        let merged_into: BTreeMap<&str, usize> = self
            .merges
            .iter()
            .enumerate()
            .flat_map(|(i, m)| m.muscles.iter().map(move |id| (id.as_str(), i)))
            .collect();
        let named = |muscle: &Muscle, origin| {
            let mut muscle = muscle.clone();
            let renamed = self.names.get(muscle.id.as_str()).cloned();
            if let Some(name) = &renamed {
                muscle.name = name.trim().to_owned();
                muscle.name_fr = name.trim().to_owned();
                muscle.short = None;
                muscle.short_fr = None;
            }
            ListedMuscle {
                muscle,
                origin,
                renamed: renamed.is_some(),
            }
        };

        let mut list = Vec::new();
        let mut placed_merges = HashSet::new();
        for muscle in referential.muscles() {
            let id = muscle.id.as_str();
            if self.splits.contains(id) {
                list.extend(referential.parts_of(id).map(|p| named(p, Origin::Part)));
            } else if let Some(&merge) = merged_into.get(id) {
                if placed_merges.insert(merge) {
                    list.push(merges[merge].clone());
                }
            } else {
                list.push(named(muscle, Origin::Referential));
            }
        }
        for added in referential
            .optional()
            .filter(|m| self.added.contains(m.id.as_str()))
        {
            let after = list
                .iter()
                .rposition(|l| l.muscle.region == added.region)
                .map_or(list.len(), |i| i + 1);
            list.insert(after, named(added, Origin::Added));
        }
        list.retain(|l| !self.hidden.contains(l.muscle.id.as_str()));
        list
    }

    /// An exercise profile in the user's muscles. `profile` names muscles of the default list
    /// (and possibly the user's merges, from a correction); `details` gives optional muscles
    /// and parts, as the catalog or a correction has them.
    pub fn apply(
        &self,
        referential: &Referential,
        template_id: &str,
        profile: &Profile,
        details: &Profile,
    ) -> Profile {
        let own = |id: &MuscleId| {
            self.weights
                .get(id.as_str())
                .and_then(|w| w.get(template_id))
                .or_else(|| details.get(id))
                .copied()
        };
        let mut result = profile.clone();
        for whole in &self.splits {
            let weight = result.remove(&MuscleId::new(whole.as_str()));
            for part in referential.parts_of(whole) {
                if let Some(w) = own(&part.id).or(weight).filter(|&w| w > 0.0) {
                    raise(&mut result, part.id.as_str(), w);
                }
            }
        }
        for merge in &self.merges {
            let busiest = merge
                .muscles
                .iter()
                .filter_map(|id| result.remove(&MuscleId::new(id.as_str())))
                .reduce(f64::max);
            if let Some(weight) = busiest {
                raise(&mut result, &merge.id, weight);
            }
        }
        for added in referential
            .optional()
            .filter(|m| self.added.contains(m.id.as_str()))
        {
            if let Some(w) = own(&added.id).filter(|&w| w > 0.0) {
                raise(&mut result, added.id.as_str(), w);
            }
        }
        result.retain(|id, _| !self.hidden.contains(id.as_str()));
        result
    }

    /// Added muscles and parts of split muscles: those the user can weigh.
    fn own_ids<'a>(&'a self, referential: &'a Referential) -> HashSet<&'a str> {
        let mut ids: HashSet<&str> = self.added.iter().map(String::as_str).collect();
        for whole in &self.splits {
            ids.extend(referential.parts_of(whole).map(|p| p.id.as_str()));
        }
        ids
    }

    /// The user's merges as muscles, with the region and Hevy group of their first muscle.
    fn merged(&self, referential: &Referential) -> Vec<ListedMuscle> {
        self.merges
            .iter()
            .filter_map(|merge| {
                let first = referential.get(&MuscleId::new(merge.muscles.first()?.as_str()))?;
                Some(ListedMuscle {
                    muscle: Muscle {
                        id: MuscleId::new(merge.id.as_str()),
                        name: merge.name.trim().to_owned(),
                        name_fr: merge.name.trim().to_owned(),
                        short: None,
                        short_fr: None,
                        region: first.region.clone(),
                        hevy_group: first.hevy_group.clone(),
                        optional: false,
                        part_of: None,
                        why: None,
                        why_fr: None,
                    },
                    origin: Origin::Merged,
                    renamed: false,
                })
            })
            .collect()
    }
}

fn raise(profile: &mut Profile, id: &str, weight: f64) {
    let entry = profile.entry(MuscleId::new(id)).or_insert(0.0);
    *entry = entry.max(weight);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::tests::MUSCLES;

    /// The catalog's test muscles, an optional muscle and the brachialis' two parts.
    fn referential() -> Referential {
        let more = r#"
            [[muscle]]
            id = "coracobrachialis"
            name = "Coracobrachialis"
            name_fr = "Coraco-brachial"
            region = "arms"
            hevy_group = "biceps"
            optional = true

            [[muscle]]
            id = "brachialis_upper"
            name = "Upper brachialis"
            name_fr = "Haut du brachial"
            region = "arms"
            hevy_group = "biceps"
            part_of = "brachialis"

            [[muscle]]
            id = "brachialis_lower"
            name = "Lower brachialis"
            name_fr = "Bas du brachial"
            region = "arms"
            hevy_group = "biceps"
            part_of = "brachialis"
        "#;
        Referential::from_toml(&format!("{MUSCLES}\n{more}")).unwrap()
    }

    fn profile(entries: &[(&str, f64)]) -> Profile {
        entries
            .iter()
            .map(|(muscle, weight)| (MuscleId::new(*muscle), *weight))
            .collect()
    }

    fn setup() -> MuscleSetup {
        MuscleSetup {
            added: BTreeSet::from(["coracobrachialis".to_owned()]),
            splits: BTreeSet::from(["brachialis".to_owned()]),
            merges: vec![],
            hidden: BTreeSet::from(["forearm_flexors".to_owned()]),
            names: BTreeMap::from([("biceps_brachii".to_owned(), "Biceps".to_owned())]),
            weights: BTreeMap::from([(
                "brachialis_lower".to_owned(),
                BTreeMap::from([("HAMMER".to_owned(), 0.0)]),
            )]),
        }
    }

    #[test]
    fn lists_parts_in_place_added_muscles_by_region_and_leaves_hidden_ones_out() {
        let referential = referential();
        setup().validate(&referential).unwrap();

        let listed: Vec<_> = setup()
            .listed(&referential)
            .into_iter()
            .map(|l| (l.muscle.id.to_string(), l.origin, l.renamed))
            .collect();

        assert_eq!(
            listed,
            [
                ("biceps_brachii".to_owned(), Origin::Referential, true),
                ("brachialis_upper".to_owned(), Origin::Part, false),
                ("brachialis_lower".to_owned(), Origin::Part, false),
                ("coracobrachialis".to_owned(), Origin::Added, false),
            ]
        );
    }

    #[test]
    fn parts_follow_their_muscle_unless_the_catalog_or_the_user_says_otherwise() {
        let referential = referential();
        let hammer = profile(&[("brachialis", 1.0), ("forearm_flexors", 0.5)]);
        let curl = profile(&[("biceps_brachii", 1.0), ("brachialis", 0.5)]);
        let curl_details = profile(&[("brachialis_upper", 0.25), ("coracobrachialis", 0.25)]);

        assert_eq!(
            setup().apply(&referential, "HAMMER", &hammer, &Profile::new()),
            profile(&[("brachialis_upper", 1.0)]),
        );
        assert_eq!(
            setup().apply(&referential, "CURL", &curl, &curl_details),
            profile(&[
                ("biceps_brachii", 1.0),
                ("brachialis_upper", 0.25),
                ("brachialis_lower", 0.5),
                ("coracobrachialis", 0.25),
            ]),
        );
    }

    #[test]
    fn details_count_only_for_muscles_in_the_list() {
        let referential = referential();
        let curl = profile(&[("biceps_brachii", 1.0), ("brachialis", 0.5)]);
        let details = profile(&[("brachialis_upper", 0.25), ("coracobrachialis", 0.25)]);

        assert_eq!(
            MuscleSetup::default().apply(&referential, "CURL", &curl, &details),
            curl
        );
    }

    #[test]
    fn merges_take_the_busiest_muscle_and_can_be_hidden() {
        let referential = referential();
        let setup = MuscleSetup {
            merges: vec![Merge {
                id: "elbow-flexors".to_owned(),
                name: "Elbow flexors".to_owned(),
                muscles: vec!["biceps_brachii".to_owned(), "brachialis".to_owned()],
            }],
            ..MuscleSetup::default()
        };
        setup.validate(&referential).unwrap();
        let curl = profile(&[("biceps_brachii", 1.0), ("brachialis", 0.5)]);

        assert_eq!(
            setup.apply(&referential, "CURL", &curl, &Profile::new()),
            profile(&[("elbow-flexors", 1.0)])
        );
        let hidden = MuscleSetup {
            hidden: BTreeSet::from(["elbow-flexors".to_owned()]),
            ..setup
        };
        hidden.validate(&referential).unwrap();
        assert!(
            hidden
                .apply(&referential, "CURL", &curl, &Profile::new())
                .is_empty()
        );
    }

    #[test]
    fn only_the_referential_anatomy_can_be_used() {
        let referential = referential();
        let with = |change: fn(&mut MuscleSetup)| {
            let mut setup = setup();
            change(&mut setup);
            setup.validate(&referential)
        };

        assert_eq!(
            with(|s| {
                s.added.insert("my-own-muscle".to_owned());
            }),
            Err(SetupError::NotOptional("my-own-muscle".to_owned()))
        );
        assert_eq!(
            with(|s| {
                s.added.insert("brachialis".to_owned());
            }),
            Err(SetupError::NotOptional("brachialis".to_owned()))
        );
        assert_eq!(
            with(|s| {
                s.splits.insert("biceps_brachii".to_owned());
            }),
            Err(SetupError::NoParts("biceps_brachii".to_owned()))
        );
        assert_eq!(
            with(|s| s.merges.push(Merge {
                id: "arms".to_owned(),
                name: "Arms".to_owned(),
                muscles: vec!["brachialis".to_owned(), "biceps_brachii".to_owned()],
            })),
            Err(SetupError::Taken("brachialis".to_owned()))
        );
        assert_eq!(
            with(|s| {
                s.weights
                    .insert("biceps_brachii".to_owned(), BTreeMap::new());
            }),
            Err(SetupError::UnknownMuscle("biceps_brachii".to_owned()))
        );
        assert_eq!(
            with(|s| {
                s.names
                    .insert("brachialis_upper".to_owned(), " ".to_owned());
            }),
            Err(SetupError::BadName)
        );
        assert_eq!(
            with(|s| {
                s.hidden.insert("coracobrachialis_typo".to_owned());
            }),
            Err(SetupError::UnknownMuscle(
                "coracobrachialis_typo".to_owned()
            ))
        );
    }
}
