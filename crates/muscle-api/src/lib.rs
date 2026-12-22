//! HTTP API of the muscle map: connects a Hevy account with OAuth, keeps a minimal copy of
//! its workouts in sync, and serves the fine-grained muscle report.
//!
//! - `GET  /auth/login`, `GET /auth/callback`, `POST /auth/logout`: Hevy OAuth and session.
//! - `POST /api/sync`: reads part of the user's history from Hevy; called until it is done.
//! - `GET  /api/report?weeks=12`: the report, as JSON.
//! - `GET /api/custom-exercises`, `PUT /api/corrections`, `PUT|DELETE /api/corrections/{id}`:
//!   the user's custom exercises, suggested matches and the corrections they choose.
//! - `PUT /api/goals`: what the user wants of each muscle. The report, the exercises and the
//!   routines come with it.
//! - `GET /api/routines`: the user's saved routines, with what each exercise counts for.
//! - `DELETE /api/me`: forgets the user (tokens, data, corrections and goals).
//! - `POST /webhooks/hevy`: Hevy's notification of a new workout.

mod auth;
mod config;
mod corrections;
mod dynamo;
mod error;
mod goals;
mod hevy;
mod library;
mod period;
mod report;
mod routines;
mod store;
mod sync;
mod webhook;

use std::collections::HashMap;
use std::sync::Arc;

use axum::Router;
use axum::extract::{FromRef, Request, State};
use axum::http::StatusCode;
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum_extra::extract::cookie::Key;
use muscle_engine::{Catalog, Referential};
use tokio::sync::Mutex;

pub use config::{Config, ConfigError, PARAMETER_NAMES, from_ssm};
pub use corrections::{CustomExercises, build as build_custom_exercises, overrides_of};
pub use dynamo::DynamoStore;
pub use hevy::{HevyClient, Routine, RoutineFolder};
pub use library::{Library, build as build_library};
pub use report::{Report, build as build_report};
pub use routines::{Routines, build as build_routines};
pub use store::{
    Account, Category, Correction, Goals, Import, MemoryStore, StoreError, SyncChanges, SyncState,
    Targets, Tokens, UserStore,
};

/// The muscle referential and exercise catalog, shipped with the binary.
pub struct Engine {
    pub referential: Referential,
    pub catalog: Catalog,
}

impl Engine {
    pub fn bundled() -> Self {
        let referential = Referential::from_toml(include_str!("../../../data/muscles.toml"))
            .expect("valid muscles.toml");
        let catalog = Catalog::from_toml(
            include_str!("../../../data/exercises.toml"),
            include_str!("../../../data/fallback.toml"),
            &referential,
        )
        .expect("valid exercise catalog");
        Self {
            referential,
            catalog,
        }
    }
}

#[derive(Clone)]
pub struct AppState {
    pub config: Arc<Config>,
    pub hevy: HevyClient,
    pub store: Arc<dyn UserStore>,
    pub engine: Arc<Engine>,
    /// One refresh at a time per user: a refresh token works only once.
    refresh_locks: Arc<Mutex<HashMap<String, Arc<Mutex<()>>>>>,
}

impl AppState {
    pub fn new(config: Config, store: Arc<dyn UserStore>) -> Self {
        let hevy = HevyClient::new(
            &config.hevy_api_url,
            &config.hevy_auth_url,
            &config.client_id,
            &config.client_secret,
        );
        Self {
            config: Arc::new(config),
            hevy,
            store,
            engine: Arc::new(Engine::bundled()),
            refresh_locks: Arc::default(),
        }
    }
}

impl FromRef<AppState> for Key {
    fn from_ref(state: &AppState) -> Self {
        state.config.cookie_key.clone()
    }
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/auth/login", get(auth::login))
        .route("/auth/callback", get(auth::callback))
        .route("/auth/logout", post(auth::logout))
        .route("/api/sync", post(sync::import))
        .route("/api/report", get(report::report))
        .route("/api/me", delete(auth::forget_me))
        .route("/api/exercises", get(library::library))
        .route("/api/routines", get(routines::routines))
        .route("/api/custom-exercises", get(corrections::list))
        .route("/api/corrections", put(corrections::put_all))
        .route(
            "/api/corrections/{template_id}",
            put(corrections::put).delete(corrections::delete),
        )
        .route("/api/goals", put(goals::put))
        .route("/webhooks/hevy", post(webhook::receive))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            only_through_cloudfront,
        ))
        .with_state(state)
}

/// On AWS, refuses requests that did not come through CloudFront, which adds a secret header.
async fn only_through_cloudfront(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Response {
    if let Some(expected) = &state.config.origin_secret {
        let received = request
            .headers()
            .get("x-origin-verify")
            .map(|value| value.as_bytes())
            .unwrap_or_default();
        if !same_bytes(received, expected.as_bytes()) {
            return StatusCode::FORBIDDEN.into_response();
        }
    }
    next.run(request).await
}

/// Comparison whose duration does not depend on where the inputs differ.
fn same_bytes(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |diff, (x, y)| diff | (x ^ y)) == 0
}
