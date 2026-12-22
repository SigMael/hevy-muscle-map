//! Muscle ids retired from the referential, and how corrections saved with them read today.
//!
//! Users could once detail a muscle into its anatomical parts, or add muscles the list
//! leaves out. The list is the same for everyone now, so a part counts for its whole
//! muscle, and an added muscle no longer counts.

use std::collections::BTreeMap;

/// Each retired part, and the muscle it belongs to.
const PARTS: [(&str, &str); 12] = [
    ("chest_sternocostal", "chest_sternal"),
    ("chest_abdominal", "chest_sternal"),
    ("mid_traps_rhomboids", "mid_back"),
    ("lower_traps", "mid_back"),
    ("quads_vasti", "quadriceps"),
    ("quads_rectus_femoris", "quadriceps"),
    ("vastus_lateralis", "quadriceps"),
    ("vastus_medialis", "quadriceps"),
    ("adductor_magnus", "adductors"),
    ("adductors_longus_brevis", "adductors"),
    ("gastrocnemius_medial", "gastrocnemius"),
    ("gastrocnemius_lateral", "gastrocnemius"),
];
const REMOVED: [&str; 3] = ["serratus_anterior", "teres_major", "infraspinatus"];

/// Muscles and weights a user gave one exercise, saved with retired ids. A muscle counts as
/// much as the busiest of its parts, so a set is never counted twice.
pub fn upgrade_muscles(muscles: &mut BTreeMap<String, f64>) {
    for (id, weight) in std::mem::take(muscles) {
        if REMOVED.contains(&id.as_str()) {
            continue;
        }
        let whole = PARTS.iter().find(|(part, _)| *part == id);
        let id = whole.map_or(id, |(_, whole)| (*whole).to_owned());
        let current = muscles.entry(id).or_insert(weight);
        *current = current.max(weight);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{MuscleId, Referential};

    const REFERENTIAL: &str = include_str!("../../../data/muscles.toml");

    fn upgraded(entries: &[(&str, f64)]) -> BTreeMap<String, f64> {
        let mut muscles = muscles(entries);
        upgrade_muscles(&mut muscles);
        muscles
    }

    fn muscles(entries: &[(&str, f64)]) -> BTreeMap<String, f64> {
        entries.iter().map(|(id, w)| (id.to_string(), *w)).collect()
    }

    #[test]
    fn a_muscle_counts_as_much_as_the_busiest_of_its_parts() {
        assert_eq!(
            upgraded(&[
                ("quads_vasti", 0.25),
                ("quads_rectus_femoris", 0.75),
                ("glute_max", 0.5)
            ]),
            muscles(&[("quadriceps", 0.75), ("glute_max", 0.5)])
        );
        assert_eq!(
            upgraded(&[("mid_back", 1.0), ("lower_traps", 0.5)]),
            muscles(&[("mid_back", 1.0)])
        );
    }

    #[test]
    fn a_muscle_no_longer_in_the_list_does_not_count() {
        assert_eq!(
            upgraded(&[("lats", 1.0), ("teres_major", 0.5)]),
            muscles(&[("lats", 1.0)])
        );
    }

    #[test]
    fn retired_ids_are_gone_from_the_referential_and_their_muscles_are_not() {
        let referential = Referential::from_toml(REFERENTIAL).unwrap();
        let listed = |id: &str| referential.contains(&MuscleId::new(id));

        for (part, whole) in PARTS {
            assert!(!listed(part) && listed(whole), "{part} in {whole}");
        }
        assert!(REMOVED.iter().all(|id| !listed(id)));
    }
}
