# Hevy muscle map (working title)

Hevy attributes every exercise to one of 20 fixed muscle groups: "biceps" covers the biceps
brachii, the brachialis and the brachioradialis, and "shoulders" mixes front, side and rear
delts. This project keeps Hevy as the place where workouts are logged, and recomputes where
the work went with a finer muscle referential and weighted contributions per exercise.

That referential is a starting point, not a rule: each user shapes their own muscle list,
the way Hevy lets them make their own exercises, but from the body's anatomy rather than
from scratch. Add a muscle the standard list leaves out (serratus anterior, teres major,
infraspinatus), detail one into its anatomical parts (quadriceps into rectus femoris, outer
quad and teardrop; mid and lower traps...), merge several into one, hide or rename any of them, and change what any
exercise counts for, built-in ones included. Every count, the figure included, follows.

## How it would fit in Hevy

Hevy's 17 muscle groups serve most lifters well, and this would not replace them. The
proposal comes in three levels, each one opt-in, so nobody gets more than they asked for:

1. **Default: Hevy as it is.** Same groups, same charts, same exercise pages. Nothing new
   to learn, nothing in the way of logging a workout.
2. **Detailed muscle map, a setting.** 27 muscles instead of 17 groups (the three delts,
   biceps and brachialis, upper and lower chest...), counted in fractional sets from
   research-based profiles of every built-in exercise; the 3D heatmap by volume zone;
   what to train next and why. Hevy's own view stays one tap away ("As in Hevy").
3. **Advanced mode: your own muscle list.** For bodybuilders and coaches: add muscles from
   the anatomy, detail others into their anatomical parts, merge, hide, rename, and change
   what any exercise counts for, the way custom exercises work today.

It asks nothing of the logging flow. The mapping is a table keyed by exercise template
(`data/exercises.toml`); a custom exercise counts from its primary and secondary groups
until its owner maps it, with the closest built-in exercise one tap away.

This app shows the proposal, so the detailed map (level 2) is what it opens on. The
advanced mode (level 3) is off for a new account: the "My muscles" tab and changes to
Hevy's built-in exercises stay hidden until it is turned on from the overview, and it can
be turned off from that tab. Turning it off hides the tools, not the list: counts stay the
same. The demo has it on.

## Layout

- `data/muscles.toml`: the 27 muscles of the standard list, each tied to the Hevy group it is
  counted under, plus the optional muscles a user can add and the anatomical parts a muscle
  can be detailed into, with why a lifter would want them.
- `data/exercises.toml`: how each Hevy built-in exercise contributes to those muscles
  (fractional sets: 1 = target muscle, 0.5 = significant synergist...), and under `details`
  what they give optional muscles and parts, where it differs from the whole muscle.
  Olympic weightlifting movements also carry a family (snatch, clean, jerk, pull...):
  they get their own view, and the competition lifts stay out of the muscle map by default.
- `data/fallback.toml`: profile used for exercises with no mapping (custom exercises),
  derived from Hevy's primary and secondary groups and flagged as estimated.
- `crates/muscle-engine`: the computation, as a library, and the suggestions that match
  a custom exercise to the built-in exercise whose mapping fits best. `setup.rs` holds the
  user's own muscle list (`MuscleSetup`): only the referential's muscles can be used; it is
  checked, then applied to every exercise's profile before anything is counted.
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
workouts in sync (the whole history first, page by page over several requests, then
`/v1/workouts/events`), and serves the report.

| Route | |
|---|---|
| `GET /auth/login`, `GET /auth/callback` | Hevy OAuth (state checked, client secret kept server side) |
| `POST /auth/logout` | Ends the session |
| `POST /api/sync` | Carries the first import on for a few seconds, keeping what it read: called until `done`. The routes below answer 409 `not_synced` until then |
| `GET /api/report?weeks=12` | Muscle report, weightlifting view, Hevy's own count for comparison. A recent account is averaged since its first workout |
| `GET /api/exercises?weeks=12` | Every exercise that trains a muscle, with its weights and the user's sets over the period |
| `GET /api/custom-exercises?weeks=52` | The user's custom exercises, most used first, with what they count for now and suggested built-in matches |
| `PUT /api/corrections/{id}` | `{"same_as": "<built-in id>"}` (custom exercises) or `{"muscles": {...}}` (any exercise, built-in ones too) |
| `DELETE /api/corrections/{id}` | Back to the referential's profile, or the estimate from Hevy's groups |
| `GET /api/my-muscles` | The standard list, the muscles a user can add or detail it into (with why), and the user's own list |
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
  the muscles counted per zone.
