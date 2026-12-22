//! End-to-end tests of the API against a fake Hevy (wiremock).

use std::sync::Arc;

use axum::Router;
use axum::body::Body;
use axum::http::{Request, Response, StatusCode, header};
use axum_extra::extract::cookie::Key;
use chrono::{Duration, Utc};
use hmac::{Hmac, Mac};
use http_body_util::BodyExt;
use muscle_api::{AppState, Config, Correction, MemoryStore, UserStore, router};
use serde_json::{Value, json};
use sha2::Sha256;
use tower::ServiceExt;
use wiremock::matchers::{body_string_contains, header as header_is, method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

const CLIENT_SECRET: &str = "client-secret";
const DUMBBELL_CURL: &str = "37FCC2BB";

struct TestApp {
    app: Router,
    store: Arc<MemoryStore>,
    hevy: MockServer,
    cookies: Vec<String>,
}

impl TestApp {
    async fn start() -> Self {
        let hevy = MockServer::start().await;
        let config = Config {
            client_id: "client-id".to_owned(),
            client_secret: CLIENT_SECRET.to_owned(),
            redirect_uri: "https://app.test/auth/callback".to_owned(),
            hevy_api_url: hevy.uri(),
            hevy_auth_url: hevy.uri(),
            cookie_key: Key::generate(),
            secure_cookies: false,
            origin_secret: None,
        };
        let store = Arc::new(MemoryStore::default());
        let app = router(AppState::new(config, store.clone()));
        Self {
            app,
            store,
            hevy,
            cookies: Vec::new(),
        }
    }

    /// Sends a request with the cookies received so far, and keeps the ones it sets.
    async fn send(&mut self, request: Request<Body>) -> Response<Body> {
        let mut request = request;
        if !self.cookies.is_empty() {
            request
                .headers_mut()
                .insert(header::COOKIE, self.cookies.join("; ").parse().unwrap());
        }
        let response = self.app.clone().oneshot(request).await.unwrap();
        for set_cookie in response.headers().get_all(header::SET_COOKIE) {
            let pair = set_cookie
                .to_str()
                .unwrap()
                .split(';')
                .next()
                .unwrap()
                .to_owned();
            let name = pair.split('=').next().unwrap().to_owned();
            self.cookies.retain(|c| !c.starts_with(&format!("{name}=")));
            if !pair.ends_with('=') {
                self.cookies.push(pair);
            }
        }
        response
    }

    async fn get(&mut self, uri: &str) -> Response<Body> {
        self.send(Request::get(uri).body(Body::empty()).unwrap())
            .await
    }

    /// Goes through the whole OAuth flow; Hevy grants tokens valid `expires_in` seconds.
    async fn connect(&mut self, expires_in: i64) {
        Mock::given(method("POST"))
            .and(path("/api/token"))
            .and(body_string_contains("grant_type=authorization_code"))
            .and(body_string_contains("code=the-code"))
            .and(body_string_contains(format!("client_secret={CLIENT_SECRET}")))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "access_token": "access-1", "token_type": "Bearer", "expires_in": expires_in,
                "refresh_token": "refresh-1", "user_id": "user-1", "username": "lifter", "profile_pic": null
            })))
            .expect(1)
            .mount(&self.hevy)
            .await;
        let login = self.get("/auth/login").await;
        let state = state_param(&login);
        let callback = self
            .get(&format!("/auth/callback?code=the-code&state={state}"))
            .await;
        assert_eq!(callback.status(), StatusCode::SEE_OTHER);
        assert_eq!(callback.headers()[header::LOCATION], "/");
    }

    /// Carries the first import on, once; gives its progress.
    async fn sync(&mut self) -> Response<Body> {
        self.send(Request::post("/api/sync").body(Body::empty()).unwrap())
            .await
    }

    /// Pages of one workout each, `count` of them, the first one the most recent.
    async fn mount_history(&self, count: u32) {
        for page in 1..=count {
            Mock::given(method("GET"))
                .and(path("/v1/workouts"))
                .and(query_param("page", page.to_string()))
                .respond_with(workouts_page(page, count))
                .expect(1)
                .with_priority(10)
                .mount(&self.hevy)
                .await;
        }
        self.mount_templates().await;
    }

    async fn mount_account(&self, access_token: &str, workouts: Value) {
        Mock::given(method("GET"))
            .and(path("/v1/workouts"))
            .and(header_is(
                "authorization",
                format!("Bearer {access_token}").as_str(),
            ))
            .respond_with(
                ResponseTemplate::new(200)
                    .set_body_json(json!({ "page": 1, "page_count": 1, "workouts": workouts })),
            )
            .expect(1)
            .mount(&self.hevy)
            .await;
        self.mount_templates().await;
    }

    async fn mount_templates(&self) {
        Mock::given(method("GET"))
            .and(path("/v1/exercise_templates"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "page": 1, "page_count": 1, "exercise_templates": [{
                "id": DUMBBELL_CURL, "title": "Bicep Curl (Dumbbell)", "type": "weight_reps",
                "primary_muscle_group": "biceps", "secondary_muscle_groups": [], "equipment": "dumbbell", "is_custom": false
            }]})))
            .expect(1)
            .mount(&self.hevy)
            .await;
    }
}

