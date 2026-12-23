//! Muscle ids retired from the referential, and how corrections saved with them read today.
//!
//! Users could once detail a muscle into its anatomical parts, or add muscles the list
//! left out. The list is the same for everyone now: a part no longer listed counts for its
//! whole muscle, and the mid back, once a single muscle, for each of those it is made of.
//! The rhomboids are back with the mid traps: nearly every exercise counts the same for both.

use std::collections::BTreeMap;

/// Each retired muscle, and those it counts for now.
const RETIRED: [(&str, &[&str]); 14] = [
    ("chest_sternocostal", &["chest_sternal"]),
    ("chest_abdominal", &["chest_sternal"]),
    ("mid_back", &["mid_traps", "lower_traps"]),
    ("mid_traps_rhomboids", &["mid_traps"]),
    ("rhomboids", &["mid_traps"]),
    ("quads_vasti", &["quadriceps"]),
    ("quads_rectus_femoris", &["quadriceps"]),
    ("vastus_lateralis", &["quadriceps"]),
    ("vastus_medialis", &["quadriceps"]),
    ("adductor_magnus", &["adductors"]),
    ("adductors_longus_brevis", &["adductors"]),
    ("gastrocnemius_medial", &["gastrocnemius"]),
    ("gastrocnemius_lateral", &["gastrocnemius"]),
    ("serratus_anterior", &[]),
];

/// Muscles and weights a user gave one exercise, saved with retired ids. A muscle keeps the
/// weight it was given itself, or else counts as much as the busiest of its parts, so a set
/// is never counted twice.
pub fn upgrade_muscles(muscles: &mut BTreeMap<String, f64>) {
    let (retired, mut kept): (BTreeMap<_, _>, BTreeMap<_, _>) = std::mem::take(muscles)
        .into_iter()
        .partition(|(id, _)| replacements(id).is_some());
    let mut upgraded: BTreeMap<String, f64> = BTreeMap::new();
    for (id, weight) in &retired {
        for replacement in replacements(id).unwrap_or_default() {
            let current = upgraded.entry((*replacement).to_owned()).or_insert(*weight);
            *current = current.max(*weight);
        }
    }
    upgraded.append(&mut kept);
    *muscles = upgraded;
}

/// What a user wants of each muscle, saved with retired ids: a muscle takes what was said of
/// one it replaces, unless it has its own.
pub fn upgrade_categories<T: Copy>(categories: &mut BTreeMap<String, T>) {
    for (id, category) in std::mem::take(categories) {
        match replacements(&id) {
            Some(replacements) => {
                for replacement in replacements {
                    categories
                        .entry((*replacement).to_owned())
                        .or_insert(category);
                }
            }
            None => {
                categories.insert(id, category);
            }
        }
    }
}

fn replacements(id: &str) -> Option<&'static [&'static str]> {
    RETIRED
        .iter()
        .find(|(retired, _)| *retired == id)
        .map(|(_, replacements)| *replacements)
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
    }

    #[test]
    fn the_mid_back_counts_for_each_of_its_muscles_unless_one_was_set_apart() {
        assert_eq!(
            upgraded(&[("mid_back", 1.0), ("lower_traps", 0.5)]),
            muscles(&[("mid_traps", 1.0), ("lower_traps", 0.5)])
        );
    }

    #[test]
    fn a_muscle_takes_the_category_of_one_it_replaces_unless_it_has_its_own() {
        let categories = |entries: &[(&str, char)]| -> BTreeMap<String, char> {
            entries.iter().map(|(id, c)| (id.to_string(), *c)).collect()
        };
        let upgraded = |entries| {
            let mut categories = categories(entries);
            upgrade_categories(&mut categories);
            categories
        };

        assert_eq!(
            upgraded(&[("rhomboids", 'a'), ("lats", 'b')]),
            categories(&[("mid_traps", 'a'), ("lats", 'b')])
        );
        assert_eq!(
            upgraded(&[("mid_back", 'a'), ("mid_traps", 'b')]),
            categories(&[("mid_traps", 'b'), ("lower_traps", 'a')])
        );
    }

    #[test]
    fn a_muscle_no_longer_in_the_list_does_not_count() {
        assert_eq!(
            upgraded(&[("chest_sternal", 1.0), ("serratus_anterior", 0.5)]),
            muscles(&[("chest_sternal", 1.0)])
        );
    }

    #[test]
    fn retired_ids_are_gone_from_the_referential_and_their_muscles_are_not() {
        let referential = Referential::from_toml(REFERENTIAL).unwrap();
        let listed = |id: &str| referential.contains(&MuscleId::new(id));

        for (retired, replacements) in RETIRED {
            assert!(!listed(retired), "{retired}");
            assert!(replacements.iter().all(|id| listed(id)), "{retired}");
        }
    }
}
