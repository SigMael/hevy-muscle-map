//! What the user wants of each muscle: a category, and the sets a week it aims for.
//!
//! - `PUT /api/goals`: `{"targets": {"priority": 10, "maintain": 4, "low": 2},
//!   "muscles": {"lats": "priority", ...}}`, replacing the goals saved before. A muscle left
//!   out has no category of its own: the app decides.
//!
//! They are read along with the data they are compared to: see [`WithGoals`].

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum_extra::extract::SignedCookieJar;
use muscle_engine::MuscleId;
use serde::Serialize;

use crate::AppState;
use crate::auth::session_user;
use crate::error::ApiError;
use crate::store::Goals;

/// The most sets a week a category may aim for.
const MOST_SETS: u32 = 40;

/// A response, with the user's goals next to it: null until they set some.
#[derive(Serialize)]
pub struct WithGoals<T> {
    #[serde(flatten)]
    data: T,
    goals: Option<Goals>,
}

impl<T> WithGoals<T> {
    pub async fn read(state: &AppState, user_id: &str, data: T) -> Result<Json<Self>, ApiError> {
        let goals = state.store.goals(user_id).await?;
        Ok(Json(Self { data, goals }))
    }
}

pub async fn put(
    State(state): State<AppState>,
    jar: SignedCookieJar,
    Json(mut goals): Json<Goals>,
) -> Result<StatusCode, ApiError> {
    let user_id = session_user(&jar)?;
    let targets = [
        goals.targets.priority,
        goals.targets.maintain,
        goals.targets.low,
    ];
    if targets.iter().any(|sets| !(1..=MOST_SETS).contains(sets)) {
        return Err(ApiError::BadRequest("targets go from 1 to 40 sets a week"));
    }
    // Someone who was forgotten from another device must not leave anything behind.
    if state.store.sync_state(&user_id).await?.synced_at.is_none() {
        return Err(ApiError::NotSynced);
    }
    // A page opened before the list of muscles changed may still name a former one.
    goals.muscles.retain(|id, _| {
        state
            .engine
            .referential
            .contains(&MuscleId::new(id.as_str()))
    });
    state.store.save_goals(&user_id, goals).await?;
    Ok(StatusCode::NO_CONTENT)
}
