//! Fine-grained muscle volume computed from Hevy workouts.
//!
//! Hevy attributes every exercise to one of a fixed list of 20 muscle groups. This crate
//! keeps Hevy as the source of truth for what was lifted, and recomputes where the work
//! went with a finer muscle referential (for example biceps brachii, brachialis and
//! brachioradialis instead of "biceps") and weighted contributions per exercise.
//!
//! - [`Referential`]: the muscles we track, each tied back to a Hevy group.
//! - [`Catalog`]: how each exercise contributes to those muscles, with a fallback built
//!   from Hevy's own classification for exercises nobody has mapped yet.
//! - [`VolumeCalculator`]: fractional working sets per muscle, overall or per ISO week.
//! - [`Suggester`]: for a custom exercise, the built-in exercise whose mapping fits best.
//! - [`LiftFamily`]: olympic weightlifting, tracked as its own discipline.

mod catalog;
mod error;
pub mod hevy;
mod referential;
mod retired;
mod setup;
mod suggest;
mod text;
mod volume;
mod weightlifting;

pub use catalog::{
    Attribution, Catalog, ExerciseKind, ExerciseMapping, NotAttributed, Overrides, Profile, Source,
    exercises_to_toml,
};
pub use error::DataError;
pub use referential::{Muscle, MuscleId, Referential};
pub use retired::{upgrade_muscles, upgrade_setup};
pub use setup::{ListedMuscle, Merge, MuscleSetup, Origin, SetupError};
pub use suggest::{Confidence, Suggester, Suggestion};
pub use volume::{Volume, VolumeCalculator, VolumeReport, Week, hevy_primary_groups};
pub use weightlifting::{LiftFamily, LiftVolume};
