//! What the API keeps per connected user: OAuth tokens and a minimal copy of the Hevy
//! data the report needs. Everything is deleted when the user disconnects.

use std::collections::{BTreeMap, HashMap};

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use muscle_engine::hevy::{ExerciseTemplate, Workout};
use thiserror::Error;
use tokio::sync::Mutex;

#[derive(Debug, Clone, PartialEq)]
pub struct Tokens {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_at: DateTime<Utc>,
    /// Incremented on each save, so two concurrent refreshes cannot both win.
    pub version: u64,
}

/// The user's Hevy data, as last synced.
#[derive(Debug, Clone, Default)]
pub struct Account {
    pub templates: Vec<ExerciseTemplate>,
    pub workouts: BTreeMap<String, Workout>,
    pub synced_at: Option<DateTime<Utc>>,
    pub templates_synced_at: Option<DateTime<Utc>>,
    /// Set by a webhook when a new workout was saved since the last sync.
    pub stale: bool,
}

#[derive(Debug, Error)]
pub enum StoreError {
    #[error("tokens were changed by another request")]
    Conflict,
    #[error("storage failed: {0}")]
    Backend(String),
}

#[async_trait]
pub trait UserStore: Send + Sync {
    async fn tokens(&self, user_id: &str) -> Result<Option<Tokens>, StoreError>;
    /// Saves `tokens` if the stored version is still `expected_version` (`None`: no tokens yet).
    async fn save_tokens(
        &self,
        user_id: &str,
        tokens: Tokens,
        expected_version: Option<u64>,
    ) -> Result<(), StoreError>;
    async fn account(&self, user_id: &str) -> Result<Option<Account>, StoreError>;
    async fn save_account(&self, user_id: &str, account: Account) -> Result<(), StoreError>;
    async fn mark_stale(&self, user_id: &str) -> Result<(), StoreError>;
    /// Removes tokens and data.
    async fn delete_user(&self, user_id: &str) -> Result<(), StoreError>;
}

/// For tests and local runs: everything is lost on restart.
#[derive(Default)]
pub struct MemoryStore {
    tokens: Mutex<HashMap<String, Tokens>>,
    accounts: Mutex<HashMap<String, Account>>,
}

#[async_trait]
impl UserStore for MemoryStore {
    async fn tokens(&self, user_id: &str) -> Result<Option<Tokens>, StoreError> {
        Ok(self.tokens.lock().await.get(user_id).cloned())
    }

    async fn save_tokens(
        &self,
        user_id: &str,
        tokens: Tokens,
        expected_version: Option<u64>,
    ) -> Result<(), StoreError> {
        let mut all = self.tokens.lock().await;
        if all.get(user_id).map(|t| t.version) != expected_version {
            return Err(StoreError::Conflict);
        }
        all.insert(user_id.to_owned(), tokens);
        Ok(())
    }

    async fn account(&self, user_id: &str) -> Result<Option<Account>, StoreError> {
        Ok(self.accounts.lock().await.get(user_id).cloned())
    }

    async fn save_account(&self, user_id: &str, account: Account) -> Result<(), StoreError> {
        self.accounts
            .lock()
            .await
            .insert(user_id.to_owned(), account);
        Ok(())
    }

    async fn mark_stale(&self, user_id: &str) -> Result<(), StoreError> {
        if let Some(account) = self.accounts.lock().await.get_mut(user_id) {
            account.stale = true;
        }
        Ok(())
    }

    async fn delete_user(&self, user_id: &str) -> Result<(), StoreError> {
        self.tokens.lock().await.remove(user_id);
        self.accounts.lock().await.remove(user_id);
        Ok(())
    }
}
