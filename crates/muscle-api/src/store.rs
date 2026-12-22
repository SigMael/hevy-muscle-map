//! What the API keeps per connected user: OAuth tokens and a minimal copy of the Hevy
//! data the report needs. Everything is deleted when the user disconnects.

use std::collections::{BTreeMap, HashMap};

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use muscle_engine::hevy::{ExerciseTemplate, Workout};
use serde::{Deserialize, Serialize};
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

/// The first import of a user's workouts, read from Hevy page by page over several
/// requests: a long history takes longer than one request may.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Import {
    /// What changes in Hevy from then on is fetched as events, once the import is done.
    pub started_at: DateTime<Utc>,
    pub pages_read: u32,
    /// Unknown until the first page is read.
    pub page_count: Option<u32>,
}

/// Where a user's copy stands, without the data itself.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct SyncState {
    /// Set once the whole history was imported.
    pub synced_at: Option<DateTime<Utc>>,
    pub import: Option<Import>,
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
    pub import: Option<Import>,
}

/// How the user said one of their custom exercises should count.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Correction {
    /// Same muscles as this built-in exercise: follows its mapping if it is improved.
    SameAs(String),
    /// Explicit muscles and weights, for exercises no built-in exercise matches.
    Muscles(BTreeMap<String, f64>),
}

/// How much a muscle matters to the user.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Category {
    Priority,
    Maintain,
    Low,
    /// Never pointed out as lacking.
    Ignore,
}

/// The sets a week to aim for in each category.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Targets {
    pub priority: u32,
    pub maintain: u32,
    pub low: u32,
}

/// What the user wants of each muscle, by id.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Goals {
    pub targets: Targets,
    pub muscles: BTreeMap<String, Category>,
}

/// What one sync changed, written in one go.
#[derive(Debug, Clone, Default)]
pub struct SyncChanges {
    pub synced_at: DateTime<Utc>,
    /// `Some` when the template list was fetched again.
    pub templates: Option<Vec<ExerciseTemplate>>,
    pub templates_synced_at: Option<DateTime<Utc>>,
    /// New or updated workouts.
    pub upserted: Vec<Workout>,
    /// Ids of deleted workouts.
    pub deleted: Vec<String>,
    /// Whether more is already known to be waiting: the next read syncs again.
    pub stale: bool,
}

impl Account {
    /// Applies a sync to this copy.
    pub fn apply(&mut self, changes: &SyncChanges) {
        if let Some(templates) = &changes.templates {
            self.templates = templates.clone();
        }
        for workout in &changes.upserted {
            self.workouts.insert(workout.id.clone(), workout.clone());
        }
        for id in &changes.deleted {
            self.workouts.remove(id);
        }
        self.synced_at = Some(changes.synced_at);
        self.templates_synced_at = changes.templates_synced_at.or(self.templates_synced_at);
        self.stale = changes.stale;
        self.import = None;
    }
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
    async fn sync_state(&self, user_id: &str) -> Result<SyncState, StoreError>;
    /// Keeps what an import has read so far, unless the account was synced meanwhile.
    async fn save_import(
        &self,
        user_id: &str,
        workouts: Vec<Workout>,
        import: Import,
    ) -> Result<(), StoreError>;
    /// Records a sync: workouts written or deleted, templates replaced; ends an import.
    async fn save_sync(&self, user_id: &str, changes: SyncChanges) -> Result<(), StoreError>;
    async fn mark_stale(&self, user_id: &str) -> Result<(), StoreError>;
    /// The user's corrections, by custom exercise template id.
    async fn corrections(&self, user_id: &str) -> Result<BTreeMap<String, Correction>, StoreError>;
    async fn save_correction(
        &self,
        user_id: &str,
        template_id: &str,
        correction: Correction,
    ) -> Result<(), StoreError>;
    async fn delete_correction(&self, user_id: &str, template_id: &str) -> Result<(), StoreError>;
    /// `None` until the user sets some.
    async fn goals(&self, user_id: &str) -> Result<Option<Goals>, StoreError>;
    async fn save_goals(&self, user_id: &str, goals: Goals) -> Result<(), StoreError>;
    /// Removes tokens, data, corrections and goals.
    async fn delete_user(&self, user_id: &str) -> Result<(), StoreError>;
}

/// For tests and local runs: everything is lost on restart.
#[derive(Default)]
pub struct MemoryStore {
    tokens: Mutex<HashMap<String, Tokens>>,
    accounts: Mutex<HashMap<String, Account>>,
    corrections: Mutex<HashMap<String, BTreeMap<String, Correction>>>,
    goals: Mutex<HashMap<String, Goals>>,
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

    async fn sync_state(&self, user_id: &str) -> Result<SyncState, StoreError> {
        let accounts = self.accounts.lock().await;
        Ok(accounts
            .get(user_id)
            .map(|account| SyncState {
                synced_at: account.synced_at,
                import: account.import,
            })
            .unwrap_or_default())
    }

    async fn save_import(
        &self,
        user_id: &str,
        workouts: Vec<Workout>,
        import: Import,
    ) -> Result<(), StoreError> {
        let mut accounts = self.accounts.lock().await;
        let account = accounts.entry(user_id.to_owned()).or_default();
        if account.synced_at.is_none() {
            account
                .workouts
                .extend(workouts.into_iter().map(|w| (w.id.clone(), w)));
            account.import = Some(import);
        }
        Ok(())
    }

    async fn save_sync(&self, user_id: &str, changes: SyncChanges) -> Result<(), StoreError> {
        let mut accounts = self.accounts.lock().await;
        accounts
            .entry(user_id.to_owned())
            .or_default()
            .apply(&changes);
        Ok(())
    }

    async fn mark_stale(&self, user_id: &str) -> Result<(), StoreError> {
        if let Some(account) = self.accounts.lock().await.get_mut(user_id) {
            account.stale = true;
        }
        Ok(())
    }

    async fn corrections(&self, user_id: &str) -> Result<BTreeMap<String, Correction>, StoreError> {
        Ok(self
            .corrections
            .lock()
            .await
            .get(user_id)
            .cloned()
            .unwrap_or_default())
    }

    async fn save_correction(
        &self,
        user_id: &str,
        template_id: &str,
        correction: Correction,
    ) -> Result<(), StoreError> {
        let mut all = self.corrections.lock().await;
        all.entry(user_id.to_owned())
            .or_default()
            .insert(template_id.to_owned(), correction);
        Ok(())
    }

    async fn delete_correction(&self, user_id: &str, template_id: &str) -> Result<(), StoreError> {
        if let Some(user) = self.corrections.lock().await.get_mut(user_id) {
            user.remove(template_id);
        }
        Ok(())
    }

    async fn goals(&self, user_id: &str) -> Result<Option<Goals>, StoreError> {
        Ok(self.goals.lock().await.get(user_id).cloned())
    }

    async fn save_goals(&self, user_id: &str, goals: Goals) -> Result<(), StoreError> {
        self.goals.lock().await.insert(user_id.to_owned(), goals);
        Ok(())
    }

    async fn delete_user(&self, user_id: &str) -> Result<(), StoreError> {
        self.tokens.lock().await.remove(user_id);
        self.accounts.lock().await.remove(user_id);
        self.corrections.lock().await.remove(user_id);
        self.goals.lock().await.remove(user_id);
        Ok(())
    }
}