fn state_param(login: &Response<Body>) -> String {
    let location = login.headers()[header::LOCATION].to_str().unwrap();
    location.split("state=").nth(1).unwrap().to_owned()
}

fn workouts_page(page: u32, count: u32) -> ResponseTemplate {
    let workout = curl_workout(&format!("w{page}"), i64::from(page), 1);
    ResponseTemplate::new(200)
        .set_body_json(json!({ "page": page, "page_count": count, "workouts": [workout] }))
}

fn curl_workout(id: &str, days_ago: i64, sets: usize) -> Value {
    let start = (Utc::now() - Duration::days(days_ago)).to_rfc3339();
    let sets: Vec<_> = (0..sets)
        .map(|_| json!({ "type": "normal", "reps": 10, "weight_kg": 14.0 }))
        .collect();
    json!({ "id": id, "title": "Arms", "start_time": start, "exercises": [{
        "exercise_template_id": DUMBBELL_CURL, "title": "Bicep Curl (Dumbbell)", "sets": sets
    }]})
}

async fn json_body(response: Response<Body>) -> Value {
    serde_json::from_slice(&response.into_body().collect().await.unwrap().to_bytes()).unwrap()
}

fn muscle(report: &Value, id: &str) -> f64 {
    report["muscles"]
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["id"] == id)
        .unwrap()["sets_per_week"]
        .as_f64()
        .unwrap()
}

#[tokio::test]
async fn login_sends_the_user_to_hevy_with_a_state_to_check() {
    let mut test = TestApp::start().await;

    let login = test.get("/auth/login").await;

    assert_eq!(login.status(), StatusCode::SEE_OTHER);
    let location = login.headers()[header::LOCATION].to_str().unwrap();
    assert!(location.starts_with(&format!(
        "{}/oauth/authorize?client_id=client-id&redirect_uri=",
        test.hevy.uri()
    )));
    assert_eq!(state_param(&login).len(), 64);
    assert!(test.cookies.iter().any(|c| c.starts_with("oauth_state=")));
}

