use thiserror::Error;

/// A problem in the referential, the catalog or a user's overrides.
#[derive(Debug, Error)]
pub enum DataError {
    #[error("invalid TOML: {0}")]
    Toml(#[from] toml::de::Error),

    #[error("muscle `{0}` is defined twice")]
    DuplicateMuscle(String),

    #[error("`{0}` must be a part of a muscle of the default list, in the same region")]
    BadPart(String),

    #[error("{context}: unknown muscle `{muscle}`")]
    UnknownMuscle { context: String, muscle: String },

    #[error("{context}: coefficient {value} for `{muscle}` must be in (0, 1]")]
    InvalidCoefficient {
        context: String,
        muscle: String,
        value: f64,
    },

    #[error("{context}: a strength exercise needs at least one muscle")]
    MissingMuscles { context: String },

    #[error("{context}: only strength exercises can list muscles")]
    UnexpectedMuscles { context: String },
}
