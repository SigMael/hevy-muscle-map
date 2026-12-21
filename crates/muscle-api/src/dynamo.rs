//! The user store on DynamoDB: one table, keys `pk` / `sk`, everything about a user in the
//! partition `USER#<hevy user id>`:
//!
//! - `TOKENS`: OAuth tokens and their version, saved only if the version did not change;
//! - `SYNC`: when the data was last synced, whether a webhook marked it stale, and how far
//!   the first import got until then;
//! - `TEMPLATES`: the exercise templates, gzipped JSON (hundreds of them, one item);
//! - `WORKOUT#<id>`: one workout, JSON;
//! - `CORRECTION#<template id>`: one correction, JSON.
//! - `SETUP`: the user's own muscle list, JSON.

use std::collections::{BTreeMap, HashMap};
use std::io::{Read, Write};
use std::time::Duration;

use async_trait::async_trait;
use aws_sdk_dynamodb::Client;
use aws_sdk_dynamodb::error::DisplayErrorContext;
use aws_sdk_dynamodb::primitives::Blob;
use aws_sdk_dynamodb::types::{AttributeValue, DeleteRequest, PutRequest, WriteRequest};
use chrono::{DateTime, Utc};
use flate2::Compression;
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use muscle_engine::hevy::{ExerciseTemplate, Workout};
use muscle_engine::{MuscleSetup, upgrade_muscles, upgrade_setup};

use crate::store::{
    Account, Correction, Import, StoreError, SyncChanges, SyncState, Tokens, UserStore,
};

const TOKENS: &str = "TOKENS";
const SYNC: &str = "SYNC";
const TEMPLATES: &str = "TEMPLATES";
const WORKOUT: &str = "WORKOUT#";
const CORRECTION: &str = "CORRECTION#";
const SETUP: &str = "SETUP";
/// BatchWriteItem takes at most 25 requests.
const BATCH_SIZE: usize = 25;
const BATCH_ATTEMPTS: u32 = 6;
/// Added to the update that records a sync.
const END_IMPORT: &str = "REMOVE import_started_at, import_pages_read, import_page_count";

pub struct DynamoStore {
    client: Client,
    table: String,
}

type Item = HashMap<String, AttributeValue>;

impl DynamoStore {
    pub fn new(client: Client, table: impl Into<String>) -> Self {
        Self {
            client,
            table: table.into(),
        }
    }

    /// All items of the user whose sort key starts with `prefix` (all of them for "").
    async fn items(&self, user_id: &str, prefix: &str) -> Result<Vec<Item>, StoreError> {
        let mut query = self
            .client
            .query()
            .table_name(&self.table)
            .consistent_read(true)
            .expression_attribute_values(":pk", s(&partition(user_id)));
        query = if prefix.is_empty() {
            query.key_condition_expression("pk = :pk")
        } else {
            query
                .key_condition_expression("pk = :pk AND begins_with(sk, :prefix)")
                .expression_attribute_values(":prefix", s(prefix))
        };
        query
            .into_paginator()
            .items()
            .send()
            .collect::<Result<Vec<_>, _>>()
            .await
            .map_err(backend)
    }

    async fn put_workouts(&self, user_id: &str, workouts: &[Workout]) -> Result<(), StoreError> {
        let requests = workouts
            .iter()
            .map(|workout| {
                let mut item = key(user_id, &format!("{WORKOUT}{}", workout.id));
                item.insert("data".into(), s(&to_json(workout)?));
                put_request(item)
            })
            .collect::<Result<Vec<_>, _>>()?;
        self.write(requests).await
    }

    async fn put(&self, item: Item) -> Result<(), StoreError> {
        self.client
            .put_item()
            .table_name(&self.table)
            .set_item(Some(item))
            .send()
            .await
            .map_err(backend)?;
        Ok(())
    }

    /// Writes in batches of 25, retrying what DynamoDB leaves unprocessed.
    async fn write(&self, requests: Vec<WriteRequest>) -> Result<(), StoreError> {
        for chunk in requests.chunks(BATCH_SIZE) {
            let mut pending = chunk.to_vec();
            for attempt in 0..BATCH_ATTEMPTS {
                let output = self
                    .client
                    .batch_write_item()
                    .request_items(&self.table, pending)
                    .send()
                    .await
                    .map_err(backend)?;
                pending = output
                    .unprocessed_items
                    .and_then(|mut by_table| by_table.remove(&self.table))
                    .unwrap_or_default();
                if pending.is_empty() {
                    break;
                }
                if attempt + 1 == BATCH_ATTEMPTS {
                    return Err(StoreError::Backend(
                        "DynamoDB kept items unprocessed".to_owned(),
                    ));
                }
                tokio::time::sleep(Duration::from_millis(50 << attempt)).await;
            }
        }
        Ok(())
    }
}