#[tokio::test]
async fn the_callback_refuses_a_state_it_did_not_issue() {
    let mut test = TestApp::start().await;
    test.get("/auth/login").await;

    let callback = test.get("/auth/callback?code=the-code&state=forged").await;

    assert_eq!(callback.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn a_connected_user_gets_their_report_and_a_second_report_reuses_the_sync() {
    let mut test = TestApp::start().await;
    test.connect(3600).await;
    test.mount_account("access-1", json!([curl_workout("w1", 25, 3)]))
        .await;
    let sync = json_body(test.sync().await).await;

    let first = test.get("/api/report?weeks=4").await;
    let second = test.get("/api/report?weeks=4").await;

    assert_eq!(sync["done"], true);
    assert_eq!(first.status(), StatusCode::OK);
    let report = json_body(first).await;
    assert_eq!(report["working_sets"], 3);
    assert_eq!(
        muscle(&report, "biceps_brachii"),
        0.75,
        "3 sets over 4 weeks"
    );
    assert_eq!(muscle(&report, "brachialis"), 0.56, "3 × 0.75 over 4 weeks");
    let weekly_sets: Vec<_> = report["by_week"]
        .as_array()
        .unwrap()
        .iter()
        .map(|week| week["working_sets"].as_u64().unwrap())
        .collect();
    assert_eq!(weekly_sets, [3, 0, 0, 0], "oldest week first");
    let biceps = report["muscles"]
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["id"] == "biceps_brachii")
        .unwrap();
    assert_eq!(biceps["by_week"], json!([3.0, 0.0, 0.0, 0.0]));
    assert_eq!(
        second.status(),
        StatusCode::OK,
        "served from the stored copy: Hevy's mocks expect one call each"
    );
}

#[tokio::test]
async fn a_long_history_is_imported_page_by_page_before_the_first_report() {
    let mut test = TestApp::start().await;
    test.connect(3600).await;
    test.mount_history(11).await;

    let too_early = test.get("/api/report").await;
    let sync = json_body(test.sync().await).await;
    let again = json_body(test.sync().await).await;
    let report = json_body(test.get("/api/report?weeks=12").await).await;

    assert_eq!(too_early.status(), StatusCode::CONFLICT);
    assert_eq!(json_body(too_early).await["error"], "not_synced");
    assert_eq!(
        (&sync["done"], &again["done"]),
        (&json!(true), &json!(true))
    );
    assert_eq!(report["workouts"], 11);
    assert_eq!(
        report["averaged_weeks"], 2,
        "11 days of training, not 12 weeks"
    );
}

#[tokio::test]
async fn an_interrupted_import_keeps_its_pages_and_resumes_where_it_stopped() {
    let mut test = TestApp::start().await;
    test.connect(3600).await;
    test.mount_history(7).await;
    // Page 6 fails through all the retries of two calls, then answers.
    Mock::given(method("GET"))
        .and(path("/v1/workouts"))
        .and(query_param("page", "6"))
        .respond_with(ResponseTemplate::new(503).insert_header("retry-after", "0"))
        .up_to_n_times(6)
        .with_priority(1)
        .mount(&test.hevy)
        .await;
    // Page 7 is read along with page 6 each time.
    Mock::given(method("GET"))
        .and(path("/v1/workouts"))
        .and(query_param("page", "7"))
        .respond_with(workouts_page(7, 7))
        .with_priority(1)
        .up_to_n_times(2)
        .mount(&test.hevy)
        .await;

    let interrupted = json_body(test.sync().await).await;
    let failed = test.sync().await;
    let resumed = json_body(test.sync().await).await;
    let report = json_body(test.get("/api/report").await).await;

    assert_eq!(
        interrupted,
        json!({ "done": false, "pages_read": 5, "page_count": 7 })
    );
    assert_eq!(failed.status(), StatusCode::BAD_GATEWAY);
    assert_eq!(json_body(failed).await["error"], "hevy_unavailable");
    assert_eq!(resumed["done"], true);
    assert_eq!(report["workouts"], 7);
}

#[tokio::test]
async fn waits_and_asks_again_when_hevy_limits_the_rate() {
    let mut test = TestApp::start().await;
    test.connect(3600).await;
    Mock::given(method("GET"))
        .and(path("/v1/workouts"))
        .respond_with(ResponseTemplate::new(429).insert_header("retry-after", "0"))
        .up_to_n_times(2)
        .with_priority(1)
        .mount(&test.hevy)
        .await;
    test.mount_history(1).await;

    let sync = json_body(test.sync().await).await;

    assert_eq!(sync["done"], true);
}

#[tokio::test]
async fn an_expired_token_is_refreshed_and_the_new_refresh_token_kept() {
    let mut test = TestApp::start().await;
    test.connect(0).await;
    Mock::given(method("POST"))
        .and(path("/api/token"))
        .and(body_string_contains("grant_type=refresh_token"))
        .and(body_string_contains("refresh_token=refresh-1"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "access_token": "access-2", "token_type": "Bearer", "expires_in": 3600, "refresh_token": "refresh-2"
        })))
        .expect(1)
        .mount(&test.hevy)
        .await;
    test.mount_account("access-2", json!([curl_workout("w1", 1, 3)]))
        .await;

    test.sync().await;
    let report = test.get("/api/report").await;

    assert_eq!(report.status(), StatusCode::OK);
    let tokens = test.store.tokens("user-1").await.unwrap().unwrap();
    assert_eq!(
        (tokens.refresh_token.as_str(), tokens.version),
        ("refresh-2", 1)
    );
}

