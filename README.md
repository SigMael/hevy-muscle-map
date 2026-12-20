# Hevy muscle map (working title)

Hevy attributes every exercise to one of 20 fixed muscle groups: "biceps" covers the biceps
brachii, the brachialis and the brachioradialis, and "shoulders" mixes front, side and rear
delts. This project keeps Hevy as the place where workouts are logged, and recomputes where
the work went with a finer muscle referential and weighted contributions per exercise.

That referential is a starting point, not a rule: each user shapes their own muscle list,
the way Hevy lets them make their own exercises. Add a muscle the referential lacks, split
one into parts, merge several into one, hide or rename any of them, and change what any
exercise counts for, built-in ones included. Every count, the figure included, follows.

## Layout

- `data/muscles.toml`: the 28 muscles tracked, each tied to the Hevy group it is counted under.
- `data/exercises.toml`: how each Hevy built-in exercise contributes to those muscles
  (fractional sets: 1 = target muscle, 0.5 = significant synergist...).
  Olympic weightlifting movements also carry a family (snatch, clean, jerk, pull...):
  they get their own view, and the competition lifts stay out of the muscle map by default.
- `data/fallback.toml`: profile used for exercises with no mapping (custom exercises),
  derived from Hevy's primary and secondary groups and flagged as estimated.
- `crates/muscle-engine`: the computation, as a library, and the suggestions that match
  a custom exercise to the built-in exercise whose mapping fits best. `setup.rs` holds the
  user's own muscle list (`MuscleSetup`): it is checked against the referential, then
  applied to every exercise's profile before anything is counted.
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
| `PUT /api/corrections/{id}` | `{"same_as": "<built-in id>"}` (custom exercises) or `{"muscles": {...}}` (any exercise, built-in ones too) |
| `DELETE /api/corrections/{id}` | Back to the referential's profile, or the estimate from Hevy's groups |
| `GET /api/my-muscles` | The referential's muscles and the user's own list built on them |
| `PUT /api/my-muscles` | Saves the user's list whole (checked first: 400 with the reason otherwise) |
| `DELETE /api/me` | Deletes the user's tokens, data, corrections and muscle list |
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

`web/` is the Angular app, in English and French, light and dark, built for the phone first.

- **Overview.** A 3D figure (three.js, drag to turn, tap a muscle) coloured by volume zone,
  the muscles counted per zone, then a few cards that read the numbers for you: the muscles
  to work on first, the biggest imbalance (front and rear delts, quads and hamstrings, chest
  and upper back, biceps and triceps), and what one of Hevy's groups hides. Every muscle
  follows as a list of bullet bars with the growth zone shaded.
- **A page per muscle.** Where it stands against the growth zone, what would bring it there
  (more of an exercise you already do first, then staples, one variant per movement), the
  exercises that feed it now, and every exercise that trains it, folded away.
- **Custom exercises.** The closest built-in exercise is one tap away; otherwise choose the
  muscles yourself, one to four dots each. Built-in exercises can be changed the same way.
- **My muscles.** The user's own muscle list, shaped on the figure (see below).
- `/demo` runs on a made-up year of training, no account needed. See `web/README.md`.

On the figure, tap a muscle: it turns towards you, the camera closes in, the muscle lights up
and the others fade, with its numbers alongside. Tap a zone to light up only its muscles, or
switch to "As in Hevy" to see the same body coloured with Hevy's coarse groups.

The figure is [MakeHuman](https://github.com/makehumancommunity/makehuman)'s base mesh,
released as CC0: the young male targets of its three ethnic sets in equal parts, the muscle
target, arms lowered with the default rig's weights. `web/scripts/build-body.py` turns it
into `web/public/models/body.bin` (240 KB). Each muscle is an ellipsoid region coloured per
pixel in the shader, with a groove where two meet. Without WebGL the page shows a flat front
and back map instead.

### My muscles

The "My muscles" tab shows the figure with the user's list on it and a list by region.
Tap a muscle to act on it; every change is saved at once and can be undone for a few seconds.

| Change | How | What it counts |
|---|---|---|
| Add | Pick a suggestion (serratus anterior, teres major, infraspinatus, tibialis anterior) or name your own, tap where it sits on the figure, size it, then choose its exercises | Only the exercises chosen, at the weight chosen |
| Split | Choose two to four parts (with names suggested for the common cases: vastus lateralis and medialis, upper and lower lats...), then tap each part's centre on the figure | Every part keeps the muscle's weight; set a part to "not worked" or another weight per exercise from its page |
| Merge | Pick the muscles that make one for you (for instance biceps and brachialis) | The highest of their weights, so a set is never counted twice |
| Hide | One tap; hidden muscles are listed apart and can be shown again | Left out everywhere |
| Rename | Your own name, or back to the original | Unchanged |

On the figure, a split muscle's area is shared out between its parts (each point goes to
the nearest part's centre), merged muscles are coloured as one, hidden ones are left grey,
and an added muscle is a soft patch, on both sides unless told otherwise. While a change is
being made, the muscles it touches stand out in blue.

### Volume zones

Weekly sets per muscle, each set counted for the exercise's weight on it (fractional sets,
as in Pelland et al. 2024):

| Zone | Sets per week | Why |
|---|---|---|
| Light | under 4 | probably not enough to keep the muscle |
| Maintenance | 4 to 10 | about a third of a building volume keeps most of it (Bickel et al. 2011) |
| Growth | 10 to 20 | 10 or more grow muscle better than fewer (Schoenfeld, Ogborn & Krieger 2017); 12 to 20 suggested for trained lifters (Baz-Valle et al. 2022) |
| High | over 20 | still useful for some, with diminishing returns (Baz-Valle et al. 2022, Pelland et al. 2024) |

Small muscles few people train on purpose (neck, hip flexors, forearms, brachioradialis)
stay on the map but are never pointed out as lacking.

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
the front runs on demo data, and the AWS infrastructure is deployed. The demo's own list
splits the quads' vasti in two, adds the serratus anterior and hides the neck.

Independent project, not affiliated with or endorsed by Hevy.
