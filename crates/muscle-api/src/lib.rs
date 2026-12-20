//! HTTP API of the muscle map: connects a Hevy account with OAuth, keeps a minimal copy of
//! its workouts in sync, and serves the fine-grained muscle report.
//!
//! - `GET  /auth/login`, `GET /auth/callback`, `POST /auth/logout`: Hevy OAuth and session.
//! - `GET  /api/report?weeks=12`: the report, as JSON.
//! - `GET /api/custom-exercises`, `PUT|DELETE /api/corrections/{id}`: the user's custom
//!   exercises, suggested matches and the corrections they choose.
//! - `DELETE /api/me`: forgets the user (tokens, data and corrections).
//! - `POST /webhooks/hevy`: Hevy's notification of a new workout.

mod auth;
mod config;
mod corrections;
mod error;
mod hevy;
mod report;
mod store;
mod sync;
mod webhook;

use std::collections::HashMap;
use std::sync::Arc;

use axum::Router;
use axum::extract::FromRef;
use axum::routing::{delete, get, post, put};
use axum_extra::extract::cookie::Key;
use muscle_engine::{Catalog, Referential};
use tokio::sync::Mutex;

pub use config::{Config, ConfigError};
pub use hevy::HevyClient;
pub use store::{Account, Correction, MemoryStore, StoreError, Tokens, UserStore};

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
        .route("/api/report", get(report::report))
        .route("/api/me", delete(auth::forget_me))
        .route("/api/custom-exercises", get(corrections::list))
        .route(
            "/api/corrections/{template_id}",
            put(corrections::put).delete(corrections::delete),
        )
        .route("/webhooks/hevy", post(webhook::receive))
        .with_state(state)
}