#[tokio::test]
async fn a_signed_webhook_makes_the_next_report_fetch_the_new_workouts() {
    let mut test = TestApp::start().await;
    test.connect(3600).await;
    test.mount_account("access-1", json!([curl_workout("w1", 1, 3)]))
        .await;
    test.sync().await;
    test.get("/api/report").await;
    Mock::given(method("GET"))
        .and(path("/v1/workouts/events"))
        .and(query_param("page", "1"))
        .respond_with(ResponseTemplate::new(200).set_body_json(
            json!({ "page": 1, "page_count": 1, "events": [
                { "type": "updated", "workout": curl_workout("w2", 0, 2) },
                { "type": "deleted", "id": "w1", "deleted_at": Utc::now().to_rfc3339() }
            ]}),
        ))
        .expect(1)
        .mount(&test.hevy)
        .await;
    let body = br#"{"type":"workout.created","workoutId":"w2","userId":"user-1"}"#.to_vec();

    let unsigned = test
        .send(
            Request::post("/webhooks/hevy")
                .body(Body::from(body.clone()))
                .unwrap(),
        )
        .await;
    let signed = test
        .send(
            Request::post("/webhooks/hevy")
                .header("hevy-signature", sign(&body))
                .body(Body::from(body))
                .unwrap(),
        )
        .await;
    let report = json_body(test.get("/api/report").await).await;

    assert_eq!(unsigned.status(), StatusCode::UNAUTHORIZED);
    assert_eq!(signed.status(), StatusCode::OK);
    assert_eq!(report["working_sets"], 2, "w1 deleted, w2 added");
}

#[tokio::test]
async fn forgetting_me_deletes_tokens_and_data_and_ends_the_session() {
    let mut test = TestApp::start().await;
    test.connect(3600).await;

    let forget = test
        .send(Request::delete("/api/me").body(Body::empty()).unwrap())
        .await;
    let report = test.get("/api/report").await;

    assert_eq!(forget.status(), StatusCode::NO_CONTENT);
    assert!(test.store.tokens("user-1").await.unwrap().is_none());
    assert_eq!(report.status(), StatusCode::UNAUTHORIZED);
}

fn sign(body: &[u8]) -> String {
    let mut mac = Hmac::<Sha256>::new_from_slice(CLIENT_SECRET.as_bytes()).unwrap();
    mac.update(body);
    format!("sha256={}", hex::encode(mac.finalize().into_bytes()))
}

/// Connects a user who did 3 sets of a custom cable curl over three weeks ago; Hevy also
/// knows the built-in one.
async fn connect_with_a_custom_curl(test: &mut TestApp) {
    test.connect(3600).await;
    let start = (Utc::now() - Duration::days(25)).to_rfc3339();
    let sets: Vec<_> = (0..3)
        .map(|_| json!({ "type": "normal", "reps": 12, "weight_kg": 20.0 }))
        .collect();
    Mock::given(method("GET"))
        .and(path("/v1/workouts"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "page": 1, "page_count": 1, "workouts": [{
            "id": "w1", "start_time": start,
            "exercises": [{ "exercise_template_id": "custom-1", "title": "Curl poulie avec cuff", "sets": sets }]
        }]})))
        .expect(1)
        .mount(&test.hevy)
        .await;
    Mock::given(method("GET"))
        .and(path("/v1/exercise_templates"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "page": 1, "page_count": 1, "exercise_templates": [
            { "id": "ADA8623C", "title": "Bicep Curl (Cable)", "primary_muscle_group": "biceps",
              "secondary_muscle_groups": [], "equipment": "machine", "is_custom": false },
            { "id": "custom-1", "title": "Curl poulie avec cuff", "primary_muscle_group": "biceps",
              "secondary_muscle_groups": [], "equipment": "machine", "is_custom": true }
        ]})))
        .expect(1)
        .mount(&test.hevy)
        .await;
    assert_eq!(json_body(test.sync().await).await["done"], true);
}

fn put_correction(id: &str, body: Value) -> Request<Body> {
    Request::put(format!("/api/corrections/{id}"))
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(body.to_string()))
        .unwrap()
}

