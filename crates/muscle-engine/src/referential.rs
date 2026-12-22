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
}

/// The muscles we track, in display order.
#[derive(Debug, Clone)]
pub struct Referential {
    muscles: Vec<Muscle>,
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
        Ok(Self { muscles, positions })
    }

    pub fn muscles(&self) -> &[Muscle] {
        &self.muscles
    }

    pub fn get(&self, id: &MuscleId) -> Option<&Muscle> {
        self.positions
            .get(id)
            .map(|&position| &self.muscles[position])
    }

    pub fn contains(&self, id: &MuscleId) -> bool {
        self.positions.contains_key(id)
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
}
