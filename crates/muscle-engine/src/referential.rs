use std::collections::HashMap;
use std::fmt;

use serde::{Deserialize, Serialize};

use crate::DataError;

/// Identifier of a muscle in the referential, such as `brachialis`.
#[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(transparent)]
pub struct MuscleId(String);

impl MuscleId {
    pub fn new(id: impl Into<String>) -> Self {
        Self(id.into())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl fmt::Display for MuscleId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct Muscle {
    pub id: MuscleId,
    pub name: String,
    pub name_fr: String,
    /// A shorter name for lists, when the full one is long.
    #[serde(default)]
    pub short: Option<String>,
    #[serde(default)]
    pub short_fr: Option<String>,
    /// Body region used to group muscles on screen (`chest`, `arms`, `legs`...).
    pub region: String,
    /// The Hevy muscle group this muscle is counted under in Hevy.
    pub hevy_group: String,
    /// Not in the default list: a user adds it to theirs.
    #[serde(default)]
    pub optional: bool,
    /// An anatomical part of a muscle of the default list, shown when a user details it.
    #[serde(default)]
    pub part_of: Option<MuscleId>,
    /// Why a lifter would want it in their list (optional muscles).
    #[serde(default)]
    pub why: Option<String>,
    #[serde(default)]
    pub why_fr: Option<String>,
}

impl Muscle {
    /// In the default list: neither optional nor a part.
    pub fn is_default(&self) -> bool {
        !self.optional && self.part_of.is_none()
    }
}

/// The muscles we know, in display order: the default list, the optional muscles a user can
/// add, and the anatomical parts a muscle of the default list can be detailed into.
#[derive(Debug, Clone)]
pub struct Referential {
    all: Vec<Muscle>,
    default: Vec<Muscle>,
    positions: HashMap<MuscleId, usize>,
}

#[derive(Deserialize)]
struct RawReferential {
    muscle: Vec<Muscle>,
}

impl Referential {
    pub fn from_toml(source: &str) -> Result<Self, DataError> {
        let raw: RawReferential = toml::from_str(source)?;
        Self::from_muscles(raw.muscle)
    }

    pub fn from_muscles(muscles: Vec<Muscle>) -> Result<Self, DataError> {
        let mut positions = HashMap::with_capacity(muscles.len());
        for (position, muscle) in muscles.iter().enumerate() {
            if positions.insert(muscle.id.clone(), position).is_some() {
                return Err(DataError::DuplicateMuscle(muscle.id.to_string()));
            }
        }
        for muscle in &muscles {
            if let Some(whole) = &muscle.part_of {
                let fits = positions.get(whole).map(|&i| &muscles[i]).is_some_and(|w| {
                    w.is_default() && w.region == muscle.region && !muscle.optional
                });
                if !fits {
                    return Err(DataError::BadPart(muscle.id.to_string()));
                }
            }
        }
        let default = muscles.iter().filter(|m| m.is_default()).cloned().collect();
        Ok(Self {
            all: muscles,
            default,
            positions,
        })
    }

    /// The default list: what everyone sees before shaping their own.
    pub fn muscles(&self) -> &[Muscle] {
        &self.default
    }

    /// Every muscle, optional ones and parts included.
    pub fn all(&self) -> &[Muscle] {
        &self.all
    }

    /// The muscles a user can add to their list.
    pub fn optional(&self) -> impl Iterator<Item = &Muscle> {
        self.all.iter().filter(|m| m.optional)
    }

    /// The anatomical parts of a muscle of the default list, if it can be detailed.
    pub fn parts_of<'a>(&'a self, whole: &'a str) -> impl Iterator<Item = &'a Muscle> + 'a {
        self.all
            .iter()
            .filter(move |m| m.part_of.as_ref().is_some_and(|w| w.as_str() == whole))
    }

    pub fn get(&self, id: &MuscleId) -> Option<&Muscle> {
        self.positions.get(id).map(|&position| &self.all[position])
    }

    pub fn contains(&self, id: &MuscleId) -> bool {
        self.positions.contains_key(id)
    }

    /// Optional muscles and parts: counted only for users who have them in their list.
    pub fn is_detail(&self, id: &MuscleId) -> bool {
        self.get(id).is_some_and(|m| !m.is_default())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const TWO_MUSCLES: &str = r#"
        [[muscle]]
        id = "brachialis"
        name = "Brachialis"
        name_fr = "Brachial"
        region = "arms"
        hevy_group = "biceps"

        [[muscle]]
        id = "lats"
        name = "Lats"
        name_fr = "Grand dorsal"
        region = "back"
        hevy_group = "lats"
    "#;

    #[test]
    fn keeps_display_order_and_finds_muscles_by_id() {
        let referential = Referential::from_toml(TWO_MUSCLES).unwrap();

        let ids: Vec<_> = referential
            .muscles()
            .iter()
            .map(|m| m.id.as_str())
            .collect();
        assert_eq!(ids, ["brachialis", "lats"]);
        assert_eq!(
            referential.get(&MuscleId::new("lats")).unwrap().hevy_group,
            "lats"
        );
        assert!(!referential.contains(&MuscleId::new("biceps")));
    }

    #[test]
    fn rejects_a_muscle_defined_twice() {
        let lats_twice = format!(
            "{TWO_MUSCLES}\n[[muscle]]\nid = \"lats\"\nname = \"Lats\"\nname_fr = \"Dorsal\"\nregion = \"back\"\nhevy_group = \"lats\"\n"
        );

        let error = Referential::from_toml(&lats_twice).unwrap_err();

        assert!(matches!(error, DataError::DuplicateMuscle(id) if id == "lats"));
    }

    #[test]
    fn keeps_optional_muscles_and_parts_out_of_the_default_list() {
        let source = format!(
            "{TWO_MUSCLES}
[[muscle]]
id = \"teres_major\"
name = \"Teres major\"
name_fr = \"Grand rond\"
region = \"back\"
hevy_group = \"lats\"
optional = true

[[muscle]]
id = \"upper_lats\"
name = \"Upper lats\"
name_fr = \"Haut du dorsal\"
region = \"back\"
hevy_group = \"lats\"
part_of = \"lats\"
"
        );
        let referential = Referential::from_toml(&source).unwrap();

        let ids = |muscles: &[Muscle]| muscles.iter().map(|m| m.id.to_string()).collect::<Vec<_>>();
        assert_eq!(ids(referential.muscles()), ["brachialis", "lats"]);
        assert_eq!(referential.all().len(), 4);
        assert_eq!(referential.optional().count(), 1);
        assert_eq!(referential.parts_of("lats").count(), 1);
        assert!(referential.is_detail(&MuscleId::new("upper_lats")));
        assert!(!referential.is_detail(&MuscleId::new("lats")));

        let orphan = source.replace("part_of = \"lats\"", "part_of = \"traps\"");
        assert!(matches!(
            Referential::from_toml(&orphan).unwrap_err(),
            DataError::BadPart(id) if id == "upper_lats"
        ));
    }
}