fn exercise<'v>(list: &'v Value, id: &str) -> &'v Value {
    list["exercises"]
        .as_array()
        .unwrap()
        .iter()
        .find(|e| e["template_id"] == id)
        .unwrap_or_else(|| panic!("{id} is listed"))
}

#[tokio::test]
async fn a_custom_exercise_gets_suggestions_and_a_correction_replaces_the_estimate() {
    let mut test = TestApp::start().await;
    connect_with_a_custom_curl(&mut test).await;

    let customs = json_body(test.get("/api/custom-exercises").await).await;
    let estimated = json_body(test.get("/api/report?weeks=4").await).await;
    let unknown_muscle = test
        .send(put_correction(
            "custom-1",
            json!({ "muscles": { "biceps": 1.0 } }),
        ))
        .await;
    let no_muscle = test
        .send(put_correction("custom-1", json!({ "muscles": {} })))
        .await;
    let built_in = test
        .send(put_correction("ADA8623C", json!({ "same_as": "ADA8623C" })))
        .await;
    let accepted = test
        .send(put_correction("custom-1", json!({ "same_as": "ADA8623C" })))
        .await;
    let corrected = json_body(test.get("/api/report?weeks=4").await).await;

    assert_eq!(customs["muscles"].as_array().unwrap().len(), 31);
    let custom = &customs["exercises"][0];
    assert_eq!(custom["template_id"], "custom-1");
    assert_eq!(custom["working_sets"], 3);
    assert_eq!(
        custom["muscles"],
        json!({ "biceps_brachii": 1.0, "brachialis": 0.75, "brachioradialis": 0.25 }),
        "the cable curl its title matches, until confirmed"
    );
    assert_eq!(custom["source"], "guess");
    assert_eq!(custom["suggestions"][0]["template_id"], "ADA8623C");
    let share = |report: &Value| {
        report["muscles"]
            .as_array()
            .unwrap()
            .iter()
            .find(|m| m["id"] == "biceps_brachii")
            .unwrap()["estimated_share"]
            .as_f64()
            .unwrap()
    };
    assert_eq!(share(&estimated), 1.0);
    assert_eq!(unknown_muscle.status(), StatusCode::BAD_REQUEST);
    assert_eq!(no_muscle.status(), StatusCode::BAD_REQUEST);
    assert_eq!(built_in.status(), StatusCode::BAD_REQUEST);
    assert_eq!(accepted.status(), StatusCode::NO_CONTENT);
    assert_eq!(share(&corrected), 0.0);
    assert_eq!(
        muscle(&corrected, "brachialis"),
        0.56,
        "the cable curl's profile now applies"
    );
}

#[tokio::test]
async fn accepted_suggestions_are_saved_all_at_once_or_not_at_all() {
    let mut test = TestApp::start().await;
    connect_with_a_custom_curl(&mut test).await;
    let put_all = |body: Value| {
        Request::put("/api/corrections")
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(body.to_string()))
            .unwrap()
    };

    let one_invalid = test
        .send(put_all(json!({
            "custom-1": { "same_as": "ADA8623C" },
            "ADA8623C": { "same_as": "ADA8623C" }
        })))
        .await;
    let after_refusal = json_body(test.get("/api/custom-exercises").await).await;
    let empty = test.send(put_all(json!({}))).await;
    let accepted = test
        .send(put_all(json!({ "custom-1": { "same_as": "ADA8623C" } })))
        .await;
    let after = json_body(test.get("/api/custom-exercises").await).await;

    assert_eq!(one_invalid.status(), StatusCode::BAD_REQUEST);
    assert_eq!(
        after_refusal["exercises"][0]["correction"],
        Value::Null,
        "nothing saved"
    );
    assert_eq!(empty.status(), StatusCode::BAD_REQUEST);
    assert_eq!(accepted.status(), StatusCode::NO_CONTENT);
    assert_eq!(
        after["exercises"][0]["correction"],
        json!({ "same_as": "ADA8623C" })
    );
    assert_eq!(after["exercises"][0]["source"], "correction");
}

