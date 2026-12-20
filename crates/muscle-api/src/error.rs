use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde_json::json;
use thiserror::Error;

use crate::hevy::HevyError;
use crate::store::StoreError;

#[derive(Debug, Error)]
pub enum ApiError {
    #[error("no Hevy account connected")]
    NotConnected,
    #[error("{0}")]
    BadRequest(&'static str),
    #[error("{0}")]
    BadSetup(#[from] muscle_engine::SetupError),
    #[error(transparent)]
    Hevy(#[from] HevyError),
    #[error(transparent)]
    Store(#[from] StoreError),
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, code) = match &self {
            Self::NotConnected | Self::Hevy(HevyError::Unauthorized) => {
                (StatusCode::UNAUTHORIZED, "not_connected")
            }
            Self::BadRequest(_) | Self::BadSetup(_) => (StatusCode::BAD_REQUEST, "bad_request"),
            Self::Hevy(HevyError::RateLimited) => {
                (StatusCode::SERVICE_UNAVAILABLE, "hevy_rate_limited")
            }
            Self::Hevy(_) => (StatusCode::BAD_GATEWAY, "hevy_unavailable"),
            Self::Store(_) => (StatusCode::INTERNAL_SERVER_ERROR, "storage_failed"),
        };
        if status.is_server_error() {
            tracing::error!(error = %self, "request failed");
        }
        (
            status,
            Json(json!({ "error": code, "message": self.to_string() })),
        )
            .into_response()
    }
}
