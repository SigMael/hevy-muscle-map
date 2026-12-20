# Hevy muscle map (working title)

Hevy attributes every exercise to one of 20 fixed muscle groups: "biceps" covers the biceps
brachii, the brachialis and the brachioradialis, and "shoulders" mixes front, side and rear
delts. This project keeps Hevy as the place where workouts are logged, and recomputes where
the work went with a finer muscle referential and weighted contributions per exercise.

## Layout

- `data/muscles.toml`: the 28 muscles tracked, each tied to the Hevy group it is counted under.
- `data/exercises.toml`: how each Hevy built-in exercise contributes to those muscles
  (fractional sets: 1 = target muscle, 0.5 = significant synergist...).
  Olympic weightlifting movements also carry a family (snatch, clean, jerk, pull...):
  they get their own view, and the competition lifts stay out of the muscle map by default.
- `data/fallback.toml`: profile used for exercises with no mapping (custom exercises),
  derived from Hevy's primary and secondary groups and flagged as estimated.
- `crates/muscle-engine`: the computation, as a library, and the suggestions that match
  a custom exercise to the built-in exercise whose mapping fits best.
- `crates/muscle-cli`: runs the engine on a local export of a Hevy account.

## Run it on your own data

Export your exercise templates and workouts from the Hevy API as JSON arrays into `local/`
(ignored by git: it is personal data), then:

```sh
# Sets per muscle over the last 12 weeks
cargo run -p muscle-cli -- report --weeks 12

# Suggestions for your custom exercises; keep the confident ones as your own corrections
cargo run -p muscle-cli -- suggest --weeks 52 --accept high --write local/overrides.toml
cargo run -p muscle-cli -- report --weeks 12 --overrides local/overrides.toml
```

The default paths are `data/`, `local/templates.json` and `local/workouts.json`; see `--help`.

## API

`crates/muscle-api` is the web back end (axum), runnable as a plain HTTP server or on AWS
Lambda. It connects a Hevy account through OAuth, keeps a minimal copy of the user's
workouts in sync (full fetch first, then `/v1/workouts/events`), and serves the report.

| Route | |
|---|---|
| `GET /auth/login`, `GET /auth/callback` | Hevy OAuth (state checked, client secret kept server side) |
| `POST /auth/logout` | Ends the session |
| `GET /api/report?weeks=12` | Muscle report, weightlifting view, Hevy's own split for comparison |
| `GET /api/exercises?weeks=12` | Every exercise that trains a muscle, with its weights and the user's sets over the period |
| `GET /api/custom-exercises?weeks=52` | The user's custom exercises, most used first, with what they count for now and suggested built-in matches |
| `PUT /api/corrections/{id}` | `{"same_as": "<built-in id>"}` or `{"muscles": {...}}` for a custom exercise |
| `DELETE /api/corrections/{id}` | Back to the estimate from Hevy's groups |
| `DELETE /api/me` | Deletes the user's tokens, data and corrections |
| `POST /webhooks/hevy` | Hevy's new-workout notification, HMAC-checked |

Configuration comes from the environment: `HEVY_CLIENT_ID`, `HEVY_CLIENT_SECRET`,
`HEVY_REDIRECT_URI`, `COOKIE_KEY` (64+ bytes, hex), and optionally `HEVY_API_URL`,
`HEVY_AUTH_URL`, `SECURE_COOKIES=false` for local HTTP, `PORT`.

```sh
cargo run -p muscle-api
```

Locally the data is kept in memory; on AWS (`PARAMETERS_PREFIX` set) settings come from SSM and
data from DynamoDB. Store tests run against DynamoDB Local when `DYNAMODB_ENDPOINT` is set.

## Web front

`web/` is the Angular app: front and back body map coloured by sets per week, every
muscle as a bar, Hevy's groups split into the muscles they hide, the weightlifting view.
Each muscle has its own page: where its sets come from, and every exercise that trains it,
by level (target, strong, synergist, minor), yours first. Custom exercises are matched to
built-in ones, or given their muscles by hand in an editor. English and French, light and
dark. `/demo` runs on a made-up year of training. See `web/README.md`.

## Deployment (AWS)

Serverless from end to end, so it costs nothing while nobody uses it, and nothing has to be
woken up: the API is a Rust Lambda that starts on each request in a fraction of a second.

```
browser ─▶ CloudFront ─┬─▶ S3 (private): the Angular front
                       └─▶ /api/*, /auth/*, /webhooks/* ─▶ Lambda function URL (Rust, arm64)
                                                            ├─▶ DynamoDB (one table, paid per request)
                                                            └─▶ SSM Parameter Store (settings, secrets)
```

- **Costs:** Lambda, CloudFront and DynamoDB stay within their free tiers for personal use;
  settings live in SSM Parameter Store (free) rather than Secrets Manager; logs are kept one
  week. A budget alert (5 USD a month, tag `app=hevy-muscle-map`) mails the owner.
- **Security:** the bucket is private (CloudFront origin access control); the API refuses
  requests without the secret header CloudFront adds; the OAuth client secret and the
  cookie key are SecureString parameters, never in the repository or in CloudFormation.
- **Infrastructure as code:** `infra/` (CDK Java, same layout as MyGarden and MyDog): the app
  stack `HevyMuscleMap`, deployed by GitHub Actions; and `infra/ci-role.yaml`, the role GitHub
  Actions deploys with (OpenID Connect, `main` branch only), a plain CloudFormation template
  so that the bootstrap needs nothing but the AWS CLI. `cd infra && ./gradlew build` runs the
  template tests without AWS.

First deployment, once:

1. On developers.hevy.com, the OAuth app needs the scopes `read-workout` and `read-exercise`.
2. From the repository root, `infra/scripts/bootstrap-ci.sh`, with the AWS CLI logged in
   (`aws sso login --profile jardin`), or in AWS CloudShell, which works from a phone: it
   deploys the deploy role, asks for the OAuth client id and secret (stored in SSM), and
   generates the cookie key and CloudFront's secret header.
3. In GitHub, Settings › Secrets and variables › Actions: `AWS_DEPLOY_ROLE_ARN` (printed by the
   script) and `OWNER_EMAIL`.
4. Run the **Deploy** workflow (or push to `main`). Its summary gives the app's address, the
   OAuth redirect URI to add to the Hevy app, and the webhook URL.
5. In AWS Billing, activate `app` as a cost allocation tag, so the budget sees the app.

Every push to `main` then deploys; `ci.yml` checks Rust (with DynamoDB Local), the front and
the infrastructure on every pull request and push.

## Status

The mapping is validated against the research listed in `docs/revue-correspondances.md`.
Ready to deploy: the API works against Hevy's documented endpoints (tested with a fake Hevy),
the front runs on demo data, and the AWS infrastructure is written and tested; the first
deployment needs the owner's AWS account (see above).

Independent project, not affiliated with or endorsed by Hevy.
