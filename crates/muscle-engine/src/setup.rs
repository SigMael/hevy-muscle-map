//! The user's own muscle list, on top of the referential: muscles they add, split, merge,
//! hide or rename. The setup turns any exercise profile written with the referential's
//! muscles into one written with the user's, so every count follows their list.
//!
//! - **Added** muscles get sets only from the exercises the user says work them.
//! - A **split** muscle gives way to its parts; each part is worked like the original by
//!   every exercise, unless the user set a weight for that exercise.
//! - **Merged** muscles become one, worked as much as the busiest of them.
//! - **Hidden** muscles are left out; **renamed** ones keep their counts.

use std::collections::{BTreeMap, BTreeSet, HashSet};

use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::{Muscle, MuscleId, Profile, Referential};

pub const MAX_ADDED: usize = 24;
pub const MAX_PARTS: usize = 4;
const MAX_NAME: usize = 40;
const REGIONS: [&str; 7] = ["chest", "shoulders", "arms", "back", "core", "legs", "neck"];

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct MuscleSetup {
    #[serde(default)]
    pub added: Vec<AddedMuscle>,
    #[serde(default)]
    pub splits: Vec<Split>,
    #[serde(default)]
    pub merges: Vec<Merge>,
    /// Ids of muscles left out: from the referential or the user's own.
    #[serde(default)]
    pub hidden: BTreeSet<String>,
    /// New names for muscles of the referential.
    #[serde(default)]
    pub names: BTreeMap<String, String>,
}

/// Where a muscle is drawn on the 3D figure, in its coordinates (metres, right side).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Placement {
    pub at: [f64; 3],
    pub radius: f64,
    /// Drawn on both sides of the body, mirrored.
    #[serde(default = "yes")]
    pub both_sides: bool,
}