#[tokio::test]
async fn goals_come_with_what_they_are_compared_to_and_go_with_the_user() {
    let mut test = TestApp::start().await;
    let put_goals = |priority: u32| {
        let goals = json!({
            "targets": { "priority": priority, "maintain": 4, "low": 2 },
            "muscles": { "lats": "priority", "neck": "ignore", "mid_back": "low" }
        });
        Request::put("/api/goals")
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(goals.to_string()))
            .unwrap()
    };
    let nobody = test.send(put_goals(12)).await;
    connect_with_a_custom_curl(&mut test).await;

    let before = json_body(test.get("/api/report").await).await;
    let refused = test.send(put_goals(0)).await;
    let saved = test.send(put_goals(12)).await;
    let report = json_body(test.get("/api/report").await).await;
    let library = json_body(test.get("/api/exercises").await).await;

    assert_eq!(nobody.status(), StatusCode::UNAUTHORIZED);
    assert_eq!(before["goals"], Value::Null);
    assert_eq!(refused.status(), StatusCode::BAD_REQUEST);
    assert_eq!(saved.status(), StatusCode::NO_CONTENT);
    let expected = json!({
        "targets": { "priority": 12, "maintain": 4, "low": 2 },
        "muscles": { "lats": "priority", "neck": "ignore" }
    });
    assert_eq!(
        report["goals"], expected,
        "without the muscle no longer listed"
    );
    assert_eq!(library["goals"], expected);

    test.store.delete_user("user-1").await.unwrap();
    let late = test.send(put_goals(12)).await;
    assert_eq!(late.status(), StatusCode::CONFLICT);
    assert!(test.store.goals("user-1").await.unwrap().is_none());
}

#[tokio::test]
async fn the_library_ranks_every_exercise_by_muscle_with_the_users_own_choices() {
    let mut test = TestApp::start().await;
    connect_with_a_custom_curl(&mut test).await;

    let before = json_body(test.get("/api/exercises?weeks=4").await).await;
    let own_muscles = test
        .send(put_correction(
            "custom-1",
            json!({ "muscles": { "brachialis": 1.0, "brachioradialis": 0.5 } }),
        ))
        .await;
    let after = json_body(test.get("/api/exercises?weeks=4").await).await;
    let customs = json_body(test.get("/api/custom-exercises").await).await;

    assert_eq!(before["weeks"], 4);
    assert_eq!(before["muscles"].as_array().unwrap().len(), 31);
    assert_eq!(
        muscle(&before, "biceps_brachii"),
        0.75,
        "3 estimated sets over 4 weeks, as in the report"
    );
    assert!(before["exercises"].as_array().unwrap().len() > 400);
    let built_in = exercise(&before, "ADA8623C");
    assert_eq!(built_in["title"], "Bicep Curl (Cable)");
    assert_eq!(built_in["source"], "curated");
    assert_eq!(built_in["custom"], false);
    assert_eq!(built_in["equipment"], "machine");
    assert_eq!(built_in["working_sets"], 0);
    let snatch = exercise(&before, "FB09C938");
    assert_eq!(
        snatch["title"], "Snatch",
        "the catalog's title when Hevy's is unknown"
    );
    let without_muscles: Vec<_> = before["exercises"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|e| e["muscles"].as_object().unwrap().is_empty())
        .map(|e| e["title"].as_str().unwrap())
        .collect();
    assert_eq!(
        without_muscles,
        [
            "Clean",
            "Clean and Jerk",
            "Hang Clean",
            "Hang Snatch",
            "Power Clean",
            "Power Snatch",
            "Press Under",
            "Snatch",
            "Split Jerk"
        ],
        "weightlifting is listed to match custom variants; cardio and mobility are left out"
    );
    let custom = exercise(&before, "custom-1");
    assert_eq!(
        custom["source"], "guess",
        "counted as the built-in exercise its title matches until confirmed"
    );
    assert_eq!(custom["custom"], true);
    assert_eq!(custom["working_sets"], 3);

    assert_eq!(own_muscles.status(), StatusCode::NO_CONTENT);
    let custom = exercise(&after, "custom-1");
    assert_eq!(custom["source"], "correction");
    assert_eq!(
        custom["muscles"],
        json!({ "brachialis": 1.0, "brachioradialis": 0.5 })
    );
    assert_eq!(muscle(&after, "brachialis"), 0.75);
    assert_eq!(muscle(&after, "biceps_brachii"), 0.0);
    assert_eq!(
        customs["exercises"][0]["correction"],
        json!({ "muscles": { "brachialis": 1.0, "brachioradialis": 0.5 } })
    );
}

