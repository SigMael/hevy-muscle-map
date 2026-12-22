//! The DynamoDB store against DynamoDB Local. Skipped unless `DYNAMODB_ENDPOINT` is set,
//! e.g. `http://localhost:8000` (the CI starts DynamoDB Local as a service).

use std::collections::BTreeMap;
use std::env;
use std::sync::atomic::{AtomicU32, Ordering};

use aws_sdk_dynamodb::Client;
use aws_sdk_dynamodb::config::{BehaviorVersion, Credentials, Region};
use aws_sdk_dynamodb::types::{
    AttributeDefinition, BillingMode, KeySchemaElement, KeyType, ScalarAttributeType,
};
use chrono::{Duration, TimeZone, Utc};
use muscle_api::{
    Category, Correction, DynamoStore, Goals, Import, StoreError, SyncChanges, SyncState, Targets,
    Tokens, UserStore,
};
use muscle_engine::hevy::{ExerciseTemplate, Workout};
use serde_json::json;

/// Tests run in parallel: a clock reading alone gave two of them the same table.
static NEXT_TABLE: AtomicU32 = AtomicU32::new(0);

async fn store() -> Option<DynamoStore> {
    let endpoint = env::var("DYNAMODB_ENDPOINT").ok()?;
    let config = aws_sdk_dynamodb::Config::builder()
        .behavior_version(BehaviorVersion::latest())
        .region(Region::new("eu-west-3"))
        .credentials_provider(Credentials::new("local", "local", None, None, "tests"))
        .endpoint_url(endpoint)
        .build();
    let client = Client::from_conf(config);
    let table = format!(
        "test-{}-{}-{}",
        std::process::id(),
        Utc::now().timestamp_nanos_opt().unwrap(),
        NEXT_TABLE.fetch_add(1, Ordering::Relaxed)
    );
    client
        .create_table()
        .table_name(&table)
        .billing_mode(BillingMode::PayPerRequest)
        .attribute_definitions(attribute("pk"))
        .attribute_definitions(attribute("sk"))
        .key_schema(key("pk", KeyType::Hash))
        .key_schema(key("sk", KeyType::Range))
        .send()
        .await
        .unwrap();
    Some(DynamoStore::new(client, table))
}

fn attribute(name: &str) -> AttributeDefinition {
    AttributeDefinition::builder()
        .attribute_name(name)
        .attribute_type(ScalarAttributeType::S)
        .build()
        .unwrap()
}

fn key(name: &str, key_type: KeyType) -> KeySchemaElement {
    KeySchemaElement::builder()
        .attribute_name(name)
        .key_type(key_type)
        .build()
        .unwrap()
}

fn tokens(version: u64) -> Tokens {
    Tokens {
        access_token: format!("access-{version}"),
        refresh_token: format!("refresh-{version}"),
        expires_at: Utc.with_ymd_and_hms(2026, 12, 20, 12, 0, 0).unwrap(),
        version,
    }
}

fn goals(priority: u32) -> Goals {
    Goals {
        targets: Targets {
            priority,
            maintain: 4,
            low: 2,
        },
        muscles: BTreeMap::from([
            ("lats".to_owned(), Category::Priority),
            ("neck".to_owned(), Category::Ignore),
        ]),
    }
}

fn workout(id: &str) -> Workout {
    serde_json::from_value(json!({
        "id": id, "start_time": "2026-12-14T18:00:00+00:00",
        "exercises": [{ "exercise_template_id": "37FCC2BB", "title": "Curl", "sets": [{ "type": "normal", "reps": 10 }] }]
    }))
    .unwrap()
}

fn templates(count: usize) -> Vec<ExerciseTemplate> {
    (0..count)
        .map(|i| {
            serde_json::from_value(json!({
                "id": format!("T{i}"), "title": format!("Exercise {i}"), "primary_muscle_group": "biceps",
                "secondary_muscle_groups": ["forearms"], "equipment": "dumbbell", "is_custom": i % 2 == 0
            }))
            .unwrap()
        })
        .collect()
}

#[tokio::test]
async fn tokens_are_saved_only_from_the_version_read() {
    let Some(store) = store().await else { return };

    store.save_tokens("u1", tokens(0), None).await.unwrap();
    let twice = store.save_tokens("u1", tokens(0), None).await;
    store.save_tokens("u1", tokens(1), Some(0)).await.unwrap();
    let stale = store.save_tokens("u1", tokens(2), Some(0)).await;

    assert!(matches!(twice, Err(StoreError::Conflict)));
    assert!(matches!(stale, Err(StoreError::Conflict)));
    assert_eq!(store.tokens("u1").await.unwrap(), Some(tokens(1)));
}