#[async_trait]
impl UserStore for DynamoStore {
    async fn tokens(&self, user_id: &str) -> Result<Option<Tokens>, StoreError> {
        let output = self
            .client
            .get_item()
            .table_name(&self.table)
            .consistent_read(true)
            .set_key(Some(key(user_id, TOKENS)))
            .send()
            .await
            .map_err(backend)?;
        output.item.map(|item| tokens_of(&item)).transpose()
    }

    async fn save_tokens(
        &self,
        user_id: &str,
        tokens: Tokens,
        expected_version: Option<u64>,
    ) -> Result<(), StoreError> {
        let mut item = key(user_id, TOKENS);
        item.insert("access_token".into(), s(&tokens.access_token));
        item.insert("refresh_token".into(), s(&tokens.refresh_token));
        item.insert("expires_at".into(), s(&tokens.expires_at.to_rfc3339()));
        item.insert("version".into(), n(tokens.version));
        let put = self
            .client
            .put_item()
            .table_name(&self.table)
            .set_item(Some(item));
        let put = match expected_version {
            None => put.condition_expression("attribute_not_exists(pk)"),
            Some(version) => put
                .condition_expression("version = :expected")
                .expression_attribute_values(":expected", n(version)),
        };
        match put.send().await {
            Ok(_) => Ok(()),
            Err(error)
                if error
                    .as_service_error()
                    .is_some_and(|e| e.is_conditional_check_failed_exception()) =>
            {
                Err(StoreError::Conflict)
            }
            Err(error) => Err(backend(error)),
        }
    }

    async fn account(&self, user_id: &str) -> Result<Option<Account>, StoreError> {
        let mut account = Account::default();
        let mut synced = false;
        for item in self.items(user_id, "").await? {
            let sort_key = text(&item, "sk")?;
            if sort_key == SYNC {
                synced = true;
                let state = sync_state_of(&item)?;
                account.synced_at = state.synced_at;
                account.import = state.import;
                account.templates_synced_at = optional_time(&item, "templates_synced_at")?;
                account.stale = matches!(item.get("stale"), Some(AttributeValue::Bool(true)));
            } else if sort_key == TEMPLATES {
                account.templates = templates_of(&item)?;
            } else if sort_key.starts_with(WORKOUT) {
                let workout: Workout = from_json(text(&item, "data")?)?;
                account.workouts.insert(workout.id.clone(), workout);
            }
        }
        Ok(synced.then_some(account))
    }

    async fn sync_state(&self, user_id: &str) -> Result<SyncState, StoreError> {
        let output = self
            .client
            .get_item()
            .table_name(&self.table)
            .consistent_read(true)
            .set_key(Some(key(user_id, SYNC)))
            .send()
            .await
            .map_err(backend)?;
        output
            .item
            .map_or(Ok(SyncState::default()), |item| sync_state_of(&item))
    }

    async fn save_import(
        &self,
        user_id: &str,
        workouts: Vec<Workout>,
        import: Import,
    ) -> Result<(), StoreError> {
        self.put_workouts(user_id, &workouts).await?;
        // Last, so that pages cut short are read again.
        let result = self
            .client
            .update_item()
            .table_name(&self.table)
            .set_key(Some(key(user_id, SYNC)))
            .update_expression(
                "SET import_started_at = :started, import_pages_read = :read, import_page_count = :count",
            )
            .condition_expression("attribute_not_exists(synced_at)")
            .expression_attribute_values(":started", s(&import.started_at.to_rfc3339()))
            .expression_attribute_values(":read", n(import.pages_read.into()))
            .expression_attribute_values(":count", n(import.page_count.unwrap_or(0).into()))
            .send()
            .await;
        match result {
            Ok(_) => Ok(()),
            // Another request finished the import first.
            Err(error)
                if error
                    .as_service_error()
                    .is_some_and(|e| e.is_conditional_check_failed_exception()) =>
            {
                Ok(())
            }
            Err(error) => Err(backend(error)),
        }
    }