#[tokio::test]
async fn only_custom_exercises_take_a_correction() {
    let mut test = TestApp::start().await;
    connect_with_a_custom_curl(&mut test).await;
    let muscles = json!({ "muscles": { "brachialis": 1.0 } });
    // Saved when built-in exercises could be changed too.
    test.store
        .save_correction(
            "user-1",
            "ADA8623C",
            serde_json::from_value(muscles.clone()).unwrap(),
        )
        .await
        .unwrap();

    let built_in = test.send(put_correction("ADA8623C", muscles)).await;
    let library = json_body(test.get("/api/exercises?weeks=4").await).await;

    assert_eq!(built_in.status(), StatusCode::BAD_REQUEST);
    let curl = exercise(&library, "ADA8623C");
    assert_eq!(curl["source"], "curated");
    assert_eq!(curl["muscles"]["biceps_brachii"], 1.0);
}

#[tokio::test]
async fn a_correction_that_no_longer_resolves_is_to_make_again() {
    let mut test = TestApp::start().await;
    connect_with_a_custom_curl(&mut test).await;
    test.store
        .save_correction(
            "user-1",
            "custom-1",
            Correction::Muscles([("my-merged-muscle".to_owned(), 1.0)].into()),
        )
        .await
        .unwrap();

    let customs = json_body(test.get("/api/custom-exercises").await).await;

    assert_eq!(customs["exercises"][0]["correction"], Value::Null);
    assert_eq!(customs["exercises"][0]["source"], "guess");
}

#[tokio::test]
async fn routines_come_with_what_each_exercise_counts_for() {
    let mut test = TestApp::start().await;
    connect_with_a_custom_curl(&mut test).await;
    let sets = |kinds: &[&str]| -> Vec<Value> {
        kinds
            .iter()
            .map(|kind| json!({ "type": kind, "reps": null, "rep_range": { "start": 8, "end": 12 } }))
            .collect()
    };
    let page = json!({ "page": 1, "page_count": 1, "routines": [
        { "id": "r1", "title": "Arms", "folder_id": 7, "updated_at": "2026-12-15T20:40:55.071Z", "exercises": [
            { "exercise_template_id": "ADA8623C", "title": "Bicep Curl (Cable)", "sets": sets(&["warmup", "normal", "dropset"]) },
            { "exercise_template_id": "custom-new", "title": "Curl poulie lent", "sets": sets(&["normal"]) }
        ]},
        { "id": "r2", "title": "Notes only", "folder_id": null, "exercises": [] }
    ]});
    Mock::given(method("GET"))
        .and(path("/v1/routines"))
        .and(header_is("authorization", "Bearer access-1"))
        .respond_with(ResponseTemplate::new(200).set_body_json(page))
        .mount(&test.hevy)
        .await;
    let folders = json!({ "page": 1, "page_count": 1, "routine_folders": [
        { "id": 8, "index": 1, "title": "Old" }, { "id": 7, "index": 0, "title": "Now" }
    ]});
    Mock::given(method("GET"))
        .and(path("/v1/routine_folders"))
        .respond_with(ResponseTemplate::new(200).set_body_json(folders))
        .mount(&test.hevy)
        .await;
    // Created since the last sync: the templates are read again.
    Mock::given(method("GET"))
        .and(path("/v1/exercise_templates"))
        .respond_with(ResponseTemplate::new(200).set_body_json(
            json!({ "page": 1, "page_count": 1, "exercise_templates": [
                { "id": "ADA8623C", "title": "Bicep Curl (Cable)", "primary_muscle_group": "biceps",
                  "secondary_muscle_groups": [], "equipment": "machine", "is_custom": false },
                { "id": "custom-1", "title": "Curl poulie avec cuff", "primary_muscle_group": "biceps",
              "secondary_muscle_groups": [], "equipment": "machine", "is_custom": true },
            { "id": "custom-new", "title": "Curl poulie lent", "primary_muscle_group": "biceps",
                  "secondary_muscle_groups": [], "equipment": "machine", "is_custom": true }
            ]}),
        ))
        .with_priority(1)
        .expect(1)
        .mount(&test.hevy)
        .await;

    let first = json_body(test.get("/api/routines").await).await;
    let second = json_body(test.get("/api/routines").await).await;

    assert_eq!(first, second, "the new template was kept");
    let titles: Vec<_> = first["folders"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f["title"].as_str().unwrap())
        .collect();
    assert_eq!(titles, ["Now", "Old"]);
    assert_eq!(first["routines"].as_array().unwrap().len(), 1);
    let arms = &first["routines"][0];
    assert_eq!(arms["folder_id"], 7);
    assert_eq!(arms["exercises"][0]["working_sets"], 2, "warm-ups left out");
    assert_eq!(arms["exercises"][0]["muscles"]["biceps_brachii"], 1.0);
    assert_eq!(arms["exercises"][1]["source"], "guess");
    assert_eq!(arms["exercises"][1]["muscles"]["brachialis"], 0.75);
    // 3 sets over the 4 weeks since the first workout.
    assert_eq!(first["averaged_weeks"], 4);
    assert_eq!(muscle(&first, "biceps_brachii"), 0.75);
    assert_eq!(first["recent"], json!([]), "only without routines");

    // Planned but never done: listed when asked for, to be matched before the session.
    let titles = |customs: &Value| -> Vec<(String, u64)> {
        customs["exercises"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| {
                let title = e["title"].as_str().unwrap().to_owned();
                (title, e["working_sets"].as_u64().unwrap())
            })
            .collect()
    };
    let done = json_body(test.get("/api/custom-exercises").await).await;
    let planned = test.get("/api/custom-exercises?planned=custom-new,ADA8623C");
    let planned = json_body(planned.await).await;
    assert_eq!(titles(&done), [("Curl poulie avec cuff".to_owned(), 3)]);
    assert_eq!(
        titles(&planned),
        [
            ("Curl poulie avec cuff".to_owned(), 3),
            ("Curl poulie lent".to_owned(), 0)
        ]
    );
    assert_eq!(planned["exercises"][1]["source"], "guess");
}

