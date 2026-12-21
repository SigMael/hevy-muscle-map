//! Muscle ids retired from the referential, and how data saved with them reads today.
//!
//! The quadriceps used to be two muscles of the default list: the vasti and the rectus
//! femoris. It is one muscle now, whose parts are the outer quad, the teardrop and the
//! rectus femoris, so a user who wants them apart details it like any other muscle.

use std::collections::BTreeMap;

use crate::MuscleSetup;

const VASTI: &str = "quads_vasti";
const RECTUS_FEMORIS: &str = "quads_rectus_femoris";
const QUADRICEPS: &str = "quadriceps";
const VASTI_PARTS: [&str; 2] = ["vastus_lateralis", "vastus_medialis"];

/// Muscles and weights a user gave one exercise, saved with retired ids. The quadriceps
/// counts as the busier of its two old halves; the rectus femoris keeps its own weight,
/// now as a part, and so do the vasti when the rectus femoris was the busier.
pub fn upgrade_muscles(muscles: &mut BTreeMap<String, f64>) {
    let Some(vasti) = muscles.remove(VASTI) else {
        return;
    };
    let rectus_femoris = muscles.get(RECTUS_FEMORIS).copied().unwrap_or(0.0);
    if rectus_femoris > vasti {
        for part in VASTI_PARTS {
            muscles.insert(part.to_owned(), vasti);
        }
    }
    let quadriceps = muscles.entry(QUADRICEPS.to_owned()).or_insert(0.0);
    *quadriceps = quadriceps.max(vasti).max(rectus_femoris);
}

/// A muscle list saved with retired ids. Detailing the vasti now details the quadriceps,
/// which shows the rectus femoris next to the outer quad and the teardrop as before; a
/// merge of the two halves is the quadriceps itself, and goes; hiding the vasti hides the
/// quadriceps. A list that was valid stays valid.
pub fn upgrade_setup(setup: &mut MuscleSetup) {
    let retired = |id: &str| id == VASTI || id == RECTUS_FEMORIS;
    if setup.splits.remove(VASTI) {
        setup.splits.insert(QUADRICEPS.to_owned());
    }
    setup
        .merges
        .retain(|merge| !merge.muscles.iter().all(|id| retired(id)));
    // A muscle is split or in one merge at most.
    let mut taken = setup.splits.contains(QUADRICEPS);
    for merge in &mut setup.merges {
        if merge.muscles.iter().any(|id| retired(id)) {
            merge.muscles.retain(|id| !retired(id));
            if !taken {
                merge.muscles.push(QUADRICEPS.to_owned());
                taken = true;
            }
        }
    }
    setup.merges.retain(|merge| merge.muscles.len() >= 2);
    if setup.hidden.remove(VASTI) {
        setup.hidden.insert(QUADRICEPS.to_owned());
    }
    setup.hidden.remove(RECTUS_FEMORIS);
    setup.names.retain(|id, _| !retired(id));
    setup.weights.retain(|id, _| !retired(id));
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use super::*;
    use crate::{Merge, Referential};

    const REFERENTIAL: &str = include_str!("../../../data/muscles.toml");

    fn muscles(entries: &[(&str, f64)]) -> BTreeMap<String, f64> {
        entries.iter().map(|(id, w)| (id.to_string(), *w)).collect()
    }

    #[test]
    fn the_quadriceps_counts_as_the_busier_half_and_the_rectus_femoris_keeps_its_weight() {
        let mut squat = muscles(&[("quads_vasti", 1.0), ("quads_rectus_femoris", 0.25)]);
        let mut kick = muscles(&[("quads_vasti", 0.25), ("quads_rectus_femoris", 0.75)]);
        let mut today = muscles(&[("quadriceps", 1.0), ("quads_rectus_femoris", 0.5)]);

        upgrade_muscles(&mut squat);
        upgrade_muscles(&mut kick);
        upgrade_muscles(&mut today);

        assert_eq!(
            squat,
            muscles(&[("quadriceps", 1.0), ("quads_rectus_femoris", 0.25)])
        );
        assert_eq!(
            kick,
            muscles(&[
                ("quadriceps", 0.75),
                ("quads_rectus_femoris", 0.75),
                ("vastus_lateralis", 0.25),
                ("vastus_medialis", 0.25),
            ])
        );
        assert_eq!(
            today,
            muscles(&[("quadriceps", 1.0), ("quads_rectus_femoris", 0.5)])
        );
    }

    #[test]
    fn a_list_saved_with_the_two_halves_still_reads() {
        let referential = Referential::from_toml(REFERENTIAL).unwrap();
        let merge = |id: &str, members: &[&str]| Merge {
            id: id.to_owned(),
            name: "Mine".to_owned(),
            muscles: members.iter().map(|m| m.to_string()).collect(),
        };
        let mut detailed = MuscleSetup {
            splits: BTreeSet::from(["quads_vasti".to_owned()]),
            merges: vec![merge("thigh", &["quads_rectus_femoris", "hip_flexors"])],
            names: BTreeMap::from([("quads_rectus_femoris".to_owned(), "RF".to_owned())]),
            weights: BTreeMap::from([(
                "vastus_medialis".to_owned(),
                BTreeMap::from([("SQUAT".to_owned(), 0.5)]),
            )]),
            ..MuscleSetup::default()
        };
        let mut merged = MuscleSetup {
            merges: vec![merge("quads", &["quads_vasti", "quads_rectus_femoris"])],
            hidden: BTreeSet::from(["quads_vasti".to_owned()]),
            ..MuscleSetup::default()
        };
        let mut legs = MuscleSetup {
            merges: vec![merge("legs", &["quads_vasti", "hamstrings"])],
            hidden: BTreeSet::from(["quads_rectus_femoris".to_owned(), "neck".to_owned()]),
            ..MuscleSetup::default()
        };

        upgrade_setup(&mut detailed);
        upgrade_setup(&mut merged);
        upgrade_setup(&mut legs);

        detailed.validate(&referential).unwrap();
        assert_eq!(detailed.splits, BTreeSet::from(["quadriceps".to_owned()]));
        assert!(
            detailed.merges.is_empty(),
            "the quadriceps is already split"
        );
        assert!(detailed.names.is_empty());
        assert_eq!(detailed.weights.len(), 1, "the teardrop is still a part");
        merged.validate(&referential).unwrap();
        assert!(
            merged.merges.is_empty(),
            "the two halves merged are the quadriceps"
        );
        assert_eq!(merged.hidden, BTreeSet::from(["quadriceps".to_owned()]));
        legs.validate(&referential).unwrap();
        assert_eq!(legs.merges, [merge("legs", &["hamstrings", "quadriceps"])]);
        assert_eq!(legs.hidden, BTreeSet::from(["neck".to_owned()]));
    }
}
