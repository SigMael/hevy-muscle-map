//! Keeps tokens fresh and the user's copy of their Hevy data up to date.

use std::collections::HashSet;
use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use axum_extra::extract::SignedCookieJar;
use chrono::{DateTime, Duration, Utc};
use futures_util::future::try_join_all;
use serde::Serialize;
use tokio::sync::Mutex;
use tokio::time::Instant;

use crate::AppState;
use crate::auth::session_user;
use crate::error::ApiError;
use crate::hevy::{HevyError, PAGES_AT_ONCE, WorkoutEvent};
use crate::store::{Account, Import, StoreError, SyncChanges, Tokens};

/// Tokens are refreshed this long before they expire.
const REFRESH_MARGIN: Duration = Duration::minutes(2);
/// Without a webhook saying otherwise, a sync this recent is reused as is.
const MAX_AGE: Duration = Duration::minutes(15);
/// Events are fetched from a little before the last sync, against clock drift.
const EVENTS_OVERLAP: Duration = Duration::minutes(5);
/// Custom exercises may change: the template list is fetched again after this long.
const TEMPLATES_MAX_AGE: Duration = Duration::hours(24);
/// An import left alone for this long starts again: too much may have moved in between.
const IMPORT_MAX_AGE: Duration = Duration::hours(1);
/// One request of an import stops starting new work after this long, so that the user sees
/// it move...
const IMPORT_STEP: std::time::Duration = std::time::Duration::from_secs(4);
/// ...and gives up on what it is doing after this long, before the Lambda function's own
/// time runs out.
const IMPORT_DEADLINE: std::time::Duration = std::time::Duration::from_secs(22);

/// How far the first import is.
#[derive(Debug, Serialize)]
pub struct ImportProgress {
    done: bool,
    pages_read: u32,
    page_count: u32,
}

impl ImportProgress {
    const DONE: Self = Self {
        done: true,
        pages_read: 0,
        page_count: 0,
    };

    fn of(import: &Import) -> Self {
        Self {
            done: false,
            pages_read: import.pages_read,
            page_count: import.page_count.unwrap_or(0),
        }
    }
}

/// `POST /api/sync`: carries the first import on for a few seconds, keeping every page read.
/// The front calls it until it is done. After an error, the next call resumes there.
pub async fn import(
    State(state): State<AppState>,
    jar: SignedCookieJar,
) -> Result<Json<ImportProgress>, ApiError> {
    let user_id = session_user(&jar)?;
    let start = Instant::now();
    let now = Utc::now();
    let sync = state.store.sync_state(&user_id).await?;
    if sync.synced_at.is_some() {
        return Ok(Json(ImportProgress::DONE));
    }
    let resumed = sync
        .import
        .filter(|import| now - import.started_at < IMPORT_MAX_AGE);
    let mut import = resumed.unwrap_or(Import {
        started_at: now,
        pages_read: 0,
        page_count: None,
    });
    let before = import;
    let work = async {
        while !workouts_read(&import) {
            if start.elapsed() > IMPORT_STEP {
                return Ok(ImportProgress::of(&import));
            }
            read_pages(&state, &user_id, &mut import).await?;
        }
        if start.elapsed() > IMPORT_STEP {
            return Ok(ImportProgress::of(&import));
        }
        finish_import(&state, &user_id, &import).await?;
        Ok(ImportProgress::DONE)
    };
    let outcome = tokio::time::timeout_at(start + IMPORT_DEADLINE, work)
        .await
        .unwrap_or(Err(HevyError::TooSlow.into()));
    match outcome {
        // Something was read before Hevy failed: the next call says whether it is over.
        Err(ApiError::Hevy(error)) if import != before => {
            tracing::warn!(%error, "import interrupted, to be resumed");
            Ok(Json(ImportProgress::of(&import)))
        }
        outcome => outcome.map(Json),
    }
}

fn workouts_read(import: &Import) -> bool {
    import
        .page_count
        .is_some_and(|count| import.pages_read >= count)
}

