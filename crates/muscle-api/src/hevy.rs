//! Client for Hevy's OAuth endpoints and public API, as documented on developers.hevy.com.

use chrono::{DateTime, Utc};
use muscle_engine::hevy::{ExerciseTemplate, Workout};
use reqwest::{StatusCode, Url};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use thiserror::Error;

/// Largest page sizes the API accepts.
const TEMPLATES_PAGE_SIZE: u32 = 100;
const WORKOUTS_PAGE_SIZE: u32 = 10;

#[derive(Debug, Error)]
pub enum HevyError {
    #[error("Hevy request failed: {0}")]
    Http(#[from] reqwest::Error),
    #[error("Hevy refused the credentials")]
    Unauthorized,
    #[error("Hevy rate limit reached")]
    RateLimited,
    #[error("Hevy answered {0}")]
    Status(StatusCode),
}

/// Response of the token endpoint, for both the code exchange and a refresh.
#[derive(Debug, Clone, Deserialize)]
pub struct TokenGrant {
    pub access_token: String,
    pub refresh_token: String,
    /// Seconds.
    pub expires_in: i64,
    /// Only on the code exchange.
    #[serde(default)]
    pub user_id: Option<String>,
    #[serde(default)]
    pub username: Option<String>,
}

/// An entry of `GET /v1/workouts/events`.
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum WorkoutEvent {
    Updated {
        workout: Workout,
    },
    Deleted {
        id: String,
    },
    #[serde(other)]
    Unknown,
}

#[derive(Clone)]
pub struct HevyClient {
    http: reqwest::Client,
    api_url: String,
    auth_url: String,
    client_id: String,
    client_secret: String,
}

impl HevyClient {
    pub fn new(api_url: &str, auth_url: &str, client_id: &str, client_secret: &str) -> Self {
        Self {
            http: reqwest::Client::new(),
            api_url: api_url.trim_end_matches('/').to_owned(),
            auth_url: auth_url.trim_end_matches('/').to_owned(),
            client_id: client_id.to_owned(),
            client_secret: client_secret.to_owned(),
        }
    }

    /// Where to send the user to connect their Hevy account.
    pub fn authorize_url(&self, redirect_uri: &str, state: &str) -> String {
        let base = format!("{}/oauth/authorize", self.auth_url);
        let params = [
            ("client_id", self.client_id.as_str()),
            ("redirect_uri", redirect_uri),
            ("state", state),
        ];
        Url::parse_with_params(&base, params)
            .expect("valid Hevy auth URL")
            .into()
    }

    pub async fn exchange_code(&self, code: &str) -> Result<TokenGrant, HevyError> {
        self.token(&[("grant_type", "authorization_code"), ("code", code)])
            .await
    }

    /// Each refresh token works once: the grant carries the next one.
    pub async fn refresh(&self, refresh_token: &str) -> Result<TokenGrant, HevyError> {
        self.token(&[
            ("grant_type", "refresh_token"),
            ("refresh_token", refresh_token),
        ])
        .await
    }

    pub async fn templates(&self, access_token: &str) -> Result<Vec<ExerciseTemplate>, HevyError> {
        self.all_pages(
            access_token,
            "/v1/exercise_templates",
            &[],
            TEMPLATES_PAGE_SIZE,
            "exercise_templates",
        )
        .await
    }

    pub async fn workouts(&self, access_token: &str) -> Result<Vec<Workout>, HevyError> {
        self.all_pages(
            access_token,
            "/v1/workouts",
            &[],
            WORKOUTS_PAGE_SIZE,
            "workouts",
        )
        .await
    }

    /// Workouts updated or deleted since `since`, newest first.
    pub async fn workout_events(
        &self,
        access_token: &str,
        since: DateTime<Utc>,
    ) -> Result<Vec<WorkoutEvent>, HevyError> {
        let since = since.to_rfc3339();
        self.all_pages(
            access_token,
            "/v1/workouts/events",
            &[("since", &since)],
            WORKOUTS_PAGE_SIZE,
            "events",
        )
        .await
    }

    async fn token(&self, grant: &[(&str, &str)]) -> Result<TokenGrant, HevyError> {
        let credentials = [
            ("client_id", self.client_id.as_str()),
            ("client_secret", self.client_secret.as_str()),
        ];
        let form: Vec<_> = grant.iter().chain(&credentials).collect();
        let response = self
            .http
            .post(format!("{}/api/token", self.auth_url))
            .form(&form)
            .send()
            .await?;
        parse(response).await
    }

    async fn all_pages<T: DeserializeOwned>(
        &self,
        access_token: &str,
        path: &str,
        query: &[(&str, &str)],
        page_size: u32,
        field: &str,
    ) -> Result<Vec<T>, HevyError> {
        let mut items = Vec::new();
        let mut page = 1;
        loop {
            let response = self
                .http
                .get(format!("{}{path}", self.api_url))
                .bearer_auth(access_token)
                .query(query)
                .query(&[("page", page), ("pageSize", page_size)])
                .send()
                .await?;
            // Hevy answers 404 for a page past the last one, including page 1 of an empty list.
            if response.status() == StatusCode::NOT_FOUND {
                return Ok(items);
            }
            let mut body: serde_json::Value = parse(response).await?;
            let page_count = body["page_count"].as_u64().unwrap_or(0);
            let batch: Vec<T> = serde_json::from_value(body[field].take())
                .map_err(|_| HevyError::Status(StatusCode::BAD_GATEWAY))?;
            items.extend(batch);
            if u64::from(page) >= page_count {
                return Ok(items);
            }
            page += 1;
        }
    }
}

async fn parse<T: DeserializeOwned>(response: reqwest::Response) -> Result<T, HevyError> {
    match response.status() {
        status if status.is_success() => Ok(response.json().await?),
        // The token endpoint answers 400 (invalid_grant) for a used or expired code or refresh token.
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN | StatusCode::BAD_REQUEST => {
            Err(HevyError::Unauthorized)
        }
        StatusCode::TOO_MANY_REQUESTS => Err(HevyError::RateLimited),
        status => Err(HevyError::Status(status)),
    }
}
