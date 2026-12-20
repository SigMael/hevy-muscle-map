//! Olympic weightlifting, tracked as its own discipline next to the muscle map.
//!
//! Hevy files the snatch, the clean and the jerk under "full body", which says nothing.
//! Counting them as muscle-building sets would be misleading too: a set of snatches at
//! 75 % trains technique and power more than muscle size. So the competition lifts get
//! their own view (sets, reps, tonnage per family) and stay out of the muscle map by
//! default, while strength derivatives such as pulls count in both.

use serde::Deserialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LiftFamily {
    /// The snatch and its variants (power, hang, blocks, muscle, drop, balance...).
    Snatch,
    /// The clean and its variants.
    Clean,
    /// The jerk and its variants (split, power, push).
    Jerk,
    CleanAndJerk,
    /// Clean and snatch pulls, high pulls, jump shrugs.
    Pull,
    /// Weightlifting-specific squats, such as the overhead squat.
    Squat,
}

impl LiftFamily {
    /// The competition lifts and their variants, as opposed to strength derivatives.
    pub fn is_competition_lift(self) -> bool {
        matches!(
            self,
            Self::Snatch | Self::Clean | Self::Jerk | Self::CleanAndJerk
        )
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Snatch => "snatch",
            Self::Clean => "clean",
            Self::Jerk => "jerk",
            Self::CleanAndJerk => "clean_and_jerk",
            Self::Pull => "pull",
            Self::Squat => "squat",
        }
    }
}

/// Working sets, reps and tonnage of one family over a period.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct LiftVolume {
    pub sets: usize,
    pub reps: u64,
    pub tonnage_kg: f64,
}
