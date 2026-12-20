//! Hevy OAuth (authorization code) and the session cookie.

use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Redirect, Response};
use axum_extra::extract::SignedCookieJar;
use axum_extra::extract::cookie::{Cookie, SameSite};
use chrono::{Duration, Utc};
use rand::RngCore;
use serde::Deserialize;

use crate::AppState;
use crate::error::ApiError;
use crate::store::Tokens;

const SESSION_COOKIE: &str = "session";
const STATE_COOKIE: &str = "oauth_state";
const SESSION_DAYS: i64 = 30;

/// Sends the user to Hevy's consent screen.
pub async fn login(State(state): State<AppState>, jar: SignedCookieJar) -> Response {
    let mut nonce = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut nonce);
    let nonce = hex::encode(nonce);
    let url = state.hevy.authorize_url(&state.config.redirect_uri, &nonce);
    let jar = jar.add(cookie(
        STATE_COOKIE,
        nonce,
        Duration::minutes(10),
        state.config.secure_cookies,
    ));
    (jar, Redirect::to(&url)).into_response()
}

#[derive(Deserialize)]
pub struct CallbackParams {
    code: Option<String>,
    state: Option<String>,
    error: Option<String>,
}

/// Hevy sends the user back here with a one-time code, or with `error=access_denied`.
pub async fn callback(
    State(state): State<AppState>,
    jar: SignedCookieJar,
    Query(params): Query<CallbackParams>,
) -> Result<Response, ApiError> {
    let expected = jar.get(STATE_COOKIE).map(|c| c.value().to_owned());
    let jar = jar.remove(Cookie::from(STATE_COOKIE));
    if params.state.is_none() || params.state != expected {
        return Err(ApiError::BadRequest(
            "the login link expired or was not started here",
        ));
    }
    if params.error.is_some() {
        return Ok((jar, Redirect::to("/?connected=false")).into_response());
    }
    let code = params
        .code
        .ok_or(ApiError::BadRequest("missing authorization code"))?;
    let grant = state.hevy.exchange_code(&code).await?;
    let user_id = grant
        .user_id
        .clone()
        .ok_or(ApiError::BadRequest("Hevy did not return a user id"))?;

    let previous = state.store.tokens(&user_id).await?.map(|t| t.version);
    let tokens = Tokens {
        access_token: grant.access_token,
        refresh_token: grant.refresh_token,
        expires_at: Utc::now() + Duration::seconds(grant.expires_in),
        version: previous.map_or(0, |v| v + 1),
    };
    state.store.save_tokens(&user_id, tokens, previous).await?;
    state.store.mark_stale(&user_id).await?;

    let session = cookie(
        SESSION_COOKIE,
        user_id,
        Duration::days(SESSION_DAYS),
        state.config.secure_cookies,
    );
    Ok((jar.add(session), Redirect::to("/")).into_response())
}

pub async fn logout(jar: SignedCookieJar) -> impl IntoResponse {
    (
        jar.remove(Cookie::from(SESSION_COOKIE)),
        StatusCode::NO_CONTENT,
    )
}

/// Deletes everything we hold about the user. Revoking the app's access is done in Hevy,
/// in the profile settings under "Apps and AI plugins".
pub async fn forget_me(
    State(state): State<AppState>,
    jar: SignedCookieJar,
) -> Result<impl IntoResponse, ApiError> {
    let user_id = session_user(&jar)?;
    state.store.delete_user(&user_id).await?;
    Ok((
        jar.remove(Cookie::from(SESSION_COOKIE)),
        StatusCode::NO_CONTENT,
    ))
}

/// The Hevy user id of the signed session cookie.
pub fn session_user(jar: &SignedCookieJar) -> Result<String, ApiError> {
    jar.get(SESSION_COOKIE)
        .map(|c| c.value().to_owned())
        .ok_or(ApiError::NotConnected)
}

fn cookie(name: &'static str, value: String, max_age: Duration, secure: bool) -> Cookie<'static> {
    Cookie::build((name, value))
        .http_only(true)
        .secure(secure)
        .same_site(SameSite::Lax)
        .path("/")
        .max_age(time_duration(max_age))
        .build()
}

fn time_duration(duration: Duration) -> time::Duration {
    time::Duration::seconds(duration.num_seconds())
}
