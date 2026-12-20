use std::collections::HashMap;
use std::env;

use axum_extra::extract::cookie::Key;
use thiserror::Error;

const DEFAULT_API_URL: &str = "https://api.hevyapp.com";
const DEFAULT_AUTH_URL: &str = "https://hevy.com";

/// SSM parameters read on AWS, under a common prefix such as `/hevy-muscle-map`.
pub const PARAMETER_NAMES: [&str; 5] = [
    "hevy-client-id",
    "hevy-client-secret",
    "cookie-key",
    "origin-verify",
    "public-url",
];

/// Settings of the API. Secrets come from the environment locally and from SSM on AWS,
/// never from files in the repository.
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
    /// Value CloudFront adds in `x-origin-verify`: requests without it did not come through
    /// CloudFront and are refused. `None` locally.
    pub origin_secret: Option<String>,
}

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("missing setting {0}")]
    Missing(String),
    #[error("the cookie key must be at least 64 bytes, hex-encoded")]
    InvalidCookieKey,
    #[error("could not read the SSM parameters: {0}")]
    Parameters(String),
}

impl Config {
    /// Reads `HEVY_CLIENT_ID`, `HEVY_CLIENT_SECRET`, `HEVY_REDIRECT_URI`, `COOKIE_KEY` and the
    /// optional `HEVY_API_URL`, `HEVY_AUTH_URL`, `SECURE_COOKIES`.
    pub fn from_env() -> Result<Self, ConfigError> {
        let required =
            |name: &str| env::var(name).map_err(|_| ConfigError::Missing(name.to_owned()));
        Ok(Self {
            client_id: required("HEVY_CLIENT_ID")?,
            client_secret: required("HEVY_CLIENT_SECRET")?,
            redirect_uri: required("HEVY_REDIRECT_URI")?,
            hevy_api_url: env::var("HEVY_API_URL").unwrap_or_else(|_| DEFAULT_API_URL.to_owned()),
            hevy_auth_url: env::var("HEVY_AUTH_URL")
                .unwrap_or_else(|_| DEFAULT_AUTH_URL.to_owned()),
            cookie_key: cookie_key(&required("COOKIE_KEY")?)?,
            secure_cookies: env::var("SECURE_COOKIES").map_or(true, |v| v != "false"),
            origin_secret: None,
        })
    }

    /// Builds the AWS configuration from the SSM parameters, keyed by their short names.
    pub fn from_parameters(parameters: &HashMap<String, String>) -> Result<Self, ConfigError> {
        let required = |name: &str| {
            parameters
                .get(name)
                .filter(|value| !value.is_empty())
                .cloned()
                .ok_or_else(|| ConfigError::Missing(name.to_owned()))
        };
        let public_url = required("public-url")?;
        Ok(Self {
            client_id: required("hevy-client-id")?,
            client_secret: required("hevy-client-secret")?,
            redirect_uri: format!("{}/auth/callback", public_url.trim_end_matches('/')),
            hevy_api_url: DEFAULT_API_URL.to_owned(),
            hevy_auth_url: DEFAULT_AUTH_URL.to_owned(),
            cookie_key: cookie_key(&required("cookie-key")?)?,
            secure_cookies: true,
            origin_secret: Some(required("origin-verify")?),
        })
    }
}

/// Reads the parameters under `prefix` in one call, decrypting the SecureString ones.
pub async fn from_ssm(ssm: &aws_sdk_ssm::Client, prefix: &str) -> Result<Config, ConfigError> {
    let prefix = prefix.trim_end_matches('/');
    let output = ssm
        .get_parameters()
        .set_names(Some(
            PARAMETER_NAMES
                .iter()
                .map(|name| format!("{prefix}/{name}"))
                .collect(),
        ))
        .with_decryption(true)
        .send()
        .await
        .map_err(|e| {
            ConfigError::Parameters(aws_sdk_ssm::error::DisplayErrorContext(e).to_string())
        })?;
    let parameters = output
        .parameters()
        .iter()
        .filter_map(|p| {
            let short = p.name()?.strip_prefix(prefix)?.trim_start_matches('/');
            Some((short.to_owned(), p.value()?.to_owned()))
        })
        .collect();
    Config::from_parameters(&parameters)
}

fn cookie_key(hex_key: &str) -> Result<Key, ConfigError> {
    hex::decode(hex_key.trim())
        .ok()
        .filter(|bytes| bytes.len() >= 64)
        .map(|bytes| Key::from(&bytes))
        .ok_or(ConfigError::InvalidCookieKey)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parameters() -> HashMap<String, String> {
        HashMap::from([
            ("hevy-client-id".to_owned(), "client".to_owned()),
            ("hevy-client-secret".to_owned(), "secret".to_owned()),
            ("cookie-key".to_owned(), "ab".repeat(64)),
            ("origin-verify".to_owned(), "from-cloudfront".to_owned()),
            (
                "public-url".to_owned(),
                "https://d123.cloudfront.net/".to_owned(),
            ),
        ])
    }

    #[test]
    fn builds_the_redirect_uri_from_the_public_url_and_requires_cloudfront() {
        let config = Config::from_parameters(&parameters()).unwrap();

        assert_eq!(
            config.redirect_uri,
            "https://d123.cloudfront.net/auth/callback"
        );
        assert_eq!(config.origin_secret.as_deref(), Some("from-cloudfront"));
        assert!(config.secure_cookies);
    }

    #[test]
    fn names_the_missing_parameter_and_rejects_a_short_cookie_key() {
        let mut missing = parameters();
        missing.remove("hevy-client-secret");
        let mut short_key = parameters();
        short_key.insert("cookie-key".to_owned(), "abcd".to_owned());

        assert!(
            matches!(Config::from_parameters(&missing), Err(ConfigError::Missing(name)) if name == "hevy-client-secret")
        );
        assert!(matches!(
            Config::from_parameters(&short_key),
            Err(ConfigError::InvalidCookieKey)
        ));
    }
}