/// Reads and keeps the next pages of workouts. New workouts push the others to later
/// pages, so a page may bring back known ones, never miss any.
async fn read_pages(state: &AppState, user_id: &str, import: &mut Import) -> Result<(), ApiError> {
    // Asked for each time: it may expire, or the user may have left and deleted everything.
    let token = access_token(state, user_id).await?;
    let first = import.pages_read + 1;
    // The first page comes alone: it says how many there are.
    let last = import
        .page_count
        .map_or(first, |count| count.min(import.pages_read + PAGES_AT_ONCE));
    let pages =
        try_join_all((first..=last).map(|page| state.hevy.workouts_page(&token, page))).await?;
    let read = Import {
        pages_read: last,
        page_count: pages.iter().map(|page| page.page_count).max(),
        ..*import
    };
    let workouts = pages.into_iter().flat_map(|page| page.items).collect();
    state.store.save_import(user_id, workouts, read).await?;
    *import = read;
    Ok(())
}

/// Every workout is there: fetches the templates and opens the account.
async fn finish_import(state: &AppState, user_id: &str, import: &Import) -> Result<(), ApiError> {
    let token = access_token(state, user_id).await?;
    let templates = state.hevy.templates(&token).await?;
    let changes = SyncChanges {
        synced_at: import.started_at,
        templates: Some(templates),
        templates_synced_at: Some(Utc::now()),
        // The next read fetches what changed during the import.
        stale: true,
        ..SyncChanges::default()
    };
    Ok(state.store.save_sync(user_id, changes).await?)
}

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

/// The user's data, synced with Hevy if it may be out of date. `NotSynced` until the first
/// import is done.
pub async fn synced_account(state: &AppState, user_id: &str) -> Result<Account, ApiError> {
    let mut account = state.store.account(user_id).await?.unwrap_or_default();
    let now = Utc::now();
    let Some(synced_at) = account.synced_at else {
        let connected = state.store.tokens(user_id).await?.is_some();
        return Err(if connected {
            ApiError::NotSynced
        } else {
            ApiError::NotConnected
        });
    };
    if !account.stale && now - synced_at <= MAX_AGE {
        return Ok(account);
    }
    let token = access_token(state, user_id).await?;
    let mut changes = SyncChanges {
        synced_at: now,
        ..SyncChanges::default()
    };
    let events = state
        .hevy
        .workout_events(&token, synced_at - EVENTS_OVERLAP)
        .await?;
    for event in events {
        match event {
            WorkoutEvent::Updated { workout } => changes.upserted.push(workout),
            WorkoutEvent::Deleted { id } => changes.deleted.push(id),
            WorkoutEvent::Unknown => {}
        }
    }
    account.apply(&changes);
    if templates_outdated(&account, now) {
        let templates = state.hevy.templates(&token).await?;
        account.templates = templates.clone();
        account.templates_synced_at = Some(now);
        changes.templates = Some(templates);
        changes.templates_synced_at = Some(now);
    }
    state.store.save_sync(user_id, changes).await?;
    Ok(account)
}

/// Fetches the templates again when one of these exercises is not among them.
pub async fn know_templates<'e>(
    state: &AppState,
    user_id: &str,
    account: &mut Account,
    mut exercises: impl Iterator<Item = &'e str>,
) -> Result<(), ApiError> {
    let unknown = {
        let known = known_templates(account);
        exercises.any(|id| !known.contains(id) && state.engine.catalog.mapping(id).is_none())
    };
    let (true, Some(synced_at)) = (unknown, account.synced_at) else {
        return Ok(());
    };
    let token = access_token(state, user_id).await?;
    let changes = SyncChanges {
        synced_at,
        templates: Some(state.hevy.templates(&token).await?),
        templates_synced_at: Some(Utc::now()),
        stale: account.stale,
        ..SyncChanges::default()
    };
    account.apply(&changes);
    Ok(state.store.save_sync(user_id, changes).await?)
}

fn known_templates(account: &Account) -> HashSet<&str> {
    account.templates.iter().map(|t| t.id.as_str()).collect()
}

fn expires_soon(tokens: &Tokens) -> bool {
    tokens.expires_at - REFRESH_MARGIN <= Utc::now()
}

/// Templates are fetched again when they are old or a workout uses one we do not know.
fn templates_outdated(account: &Account, now: DateTime<Utc>) -> bool {
    let old = account
        .templates_synced_at
        .is_none_or(|at| now - at > TEMPLATES_MAX_AGE);
    let known = known_templates(account);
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