- **Hevy next to Muscle Map.** The figure wears both at once: Hevy's one number per
  group on the left, muscle by muscle on the right, with a handle to slide to either one; a
  tap reads the muscle as its side does. Below, every group on one
  scale: a line at [Hevy's number](https://help.hevyapp.com/hc/en-us/articles/44128140257431-How-Does-Sets-per-Muscle-Group-Work)
  (1 set for an exercise's primary group, 0.5 for each secondary one, warm-ups included) and
  a dot for each muscle it stands for.
- **Your priorities.** Nobody brings up everything at once: pick up to three muscles to aim
  for 10 sets a week; the others only need to stay above 4. The choice stays in the browser.
  The next card names the biggest imbalance (front and rear delts, quads and hamstrings,
  chest and upper back, biceps and triceps).
- **Week after week.** Muscles by weeks, each square in its zone's colour, with all the sets
  of the week above and whether each muscle went up or down over the period. Priorities and
  what moved the most come first. Weeks are seven days ending today, as in the averages, so
  the last one is never half empty. Every muscle follows as a list of bullet bars.
- **A page per muscle.** Where it stands against its target, what would bring it there
  (more of an exercise you already do first, then staples, one variant per movement), the
  exercises that feed it now, and every exercise that trains it, folded away.
- **Custom exercises.** The closest built-in exercise is one tap away; otherwise choose the
  muscles yourself, one to four dots each. In advanced mode, built-in exercises can be
  changed the same way.
- **My muscles**, in advanced mode. The user's own muscle list, shaped on the figure (see
  below).
- `/demo` runs on a made-up year of training, no account needed, and always shows the way to
  one's own workouts. See `web/README.md`.

On the figure, tap a muscle: it turns towards you, the camera closes in, the muscle lights up
and the others fade, with its numbers alongside. Tap a zone to light up only its muscles.

The figure is [MakeHuman](https://github.com/makehumancommunity/makehuman)'s base mesh,
released as CC0: the young male targets of its three ethnic sets in equal parts, the muscle
target, arms lowered with the default rig's weights. `web/scripts/build-body.py` turns it
into `web/public/models/body.bin` (240 KB). Each muscle is an ellipsoid region coloured per
pixel in the shader, with a groove where two meet. Without WebGL the page shows a flat front
and back map instead.

### My muscles

In advanced mode, the "My muscles" tab shows the figure with the user's list on it and a
list by region. The
body does not change, so nothing is invented or placed by hand: every muscle comes from the
referential, with its place on the figure and its exercises already set from the research
(see `docs/revue-correspondances.md`). Pick one in the list and it lights up on the figure,
which turns towards it, before you confirm. Every change is saved at once and can be undone
for a few seconds.

| Change | Choices | What it counts |
|---|---|---|
| Add | Serratus anterior, teres major, infraspinatus and teres minor: muscles a bodybuilder may follow that the figure can show | The built-in exercises that work them, as set from the research; adjustable from the muscle's page |
| Detail | Mid and lower chest, mid back (mid traps and rhomboids, lower traps), quadriceps (rectus femoris, outer quad, teardrop), adductors (magnus, longus and brevis), gastrocnemius (inner and outer heads) | Each part like the whole muscle, unless the research says otherwise (lower traps in rows, lower chest on an incline, rectus femoris in squats...) |
| Merge | Muscles of the standard list counted as one (for instance biceps and brachialis) | The highest of their weights, so a set is never counted twice |
| Hide | Any muscle; hidden ones are listed apart and can be shown again | Left out everywhere |
| Rename | Any muscle, or back to its name | Unchanged |

On the figure, a detailed muscle's area is shared out between its parts, an added muscle is
drawn over the muscles around it, merged muscles are coloured as one and hidden ones are
left grey.

### Volume zones

Weekly sets per muscle, each set counted for the exercise's weight on it (fractional sets,
as in Pelland et al. 2024):

| Zone | Sets per week | Why |
|---|---|---|
| Light | under 4 | 4 sets are the least with a detectable gain |
| Growth | 4 to 10 | enough to grow, and where each set brings the most (5 to 10 in the study) |
| Solid | 10 to 20 | grows more, each added set bringing less (11 to 18 in the study); 10 and more also in Schoenfeld, Ogborn & Krieger 2017, 12 to 20 for trained lifters in Baz-Valle et al. 2022 |
| High | over 20 | still useful for some, with the smallest returns |

The marks are those of Pelland et al., the study the fractional count comes from (67 studies,
[table 2](https://sportrxiv.org/index.php/server/preprint/view/460)). It tried secondary
muscles at 0, 0.5 and 1 only: our 0.25 and 0.75 refine it and are an extrapolation.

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
details the quadriceps, adds the serratus anterior and the teres major, and hides the neck.

Independent project, not affiliated with or endorsed by Hevy.
