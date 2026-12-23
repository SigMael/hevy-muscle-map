//! Client for Hevy's OAuth endpoints and public API, as documented on developers.hevy.com.

use std::time::Duration;

use chrono::{DateTime, Utc};
use futures_util::future::try_join_all;
use muscle_engine::hevy::{ExerciseTemplate, Workout, WorkoutExercise};
use reqwest::{Response, StatusCode, Url, header};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use thiserror::Error;

/// Largest page sizes the API accepts.
const TEMPLATES_PAGE_SIZE: u32 = 100;
const WORKOUTS_PAGE_SIZE: u32 = 10;
const ROUTINES_PAGE_SIZE: u32 = 10;
/// Pages asked for at the same time: quick enough for a long history, easy on Hevy.
pub const PAGES_AT_ONCE: u32 = 4;
/// Without an answer after this long, a request has failed.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(8);
const ATTEMPTS: u32 = 3;
const FIRST_RETRY_WAIT: Duration = Duration::from_millis(400);
/// Never wait longer than this, whatever Hevy's `Retry-After` says.
const MAX_RETRY_WAIT: Duration = Duration::from_secs(4);

#[derive(Debug, Error)]
pub enum HevyError {
    #[error("Hevy request failed: {0}")]
    Http(#[from] reqwest::Error),
    #[error("Hevy refused the credentials")]
    Unauthorized,
    #[error("Hevy rate limit reached")]
    RateLimited,
    #[error("Hevy did not answer in time")]
    TooSlow,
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

/// A workout the user planned: its exercises have the shape of a workout's.
#[derive(Debug, Clone, Deserialize)]
pub struct Routine {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub folder_id: Option<i64>,
    #[serde(default)]
    pub updated_at: Option<DateTime<Utc>>,
    #[serde(default)]
    pub exercises: Vec<WorkoutExercise>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RoutineFolder {
    pub id: i64,
    /// Its place among the folders.
    #[serde(default)]
    pub index: i64,
    pub title: String,
}

/// One page of a list, and how many there are.
#[derive(Debug)]
pub struct Page<T> {
    pub items: Vec<T>,
    pub page_count: u32,
}

/// A paginated list of the API: its path, and the field of the response it is under.
struct Listing<'a> {
    path: &'a str,
    field: &'a str,
    page_size: u32,
    query: &'a [(&'a str, &'a str)],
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
            http: reqwest::Client::builder()
                .timeout(REQUEST_TIMEOUT)
                .build()
                .expect("a TLS backend"),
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
            &Listing {
                path: "/v1/exercise_templates",
                field: "exercise_templates",
                page_size: TEMPLATES_PAGE_SIZE,
                query: &[],
            },
        )
        .await
    }

    /// One page of the user's workouts, newest first; pages start at 1.
    pub async fn workouts_page(
        &self,
        access_token: &str,
        page: u32,
    ) -> Result<Page<Workout>, HevyError> {
        self.page(
            access_token,
            &Listing {
                path: "/v1/workouts",
                field: "workouts",
                page_size: WORKOUTS_PAGE_SIZE,
                query: &[],
            },
            page,
        )
        .await
    }

    /// Workouts updated or deleted since `since`, newest first.
    pub async fn workout_events(
        &self,
        access_token: &str,
        since: DateTime<Utc>,
    ) -> Result<Vec<WorkoutEvent>, HevyError> {
        self.all_pages(
            access_token,
            &Listing {
                path: "/v1/workouts/events",
                field: "events",
                page_size: WORKOUTS_PAGE_SIZE,
                query: &[("since", &since.to_rfc3339())],
            },
        )
        .await
    }

    /// The user's routines, in the order the Hevy app shows them: the API lists each folder
    /// from its last routine to its first, and gives no position.
    pub async fn routines(&self, access_token: &str) -> Result<Vec<Routine>, HevyError> {
        let mut routines = self
            .all_pages(
                access_token,
                &Listing {
                    path: "/v1/routines",
                    field: "routines",
                    page_size: ROUTINES_PAGE_SIZE,
                    query: &[],
                },
            )
            .await?;
        routines.reverse();
        Ok(routines)
    }

    pub async fn routine_folders(
        &self,
        access_token: &str,
    ) -> Result<Vec<RoutineFolder>, HevyError> {
        self.all_pages(
            access_token,
            &Listing {
                path: "/v1/routine_folders",
                field: "routine_folders",
                page_size: ROUTINES_PAGE_SIZE,
                query: &[],
            },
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

    /// The first page says how many there are; the others follow, a few at a time.
    async fn all_pages<T: DeserializeOwned>(
        &self,
        access_token: &str,
        listing: &Listing<'_>,
    ) -> Result<Vec<T>, HevyError> {
        let first = self.page(access_token, listing, 1).await?;
        let mut items = first.items;
        let others: Vec<u32> = (2..=first.page_count).collect();
        for batch in others.chunks(PAGES_AT_ONCE as usize) {
            let pages = batch
                .iter()
                .map(|&page| self.page(access_token, listing, page));
            for page in try_join_all(pages).await? {
                items.extend(page.items);
            }
        }
        Ok(items)
    }

    async fn page<T: DeserializeOwned>(
        &self,
        access_token: &str,
        listing: &Listing<'_>,
        page: u32,
    ) -> Result<Page<T>, HevyError> {
        let request = self
            .http
            .get(format!("{}{}", self.api_url, listing.path))
            .bearer_auth(access_token)
            .query(listing.query)
            .query(&[("page", page), ("pageSize", listing.page_size)]);
        let response = send_patiently(request).await?;
        // Hevy answers 404 for a page past the last one, including page 1 of an empty list.
        if response.status() == StatusCode::NOT_FOUND {
            return Ok(Page {
                items: Vec::new(),
                page_count: 0,
            });
        }
        let mut body: serde_json::Value = parse(response).await?;
        let page_count = body["page_count"]
            .as_u64()
            .and_then(|count| u32::try_from(count).ok())
            .unwrap_or(0);
        let items = serde_json::from_value(body[listing.field].take())
            .map_err(|_| HevyError::Status(StatusCode::BAD_GATEWAY))?;
        Ok(Page { items, page_count })
    }
}

/// Sends a read again when Hevy is busy, failing or out of reach for a moment.
async fn send_patiently(request: reqwest::RequestBuilder) -> Result<Response, HevyError> {
    let mut wait = FIRST_RETRY_WAIT;
    for _ in 1..ATTEMPTS {
        let attempt = request.try_clone().expect("a request without a body");
        match attempt.send().await {
            Ok(response) if is_temporary(response.status()) => {
                tokio::time::sleep(retry_after(&response).unwrap_or(wait)).await;
            }
            Err(error) if error.is_timeout() || error.is_connect() => {
                tokio::time::sleep(wait).await;
            }
            other => return Ok(other?),
        }
        wait *= 2;
    }
    Ok(request.send().await?)
}

fn is_temporary(status: StatusCode) -> bool {
    status == StatusCode::TOO_MANY_REQUESTS || status.is_server_error()
}

/// How long Hevy asks to wait, if it says so in seconds.
fn retry_after(response: &Response) -> Option<Duration> {
    let seconds = response.headers().get(header::RETRY_AFTER)?;
    let seconds = seconds.to_str().ok()?.parse().ok()?;
    Some(Duration::from_secs(seconds).min(MAX_RETRY_WAIT))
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