fn yes() -> bool {
    true
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AddedMuscle {
    pub id: String,
    pub name: String,
    pub region: String,
    /// The Hevy group it would be counted under, for the comparison with Hevy.
    pub hevy_group: String,
    pub place: Placement,
    /// Its weight in one set of each exercise that works it, by template id.
    #[serde(default)]
    pub exercises: BTreeMap<String, f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Split {
    /// The referential's muscle being split.
    pub muscle: String,
    pub parts: Vec<Part>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Part {
    pub id: String,
    pub name: String,
    /// The point of the figure the part grows from: the original muscle's area goes to the
    /// nearest part.
    pub seed: [f64; 3],
    /// Weights that differ from the original muscle's, by template id; 0 for an exercise
    /// that does not work this part.
    #[serde(default)]
    pub exercises: BTreeMap<String, f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Merge {
    pub id: String,
    pub name: String,
    /// Muscles of the referential, at least two.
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
    /// Renamed by the user (referential muscles only).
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
    #[error("`{0}` is not a muscle")]
    UnknownMuscle(String),
    #[error("`{0}` is already split or merged")]
    Taken(String),
    #[error("a split needs 2 to 4 parts")]
    PartCount,
    #[error("a merge needs at least 2 muscles")]
    MergeCount,
    #[error("too many added muscles (at most 24)")]
    TooMany,
    #[error("`{0}` is not a body region")]
    BadRegion(String),
    #[error("weights go from 0 to 1")]
    BadWeight,
    #[error("a placement is off the figure")]
    BadPlacement,
}

impl MuscleSetup {
    pub fn is_empty(&self) -> bool {
        self == &Self::default()
    }

    /// Checks the setup against the referential it builds on.
    pub fn validate(&self, base: &Referential) -> Result<(), SetupError> {
        let mut ids = HashSet::new();
        let mut new_id = |id: &str| -> Result<(), SetupError> {
            let valid = !id.is_empty()
                && id.len() <= 48
                && id
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_');
            if !valid {
                return Err(SetupError::BadId(id.to_owned()));
            }
            if base.contains(&MuscleId::new(id)) || !ids.insert(id.to_owned()) {
                return Err(SetupError::DuplicateId(id.to_owned()));
            }
            Ok(())
        };
        let name = |name: &str| {
            let length = name.trim().chars().count();
            if (1..=MAX_NAME).contains(&length) {
                Ok(())
            } else {
                Err(SetupError::BadName)
            }
        };
        let weights = |exercises: &BTreeMap<String, f64>, zero_allowed: bool| {
            let fine = exercises
                .values()
                .all(|&w| (zero_allowed && w == 0.0) || (w > 0.0 && w <= 1.0));
            if fine {
                Ok(())
            } else {
                Err(SetupError::BadWeight)
            }
        };
        let base_muscle = |id: &str| {
            if base.contains(&MuscleId::new(id)) {
                Ok(())
            } else {
                Err(SetupError::UnknownMuscle(id.to_owned()))
            }
        };

        if self.added.len() > MAX_ADDED {
            return Err(SetupError::TooMany);
        }
        for added in &self.added {
            new_id(&added.id)?;
            name(&added.name)?;
            if !REGIONS.contains(&added.region.as_str()) {
                return Err(SetupError::BadRegion(added.region.clone()));
            }
            if added.hevy_group.is_empty() || added.hevy_group.len() > 30 {
                return Err(SetupError::BadName);
            }
            placement(&added.place)?;
            weights(&added.exercises, false)?;
        }
        let mut taken = HashSet::new();
        for split in &self.splits {
            base_muscle(&split.muscle)?;
            if !taken.insert(split.muscle.as_str()) {
                return Err(SetupError::Taken(split.muscle.clone()));
            }
            if !(2..=MAX_PARTS).contains(&split.parts.len()) {
                return Err(SetupError::PartCount);
            }
            for part in &split.parts {
                new_id(&part.id)?;
                name(&part.name)?;
                point(&part.seed)?;
                weights(&part.exercises, true)?;
            }
        }
        for merge in &self.merges {
            new_id(&merge.id)?;
            name(&merge.name)?;
            if merge.muscles.len() < 2 {
                return Err(SetupError::MergeCount);
            }
            for muscle in &merge.muscles {
                base_muscle(muscle)?;
                if !taken.insert(muscle.as_str()) {
                    return Err(SetupError::Taken(muscle.clone()));
                }
            }
        }
        for id in self.hidden.iter().chain(self.names.keys()) {
            if !ids.contains(id) && !base.contains(&MuscleId::new(id.as_str())) {
                return Err(SetupError::UnknownMuscle(id.clone()));
            }
        }
        for renamed in self.names.values() {
            name(renamed)?;
        }
        Ok(())
    }

    /// Every muscle a profile may name under this setup: the referential's and the user's,
    /// hidden or not. Corrections are checked against it.
    pub fn known(&self, base: &Referential) -> Referential {
        let mut muscles: Vec<Muscle> = base.muscles().to_vec();
        muscles.extend(
            self.own_muscles(base)
                .into_iter()
                .map(|listed| listed.muscle),
        );
        Referential::from_muscles(muscles).expect("ids checked by validate")
    }

    /// The user's list, in display order: split muscles give way to their parts, merged ones
    /// to their merge, added ones follow the last muscle of their region; hidden ones are
    /// left out.
    pub fn listed(&self, base: &Referential) -> Vec<ListedMuscle> {
        let split_parts: BTreeMap<&str, &Split> =
            self.splits.iter().map(|s| (s.muscle.as_str(), s)).collect();
        let merged_into: BTreeMap<&str, &Merge> = self
            .merges
            .iter()
            .flat_map(|m| m.muscles.iter().map(move |id| (id.as_str(), m)))
            .collect();
        let own: BTreeMap<String, ListedMuscle> = self
            .own_muscles(base)
            .into_iter()
            .map(|listed| (listed.muscle.id.to_string(), listed))
            .collect();

        let mut list = Vec::new();
        let mut placed_merges = HashSet::new();
        for muscle in base.muscles() {
            let id = muscle.id.as_str();
            if let Some(split) = split_parts.get(id) {
                list.extend(split.parts.iter().map(|p| own[&p.id].clone()));
            } else if let Some(merge) = merged_into.get(id) {
                if placed_merges.insert(merge.id.as_str()) {
                    list.push(own[&merge.id].clone());
                }
            } else {
                let mut muscle = muscle.clone();
                let renamed = self.names.get(id).cloned();
                if let Some(name) = &renamed {
                    muscle.name = name.clone();
                    muscle.name_fr = name.clone();
                    muscle.short = Some(name.clone());
                    muscle.short_fr = Some(name.clone());
                }
                list.push(ListedMuscle {
                    muscle,
                    origin: Origin::Referential,
                    renamed: renamed.is_some(),
                });
            }
        }
        for added in &self.added {
            let entry = own[&added.id].clone();
            let after = list
                .iter()
                .rposition(|l| l.muscle.region == added.region)
                .map_or(list.len(), |i| i + 1);
            list.insert(after, entry);
        }
        list.retain(|l| !self.hidden.contains(l.muscle.id.as_str()));
        list
    }

    /// An exercise profile in the user's muscles: `profile` names the referential's muscles
    /// (and possibly the user's own, from a correction).
    pub fn apply(&self, template_id: &str, profile: &Profile) -> Profile {
        let mut result = profile.clone();
        for split in &self.splits {
            let original = result.remove(&MuscleId::new(split.muscle.as_str()));
            for part in &split.parts {
                let weight = part.exercises.get(template_id).copied().or(original);
                if let Some(weight) = weight.filter(|&w| w > 0.0) {
                    raise(&mut result, &part.id, weight);
                }
            }
        }
        for merge in &self.merges {
            let busiest = merge
                .muscles
                .iter()
                .filter_map(|id| result.remove(&MuscleId::new(id.as_str())))
                .fold(None, |max: Option<f64>, w| {
                    Some(max.map_or(w, |m| m.max(w)))
                });
            if let Some(weight) = busiest {
                raise(&mut result, &merge.id, weight);
            }
        }
        for added in &self.added {
            if let Some(&weight) = added.exercises.get(template_id) {
                raise(&mut result, &added.id, weight);
            }
        }
        result.retain(|id, _| !self.hidden.contains(id.as_str()));
        result
    }

    /// The user's own muscles (added, parts, merges) with what they inherit.
    fn own_muscles(&self, base: &Referential) -> Vec<ListedMuscle> {
        let named = |id: &str, name: &str, region: &str, hevy_group: &str, origin| ListedMuscle {
            muscle: Muscle {
                id: MuscleId::new(id),
                name: name.trim().to_owned(),
                name_fr: name.trim().to_owned(),
                short: None,
                short_fr: None,
                region: region.to_owned(),
                hevy_group: hevy_group.to_owned(),
            },
            origin,
            renamed: false,
        };
        let mut own = Vec::new();
        for added in &self.added {
            own.push(named(
                &added.id,
                &added.name,
                &added.region,
                &added.hevy_group,
                Origin::Added,
            ));
        }
        for split in &self.splits {
            if let Some(original) = base.get(&MuscleId::new(split.muscle.as_str())) {
                for part in &split.parts {
                    own.push(named(
                        &part.id,
                        &part.name,
                        &original.region,
                        &original.hevy_group,
                        Origin::Part,
                    ));
                }
            }
        }
        for merge in &self.merges {
            if let Some(first) = merge
                .muscles
                .first()
                .and_then(|id| base.get(&MuscleId::new(id.as_str())))
            {
                own.push(named(
                    &merge.id,
                    &merge.name,
                    &first.region,
                    &first.hevy_group,
                    Origin::Merged,
                ));
            }
        }
        own
    }
}

fn raise(profile: &mut Profile, id: &str, weight: f64) {
    let entry = profile.entry(MuscleId::new(id)).or_insert(0.0);
    *entry = entry.max(weight);
}

/// Points on the figure: within its bounding box, with some room.
fn point(at: &[f64; 3]) -> Result<(), SetupError> {
    let inside = at.iter().all(|c| c.is_finite())
        && (-0.5..=0.5).contains(&at[0])
        && (-0.1..=2.0).contains(&at[1])
        && (-0.4..=0.5).contains(&at[2]);
    if inside {
        Ok(())
    } else {
        Err(SetupError::BadPlacement)
    }
}

fn placement(place: &Placement) -> Result<(), SetupError> {
    point(&place.at)?;
    if (0.015..=0.25).contains(&place.radius) {
        Ok(())
    } else {
        Err(SetupError::BadPlacement)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::tests::referential;

    fn profile(entries: &[(&str, f64)]) -> Profile {
        entries
            .iter()
            .map(|(muscle, weight)| (MuscleId::new(*muscle), *weight))
            .collect()
    }

    fn setup() -> MuscleSetup {
        MuscleSetup {
            added: vec![AddedMuscle {
                id: "serratus".to_owned(),
                name: "Serratus anterior".to_owned(),
                region: "chest".to_owned(),
                hevy_group: "chest".to_owned(),
                place: Placement {
                    at: [-0.14, 1.2, 0.08],
                    radius: 0.05,
                    both_sides: true,
                },
                exercises: BTreeMap::from([("PUSH".to_owned(), 0.5)]),
            }],
            splits: vec![Split {
                muscle: "brachialis".to_owned(),
                parts: vec![
                    Part {
                        id: "brachialis-upper".to_owned(),
                        name: "Upper brachialis".to_owned(),
                        seed: [-0.2, 1.2, 0.03],
                        exercises: BTreeMap::new(),
                    },
                    Part {
                        id: "brachialis-lower".to_owned(),
                        name: "Lower brachialis".to_owned(),
                        seed: [-0.22, 1.15, 0.03],
                        exercises: BTreeMap::from([("HAMMER".to_owned(), 0.0)]),
                    },
                ],
            }],
            merges: vec![],
            hidden: BTreeSet::from(["forearm_flexors".to_owned()]),
            names: BTreeMap::from([("biceps_brachii".to_owned(), "Biceps".to_owned())]),
        }
    }

    #[test]
    fn a_split_muscle_passes_its_weight_to_its_parts_unless_told_otherwise() {
        let applied = setup().apply(
            "HAMMER",
            &profile(&[
                ("brachialis", 1.0),
                ("biceps_brachii", 0.5),
                ("forearm_flexors", 0.25),
            ]),
        );

        assert_eq!(
            applied,
            profile(&[("biceps_brachii", 0.5), ("brachialis-upper", 1.0)])
        );
    }

    #[test]
    fn an_added_muscle_counts_only_for_the_exercises_said_to_work_it() {
        let setup = setup();

        assert_eq!(
            setup.apply("PUSH", &profile(&[("biceps_brachii", 0.25)])),
            profile(&[("biceps_brachii", 0.25), ("serratus", 0.5)])
        );
        assert_eq!(setup.apply("OTHER", &profile(&[])), profile(&[]));
    }

    #[test]
    fn merged_muscles_count_as_the_busiest_of_them() {
        let setup = MuscleSetup {
            merges: vec![Merge {
                id: "arm-flexors".to_owned(),
                name: "Elbow flexors".to_owned(),
                muscles: vec!["biceps_brachii".to_owned(), "brachialis".to_owned()],
            }],
            ..Default::default()
        };

        assert_eq!(
            setup.apply(
                "X",
                &profile(&[("biceps_brachii", 0.5), ("brachialis", 1.0)])
            ),
            profile(&[("arm-flexors", 1.0)])
        );
        assert!(setup.validate(&referential()).is_ok());
    }

    #[test]
    fn the_list_follows_the_setup_in_the_referentials_order() {
        let listed: Vec<_> = setup()
            .listed(&referential())
            .into_iter()
            .map(|l| (l.muscle.id.to_string(), l.muscle.name, l.origin))
            .collect();

        assert_eq!(
            listed,
            [
                (
                    "biceps_brachii".to_owned(),
                    "Biceps".to_owned(),
                    Origin::Referential
                ),
                (
                    "brachialis-upper".to_owned(),
                    "Upper brachialis".to_owned(),
                    Origin::Part
                ),
                (
                    "brachialis-lower".to_owned(),
                    "Lower brachialis".to_owned(),
                    Origin::Part
                ),
                (
                    "serratus".to_owned(),
                    "Serratus anterior".to_owned(),
                    Origin::Added
                ),
            ]
        );
    }

    #[test]
    fn rejects_what_would_not_add_up() {
        let base = referential();
        assert_eq!(setup().validate(&base), Ok(()));

        let mut twice = setup();
        twice.added[0].id = "brachialis-upper".to_owned();
        assert_eq!(
            twice.validate(&base),
            Err(SetupError::DuplicateId("brachialis-upper".to_owned()))
        );

        let mut clash = setup();
        clash.added[0].id = "brachialis".to_owned();
        assert_eq!(
            clash.validate(&base),
            Err(SetupError::DuplicateId("brachialis".to_owned()))
        );

        let mut lonely = setup();
        lonely.splits[0].parts.truncate(1);
        assert_eq!(lonely.validate(&base), Err(SetupError::PartCount));

        let mut unknown = setup();
        unknown.splits[0].muscle = "calves".to_owned();
        assert_eq!(
            unknown.validate(&base),
            Err(SetupError::UnknownMuscle("calves".to_owned()))
        );

        let mut heavy = setup();
        heavy.added[0].exercises.insert("X".to_owned(), 1.5);
        assert_eq!(heavy.validate(&base), Err(SetupError::BadWeight));

        let mut nameless = setup();
        nameless.added[0].name = "  ".to_owned();
        assert_eq!(nameless.validate(&base), Err(SetupError::BadName));

        let mut away = setup();
        away.added[0].place.at = [3.0, 1.0, 0.0];
        assert_eq!(away.validate(&base), Err(SetupError::BadPlacement));
    }
}