    async fn save_sync(&self, user_id: &str, changes: SyncChanges) -> Result<(), StoreError> {
        self.put_workouts(user_id, &changes.upserted).await?;
        let deletes = changes
            .deleted
            .iter()
            .map(|id| delete_request(key(user_id, &format!("{WORKOUT}{id}"))))
            .collect::<Result<Vec<_>, _>>()?;
        self.write(deletes).await?;
        if let Some(templates) = &changes.templates {
            let mut item = key(user_id, TEMPLATES);
            item.insert(
                "data".into(),
                AttributeValue::B(Blob::new(gzip(&to_json(templates)?)?)),
            );
            self.put(item).await?;
        }
        // Last, so that a sync cut short is done again from the previous point.
        let mut update = self
            .client
            .update_item()
            .table_name(&self.table)
            .set_key(Some(key(user_id, SYNC)))
            .expression_attribute_values(":synced", s(&changes.synced_at.to_rfc3339()))
            .expression_attribute_values(":stale", AttributeValue::Bool(changes.stale));
        update = match changes.templates_synced_at {
            Some(at) => update
                .update_expression(format!(
                    "SET synced_at = :synced, stale = :stale, templates_synced_at = :templates {END_IMPORT}"
                ))
                .expression_attribute_values(":templates", s(&at.to_rfc3339())),
            None => update.update_expression(format!(
                "SET synced_at = :synced, stale = :stale {END_IMPORT}"
            )),
        };
        update.send().await.map_err(backend)?;
        Ok(())
    }

    async fn mark_stale(&self, user_id: &str) -> Result<(), StoreError> {
        let result = self
            .client
            .update_item()
            .table_name(&self.table)
            .set_key(Some(key(user_id, SYNC)))
            .update_expression("SET stale = :stale")
            .condition_expression("attribute_exists(pk)")
            .expression_attribute_values(":stale", AttributeValue::Bool(true))
            .send()
            .await;
        match result {
            Ok(_) => Ok(()),
            // Never synced: the first report syncs anyway.
            Err(error)
                if error
                    .as_service_error()
                    .is_some_and(|e| e.is_conditional_check_failed_exception()) =>
            {
                Ok(())
            }
            Err(error) => Err(backend(error)),
        }
    }

    async fn corrections(&self, user_id: &str) -> Result<BTreeMap<String, Correction>, StoreError> {
        self.items(user_id, CORRECTION)
            .await?
            .iter()
            .map(|item| {
                let template_id = text(item, "sk")?.trim_start_matches(CORRECTION).to_owned();
                let mut correction = from_json(text(item, "data")?)?;
                if let Correction::Muscles(muscles) = &mut correction {
                    upgrade_muscles(muscles);
                }
                Ok((template_id, correction))
            })
            .collect()
    }

    async fn save_correction(
        &self,
        user_id: &str,
        template_id: &str,
        correction: Correction,
    ) -> Result<(), StoreError> {
        let mut item = key(user_id, &format!("{CORRECTION}{template_id}"));
        item.insert("data".into(), s(&to_json(&correction)?));
        self.put(item).await
    }

    async fn delete_correction(&self, user_id: &str, template_id: &str) -> Result<(), StoreError> {
        self.client
            .delete_item()
            .table_name(&self.table)
            .set_key(Some(key(user_id, &format!("{CORRECTION}{template_id}"))))
            .send()
            .await
            .map_err(backend)?;
        Ok(())
    }

    async fn setup(&self, user_id: &str) -> Result<MuscleSetup, StoreError> {
        let output = self
            .client
            .get_item()
            .table_name(&self.table)
            .consistent_read(true)
            .set_key(Some(key(user_id, SETUP)))
            .send()
            .await
            .map_err(backend)?;
        let Some(item) = output.item else {
            return Ok(MuscleSetup::default());
        };
        // A list saved before muscles came from the referential's anatomy (free muscles
        // placed by hand) no longer reads: the user starts again from the default list.
        let mut setup = from_json(text(&item, "data")?).unwrap_or_else(|error| {
            tracing::warn!(%error, "muscle list in an old format, ignored");
            MuscleSetup::default()
        });
        upgrade_setup(&mut setup);
        Ok(setup)
    }

