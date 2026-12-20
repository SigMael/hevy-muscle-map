//! `POST /webhooks/hevy`: Hevy calls it when a connected user saves a new workout.
//!
//! The body is signed with the OAuth client secret (`Hevy-Signature: sha256=<hex HMAC>`).
//! Hevy wants a 200 within 5 seconds and removes the URL after repeated failures, so the
//! handler only marks the user's data as stale: the next report syncs it.

use axum::body::Bytes;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use hmac::{Hmac, Mac};
use serde::Deserialize;
use sha2::Sha256;

use crate::AppState;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Notification {
    #[serde(rename = "type")]
    kind: String,
    user_id: String,
}

pub async fn receive(State(state): State<AppState>, headers: HeaderMap, body: Bytes) -> StatusCode {
    let signature = headers
        .get("hevy-signature")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    if !signature_matches(&state.config.client_secret, &body, signature) {
        return StatusCode::UNAUTHORIZED;
    }
    let Ok(notification) = serde_json::from_slice::<Notification>(&body) else {
        return StatusCode::BAD_REQUEST;
    };
    if notification.kind == "workout.created"
        && let Err(error) = state.store.mark_stale(&notification.user_id).await
    {
        // Still 200: the next report syncs anyway once the data is older than a few minutes.
        tracing::warn!(%error, "could not mark the user's data as stale");
    }
    StatusCode::OK
}

/// Constant-time check of `sha256=<hex HMAC-SHA256 of the raw body, keyed with the secret>`.
fn signature_matches(secret: &str, body: &[u8], signature: &str) -> bool {
    let Some(received) = signature
        .strip_prefix("sha256=")
        .and_then(|hex_mac| hex::decode(hex_mac).ok())
    else {
        return false;
    };
    let mut mac =
        Hmac::<Sha256>::new_from_slice(secret.as_bytes()).expect("HMAC accepts any key length");
    mac.update(body);
    mac.verify_slice(&received).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sign(secret: &str, body: &[u8]) -> String {
        let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes()).unwrap();
        mac.update(body);
        format!("sha256={}", hex::encode(mac.finalize().into_bytes()))
    }

    #[test]
    fn accepts_only_the_signature_of_this_body_with_this_secret() {
        let body = br#"{"type":"workout.created","workoutId":"w1","userId":"u1"}"#;

        assert!(signature_matches("secret", body, &sign("secret", body)));
        assert!(!signature_matches(
            "other secret",
            body,
            &sign("secret", body)
        ));
        assert!(!signature_matches("secret", b"{}", &sign("secret", body)));
        assert!(!signature_matches("secret", body, "sha256=not-hex"));
        assert!(!signature_matches("secret", body, ""));
    }
}
