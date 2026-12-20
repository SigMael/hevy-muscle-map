//! The user's own muscle list.
//!
//! - `GET /api/my-muscles`: the default list, the muscles a user can add or detail it
//!   into, and the user's setup on top of them.
//! - `PUT /api/my-muscles`: replaces the setup (muscles added, detailed, merged, hidden,
//!   renamed, weighed), checked first. Every count then follows it.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum_extra::extract::SignedCookieJar;
use muscle_engine::MuscleSetup;
use serde::Serialize;

use crate::AppState;
use crate::auth::session_user;
use crate::error::ApiError;
use crate::report::{MuscleInfo, base_infos, catalog_infos};

#[derive(Serialize)]
pub struct MyMuscles {
    /// The default list.
    base: Vec<MuscleInfo>,
    /// Optional muscles (`origin: added`) and anatomical parts (`origin: part`, `part_of`).
    catalog: Vec<MuscleInfo>,
    setup: MuscleSetup,
}

pub async fn get(
    State(state): State<AppState>,
    jar: SignedCookieJar,
) -> Result<Json<MyMuscles>, ApiError> {
    let user_id = session_user(&jar)?;
    let setup = state.store.setup(&user_id).await?;
    Ok(Json(build(&state.engine, setup)))
}

pub async fn put(
    State(state): State<AppState>,
    jar: SignedCookieJar,
    Json(setup): Json<MuscleSetup>,
) -> Result<StatusCode, ApiError> {
    let user_id = session_user(&jar)?;
    setup.validate(&state.engine.referential)?;
    state.store.save_setup(&user_id, &setup).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub fn build(engine: &crate::Engine, setup: MuscleSetup) -> MyMuscles {
    MyMuscles {
        base: base_infos(engine),
        catalog: catalog_infos(engine),
        setup,
    }
}
