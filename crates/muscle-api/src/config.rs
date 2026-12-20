use std::env;

use axum_extra::extract::cookie::Key;
use thiserror::Error;

const DEFAULT_API_URL: &str = "https://api.hevyapp.com";
const DEFAULT_AUTH_URL: &str = "https://hevy.com";

/// Settings read from the environment. Secrets never come from files in the repository.
#[derive(Clone)]
pub struct Config {
    /// OAuth app created on developers.hevy.com.
    pub client_id: String,
    pub client_secret: String,
    /// Must match one of the OAuth app's redirect URIs, e.g. `https://example.com/auth/callback`.
    pub redirect_uri: String,
    pub hevy_api_url: String,
    pub hevy_auth_url: String,
    /// Signs the session cookie.
    pub cookie_key: Key,
    /// `false` only for local development over plain HTTP.
    pub secure_cookies: bool,
}

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("missing environment variable {0}")]
    Missing(&'static str),
    #[error("COOKIE_KEY must be at least 64 bytes, hex-encoded")]
    InvalidCookieKey,
}

impl Config {
    /// Reads `HEVY_CLIENT_ID`, `HEVY_CLIENT_SECRET`, `HEVY_REDIRECT_URI`, `COOKIE_KEY` and the
    /// optional `HEVY_API_URL`, `HEVY_AUTH_URL`, `SECURE_COOKIES`.
    pub fn from_env() -> Result<Self, ConfigError> {
        let required = |name: &'static str| env::var(name).map_err(|_| ConfigError::Missing(name));
        let cookie_key = hex::decode(required("COOKIE_KEY")?)
            .ok()
            .filter(|bytes| bytes.len() >= 64)
            .map(|bytes| Key::from(&bytes))
            .ok_or(ConfigError::InvalidCookieKey)?;
        Ok(Self {
            client_id: required("HEVY_CLIENT_ID")?,
            client_secret: required("HEVY_CLIENT_SECRET")?,
            redirect_uri: required("HEVY_REDIRECT_URI")?,
            hevy_api_url: env::var("HEVY_API_URL").unwrap_or_else(|_| DEFAULT_API_URL.to_owned()),
            hevy_auth_url: env::var("HEVY_AUTH_URL")
                .unwrap_or_else(|_| DEFAULT_AUTH_URL.to_owned()),
            cookie_key,
            secure_cookies: env::var("SECURE_COOKIES").map_or(true, |v| v != "false"),
        })
    }
}
