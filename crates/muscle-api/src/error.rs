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
    #[error("the first import of the user's workouts is not finished")]
    NotSynced,
    #[error("Hevy did not let the app read the user's routines")]
    RoutinesNotAllowed,
    #[error("{0}")]
    BadRequest(&'static str),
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
            // `POST /api/sync` until it is done.
            Self::NotSynced => (StatusCode::CONFLICT, "not_synced"),
            // To connect again: the permission was not asked for the first time.
            Self::RoutinesNotAllowed => (StatusCode::FORBIDDEN, "routines_not_allowed"),
            Self::BadRequest(_) => (StatusCode::BAD_REQUEST, "bad_request"),
            Self::Hevy(HevyError::RateLimited) => {
                (StatusCode::SERVICE_UNAVAILABLE, "hevy_rate_limited")
            }
            Self::Hevy(_) => (StatusCode::BAD_GATEWAY, "hevy_unavailable"),
            Self::Store(_) => (StatusCode::INTERNAL_SERVER_ERROR, "storage_failed"),
        };
        // What failed on our side may name internal resources: only the log says it.
        let message = if status.is_server_error() {
            tracing::error!(error = %self, "request failed");
            "try again later".to_owned()
        } else {
            self.to_string()
        };
        (status, Json(json!({ "error": code, "message": message }))).into_response()
    }
}

#[cfg(test)]
mod tests {
    use http_body_util::BodyExt;

    use super::*;

    #[tokio::test]
    async fn a_failure_on_our_side_does_not_tell_the_client_what_failed() {
        let secret = "arn:aws:dynamodb:eu-west-3:000000000000:table/users";
        let error = ApiError::Store(StoreError::Backend(secret.to_owned()));

        let body = error.into_response().into_body().collect().await.unwrap();

        let body = String::from_utf8(body.to_bytes().to_vec()).unwrap();
        assert!(
            body.contains("storage_failed") && !body.contains("arn:"),
            "{body}"
        );
    }
}