#[tokio::test]
async fn without_the_permission_or_any_routine_the_last_sessions_stand_in() {
    let mut test = TestApp::start().await;
    connect_with_a_custom_curl(&mut test).await;
    for route in ["/v1/routines", "/v1/routine_folders"] {
        Mock::given(method("GET"))
            .and(path(route))
            .respond_with(ResponseTemplate::new(403))
            .mount(&test.hevy)
            .await;
    }

    let body = json_body(test.get("/api/routines").await).await;

    assert_eq!(body["routines_allowed"], false);
    assert_eq!(body["routines"], json!([]));
    let session = &body["recent"][0];
    assert_eq!(body["recent"].as_array().unwrap().len(), 1);
    assert_eq!(session["title"], "");
    assert_eq!(session["exercises"][0]["working_sets"], 3);
    assert_eq!(session["exercises"][0]["source"], "guess");
}

#[tokio::test]
async fn on_aws_only_requests_through_cloudfront_are_served() {
    let config = Config {
        client_id: "client-id".to_owned(),
        client_secret: CLIENT_SECRET.to_owned(),
        redirect_uri: "https://app.test/auth/callback".to_owned(),
        hevy_api_url: "http://unused".to_owned(),
        hevy_auth_url: "http://unused".to_owned(),
        cookie_key: Key::generate(),
        secure_cookies: true,
        origin_secret: Some("from-cloudfront".to_owned()),
    };
    let app = router(AppState::new(config, Arc::new(MemoryStore::default())));
    let login = |secret: Option<&str>| {
        let request = Request::get("/auth/login");
        let request = match secret {
            Some(value) => request.header("x-origin-verify", value),
            None => request,
        };
        request.body(Body::empty()).unwrap()
    };

    let direct = app.clone().oneshot(login(None)).await.unwrap();
    let forged = app.clone().oneshot(login(Some("guess"))).await.unwrap();
    let through_cloudfront = app.oneshot(login(Some("from-cloudfront"))).await.unwrap();

    assert_eq!(direct.status(), StatusCode::FORBIDDEN);
    assert_eq!(forged.status(), StatusCode::FORBIDDEN);
    assert_eq!(through_cloudfront.status(), StatusCode::SEE_OTHER);
}