    async fn save_setup(&self, user_id: &str, setup: &MuscleSetup) -> Result<(), StoreError> {
        let mut item = key(user_id, SETUP);
        item.insert("data".into(), s(&to_json(setup)?));
        self.put(item).await
    }

    async fn delete_user(&self, user_id: &str) -> Result<(), StoreError> {
        let requests = self
            .items(user_id, "")
            .await?
            .iter()
            .map(|item| delete_request(key(user_id, text(item, "sk")?)))
            .collect::<Result<Vec<_>, _>>()?;
        self.write(requests).await
    }
}

fn partition(user_id: &str) -> String {
    format!("USER#{user_id}")
}

fn key(user_id: &str, sort_key: &str) -> Item {
    HashMap::from([
        ("pk".to_owned(), s(&partition(user_id))),
        ("sk".to_owned(), s(sort_key)),
    ])
}

fn s(value: &str) -> AttributeValue {
    AttributeValue::S(value.to_owned())
}

fn n(value: u64) -> AttributeValue {
    AttributeValue::N(value.to_string())
}

fn text<'a>(item: &'a Item, name: &str) -> Result<&'a str, StoreError> {
    item.get(name)
        .and_then(|value| value.as_s().ok())
        .map(String::as_str)
        .ok_or_else(|| StoreError::Backend(format!("attribute `{name}` missing")))
}

fn optional_time(item: &Item, name: &str) -> Result<Option<DateTime<Utc>>, StoreError> {
    item.get(name)
        .and_then(|value| value.as_s().ok())
        .map(|value| {
            DateTime::parse_from_rfc3339(value)
                .map(|t| t.with_timezone(&Utc))
                .map_err(backend)
        })
        .transpose()
}

fn number<T: std::str::FromStr>(item: &Item, name: &str) -> Option<T> {
    item.get(name)?.as_n().ok()?.parse().ok()
}

fn sync_state_of(item: &Item) -> Result<SyncState, StoreError> {
    let import = optional_time(item, "import_started_at")?.map(|started_at| Import {
        started_at,
        pages_read: number(item, "import_pages_read").unwrap_or(0),
        page_count: number(item, "import_page_count"),
    });
    Ok(SyncState {
        synced_at: optional_time(item, "synced_at")?,
        import,
    })
}

fn tokens_of(item: &Item) -> Result<Tokens, StoreError> {
    let version = number(item, "version")
        .ok_or_else(|| StoreError::Backend("attribute `version` missing".to_owned()))?;
    Ok(Tokens {
        access_token: text(item, "access_token")?.to_owned(),
        refresh_token: text(item, "refresh_token")?.to_owned(),
        expires_at: optional_time(item, "expires_at")?
            .ok_or_else(|| StoreError::Backend("attribute `expires_at` missing".to_owned()))?,
        version,
    })
}

fn templates_of(item: &Item) -> Result<Vec<ExerciseTemplate>, StoreError> {
    let blob = item
        .get("data")
        .and_then(|v| v.as_b().ok())
        .ok_or_else(|| StoreError::Backend("attribute `data` missing".to_owned()))?;
    let mut json = String::new();
    GzDecoder::new(blob.as_ref())
        .read_to_string(&mut json)
        .map_err(backend)?;
    from_json(&json)
}

fn put_request(item: Item) -> Result<WriteRequest, StoreError> {
    let put = PutRequest::builder()
        .set_item(Some(item))
        .build()
        .map_err(backend)?;
    Ok(WriteRequest::builder().put_request(put).build())
}

fn delete_request(key: Item) -> Result<WriteRequest, StoreError> {
    let delete = DeleteRequest::builder()
        .set_key(Some(key))
        .build()
        .map_err(backend)?;
    Ok(WriteRequest::builder().delete_request(delete).build())
}

fn gzip(text: &str) -> Result<Vec<u8>, StoreError> {
    let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
    encoder.write_all(text.as_bytes()).map_err(backend)?;
    encoder.finish().map_err(backend)
}

fn to_json<T: serde::Serialize + ?Sized>(value: &T) -> Result<String, StoreError> {
    serde_json::to_string(value).map_err(backend)
}

fn from_json<T: serde::de::DeserializeOwned>(json: &str) -> Result<T, StoreError> {
    serde_json::from_str(json).map_err(backend)
}

fn backend<E: std::error::Error>(error: E) -> StoreError {
    StoreError::Backend(DisplayErrorContext(error).to_string())
}