#[tokio::test]
async fn a_sync_is_read_back_and_a_webhook_marks_it_stale() {
    let Some(store) = store().await else { return };
    let first = Utc::now() - Duration::hours(1);
    let ids: Vec<String> = (0..60).map(|i| format!("w{i}")).collect();

    assert!(store.account("u1").await.unwrap().is_none());
    store.mark_stale("u1").await.unwrap();
    store
        .save_sync(
            "u1",
            SyncChanges {
                synced_at: first,
                templates: Some(templates(900)),
                templates_synced_at: Some(first),
                upserted: ids.iter().map(|id| workout(id)).collect(),
                ..SyncChanges::default()
            },
        )
        .await
        .unwrap();
    store
        .save_sync(
            "u1",
            SyncChanges {
                synced_at: first + Duration::minutes(30),
                upserted: vec![workout("w60")],
                deleted: vec!["w0".to_owned()],
                ..SyncChanges::default()
            },
        )
        .await
        .unwrap();
    store.mark_stale("u1").await.unwrap();
    let account = store.account("u1").await.unwrap().unwrap();

    assert_eq!(account.templates.len(), 900, "gzipped in a single item");
    assert_eq!(account.workouts.len(), 60);
    assert!(account.workouts.contains_key("w60") && !account.workouts.contains_key("w0"));
    assert_eq!(
        account.templates_synced_at.map(|t| t.timestamp()),
        Some(first.timestamp())
    );
    assert!(account.stale);
}

#[tokio::test]
async fn an_import_is_kept_page_after_page_until_the_sync_that_ends_it() {
    let Some(store) = store().await else { return };
    let started_at = Utc.with_ymd_and_hms(2026, 12, 20, 12, 0, 0).unwrap();
    let import = |pages_read| Import {
        started_at,
        pages_read,
        page_count: Some(3),
    };
    assert_eq!(store.sync_state("u1").await.unwrap(), SyncState::default());

    store
        .save_import("u1", vec![workout("w1")], import(1))
        .await
        .unwrap();
    store
        .save_import("u1", vec![workout("w2")], import(3))
        .await
        .unwrap();
    let during = store.sync_state("u1").await.unwrap();
    let changes = SyncChanges {
        synced_at: started_at,
        stale: true,
        ..SyncChanges::default()
    };
    store.save_sync("u1", changes).await.unwrap();
    // A slower request of the same import: it must not open it again.
    store
        .save_import("u1", vec![workout("w1")], import(1))
        .await
        .unwrap();
    let after = store.sync_state("u1").await.unwrap();
    let account = store.account("u1").await.unwrap().unwrap();

    assert_eq!((during.synced_at, during.import), (None, Some(import(3))));
    assert_eq!((after.synced_at, after.import), (Some(started_at), None));
    assert_eq!(account.workouts.len(), 2);
    assert!(account.stale, "the next read fetches what changed since");
}

#[tokio::test]
async fn goals_are_replaced_as_a_whole() {
    let Some(store) = store().await else { return };
    assert_eq!(store.goals("u1").await.unwrap(), None);

    store.save_goals("u1", goals(12)).await.unwrap();
    store.save_goals("u1", goals(14)).await.unwrap();

    assert_eq!(store.goals("u1").await.unwrap(), Some(goals(14)));
}

#[tokio::test]
async fn forgetting_a_user_deletes_every_item_of_theirs_only() {
    let Some(store) = store().await else { return };
    for user in ["u1", "u2"] {
        store.save_tokens(user, tokens(0), None).await.unwrap();
        store.save_goals(user, goals(10)).await.unwrap();
        store
            .save_correction(user, "custom-1", Correction::SameAs("ADA8623C".to_owned()))
            .await
            .unwrap();
        store
            .save_sync(
                user,
                SyncChanges {
                    synced_at: Utc::now(),
                    upserted: (0..30).map(|i| workout(&format!("w{i}"))).collect(),
                    ..SyncChanges::default()
                },
            )
            .await
            .unwrap();
    }
    store.delete_correction("u2", "missing").await.unwrap();

    store.delete_user("u1").await.unwrap();

    assert!(store.tokens("u1").await.unwrap().is_none());
    assert!(store.account("u1").await.unwrap().is_none());
    assert!(store.corrections("u1").await.unwrap().is_empty());
    assert!(store.goals("u1").await.unwrap().is_none());
    assert!(store.goals("u2").await.unwrap().is_some());
    assert_eq!(
        store.account("u2").await.unwrap().unwrap().workouts.len(),
        30
    );
    assert_eq!(
        store.corrections("u2").await.unwrap().get("custom-1"),
        Some(&Correction::SameAs("ADA8623C".to_owned()))
    );
}
