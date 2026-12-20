//! Keeps tokens fresh and the user's copy of their Hevy data up to date.

use std::sync::Arc;

use chrono::{DateTime, Duration, Utc};
use tokio::sync::Mutex;

use crate::AppState;
use crate::error::ApiError;
use crate::hevy::{HevyError, WorkoutEvent};
use crate::store::{Account, StoreError, Tokens};

/// Tokens are refreshed this long before they expire.
const REFRESH_MARGIN: Duration = Duration::minutes(2);
/// Without a webhook saying otherwise, a sync this recent is reused as is.
const MAX_AGE: Duration = Duration::minutes(15);
/// Events are fetched from a little before the last sync, against clock drift.
const EVENTS_OVERLAP: Duration = Duration::minutes(5);
/// Custom exercises may change: the template list is fetched again after this long.
const TEMPLATES_MAX_AGE: Duration = Duration::hours(24);

/// A valid access token for the user, refreshing it when it is about to expire.
pub async fn access_token(state: &AppState, user_id: &str) -> Result<String, ApiError> {
    let tokens = state
        .store
        .tokens(user_id)
        .await?
        .ok_or(ApiError::NotConnected)?;
    if !expires_soon(&tokens) {
        return Ok(tokens.access_token);
    }
    let lock = user_lock(state, user_id).await;
    let _guard = lock.lock().await;
    // Another request may have refreshed while this one waited.
    let tokens = state
        .store
        .tokens(user_id)
        .await?
        .ok_or(ApiError::NotConnected)?;
    if !expires_soon(&tokens) {
        return Ok(tokens.access_token);
    }
    let grant = match state.hevy.refresh(&tokens.refresh_token).await {
        Ok(grant) => grant,
        Err(HevyError::Unauthorized) => {
            return tokens_refreshed_elsewhere(state, user_id, &tokens).await;
        }
        Err(error) => return Err(error.into()),
    };
    let refreshed = Tokens {
        access_token: grant.access_token,
        refresh_token: grant.refresh_token,
        expires_at: Utc::now() + Duration::seconds(grant.expires_in),
        version: tokens.version + 1,
    };
    let access = refreshed.access_token.clone();
    match state
        .store
        .save_tokens(user_id, refreshed, Some(tokens.version))
        .await
    {
        Ok(()) => Ok(access),
        // Another instance saved its own refresh first: use the stored tokens.
        Err(StoreError::Conflict) => Ok(state
            .store
            .tokens(user_id)
            .await?
            .ok_or(ApiError::NotConnected)?
            .access_token),
        Err(error) => Err(error.into()),
    }
}

/// The user's data, synced with Hevy if it may be out of date.
pub async fn synced_account(state: &AppState, user_id: &str) -> Result<Account, ApiError> {
    let mut account = state.store.account(user_id).await?.unwrap_or_default();
    let now = Utc::now();
    if !needs_sync(&account, now) {
        return Ok(account);
    }
    let token = access_token(state, user_id).await?;
    match account.synced_at {
        None => {
            account.workouts = state
                .hevy
                .workouts(&token)
                .await?
                .into_iter()
                .map(|w| (w.id.clone(), w))
                .collect();
        }
        Some(synced_at) => {
            for event in state
                .hevy
                .workout_events(&token, synced_at - EVENTS_OVERLAP)
                .await?
            {
                match event {
                    WorkoutEvent::Updated { workout } => {
                        account.workouts.insert(workout.id.clone(), workout);
                    }
                    WorkoutEvent::Deleted { id } => {
                        account.workouts.remove(&id);
                    }
                    WorkoutEvent::Unknown => {}
                }
            }
        }
    }
    if templates_outdated(&account, now) {
        account.templates = state.hevy.templates(&token).await?;
        account.templates_synced_at = Some(now);
    }
    account.synced_at = Some(now);
    account.stale = false;
    state.store.save_account(user_id, account.clone()).await?;
    Ok(account)
}

fn expires_soon(tokens: &Tokens) -> bool {
    tokens.expires_at - REFRESH_MARGIN <= Utc::now()
}

fn needs_sync(account: &Account, now: DateTime<Utc>) -> bool {
    account.stale
        || account
            .synced_at
            .is_none_or(|synced_at| now - synced_at > MAX_AGE)
}

/// Templates are fetched again when they are old or a workout uses one we do not know.
fn templates_outdated(account: &Account, now: DateTime<Utc>) -> bool {
    let old = account
        .templates_synced_at
        .is_none_or(|at| now - at > TEMPLATES_MAX_AGE);
    let known: std::collections::HashSet<&str> =
        account.templates.iter().map(|t| t.id.as_str()).collect();
    let unknown = account
        .workouts
        .values()
        .flat_map(|w| &w.exercises)
        .any(|e| !known.contains(e.exercise_template_id.as_str()));
    old || unknown
}

/// Hevy refused the refresh token. Another instance may have used it first and saved new
/// tokens: then use those. Otherwise the user revoked the app and must connect again.
async fn tokens_refreshed_elsewhere(
    state: &AppState,
    user_id: &str,
    used: &Tokens,
) -> Result<String, ApiError> {
    match state.store.tokens(user_id).await? {
        Some(tokens) if tokens.version != used.version && !expires_soon(&tokens) => {
            Ok(tokens.access_token)
        }
        _ => Err(ApiError::NotConnected),
    }
}

async fn user_lock(state: &AppState, user_id: &str) -> Arc<Mutex<()>> {
    state
        .refresh_locks
        .lock()
        .await
        .entry(user_id.to_owned())
        .or_default()
        .clone()
}
