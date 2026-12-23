# Hevy muscle map (working title)

Hevy attributes every exercise to one of 20 fixed muscle groups: "biceps" covers the biceps
brachii, the brachialis and the brachioradialis, and "shoulders" mixes front, side and rear
delts. This project keeps Hevy as the place where routines are written and workouts logged,
and shows what each routine targets before doing it, and where the work went after, with a
finer muscle referential and weighted contributions per exercise.

## How it would fit in Hevy

Hevy's 17 muscle groups serve most lifters well, and this would not replace them. The
proposal comes in two levels, the second one opt-in, so nobody gets more than they asked for:

1. **Default: Hevy as it is.** Same groups, same charts, same exercise pages. Nothing new
   to learn, nothing in the way of logging a workout.
2. **Detailed muscle map, a setting.** 30 muscles instead of 17 groups (the three delts,
   biceps and brachialis, upper and lower chest...), counted in fractional sets from
   research-based profiles of every built-in exercise; a 3D figure that shows what is missing;
   what to train next and why. Hevy's own view stays alongside.

It asks nothing of the logging flow. The mapping is a table keyed by exercise template
(`data/exercises.toml`); a custom exercise counts from its primary and secondary groups
until its owner maps it, with the closest built-in exercise one tap away.

The list of muscles is the same for everyone, on purpose: an earlier version let users add,
split, merge and hide muscles, which made the app harder to read for very little.

## Layout

- `data/muscles.toml`: the 30 muscles, each tied to the Hevy group it is counted under.
- `data/exercises.toml`: how each Hevy built-in exercise contributes to those muscles
  (fractional sets: 1 = target muscle, 0.5 = significant synergist...). Snatches, cleans and
  jerks are marked `weightlifting`: they train technique and power more than muscle size, so
  their sets count for no muscle.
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
workouts in sync (the whole history first, page by page over several requests, then
`/v1/workouts/events`), and serves the report.

| Route | |
|---|---|
| `GET /auth/login`, `GET /auth/callback` | Hevy OAuth (state checked, client secret kept server side) |
| `POST /auth/logout` | Ends the session |
| `POST /api/sync` | Carries the first import on for a few seconds, keeping what it read: called until `done`. The routes below answer 409 `not_synced` until then |
| `GET /api/report?weeks=12` | Muscle report, with Hevy's own count for comparison. A recent account is averaged since its first workout |
| `GET /api/exercises?weeks=12` | Every exercise that trains a muscle, with its weights and the user's sets over the period |
| `GET /api/routines` | The user's saved routines and folders, with what each exercise counts for, next to the last 12 weeks. Read from Hevy each time, never stored; `routines_allowed` is false without the `read-routine` scope. With no routine to read, `recent` holds the sessions of the last seven days of training |
| `GET /api/custom-exercises?weeks=52&planned=id,id` | The custom exercises used over the period, most used first, and those `planned` even if never done, with what they count for now and suggested built-in matches |
| `PUT /api/corrections/{id}` | `{"same_as": "<built-in id>"}` or `{"muscles": {...}}`, for a custom exercise |
| `DELETE /api/corrections/{id}` | Back to the estimate from Hevy's groups |
| `PUT /api/goals` | `{"targets": {"priority": 10, "maintain": 4, "low": 2}, "muscles": {"lats": "priority", ...}}`, whole. The report, the exercises and the routines come with them as `goals`, null until set |
| `DELETE /api/me` | Deletes the user's tokens, data, corrections and goals |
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

- **Your program, first.** The app opens on a folder of routines saved in Hevy, each with its
  own small figure: what a session targets shows before doing it. Open one for the muscles it
  trains, in sets, with the exercises behind each number, and each exercise with its muscles.
- **The whole cycle.** Each session once, in as many days as you like (a cycle is not always a
  week). The page opens on the answer: how many muscles meet your goals, the 3D figure (three.js,
  drag to turn, tap a muscle) with what is short in orange and what gets nothing in red, and the
  way to *What to change*. Then the sessions, one by one, and a table of muscles by sessions that
  shows which day trains what, what is missing and what is doubled. It only reads: nothing is
  written to Hevy.
- **What do you want to bring up?** Asked at the top of that page until answered, since four sets
  a week are enough to maintain and make almost any program look fine. Pick muscles, or none.
- **Antagonists.** Front and rear delts, chest and upper back, biceps and triceps, quads
  and hamstrings, against each other. Twice as many sets for one of them is a gap to fix,
  unless your goals ask for it. That mark is a reading aid of ours, not a norm.
- **What to change.** Up to five changes, each to keep or to leave, that bring the program
  closest to your goals, then even out two antagonist muscles: sets moved inside a session from a
  muscle well above its goal, or added to an exercise already there. A new exercise comes on
  top, unticked, only when none of yours does the job. What they do together and what they cost
  stay in sight, then come the sets to edit in Hevy, session by session. The limits (3 sets
  more for an exercise, 4 for a session) are ours, not a norm.
- **One number per muscle.** The goals and the page of each muscle speak of the program, like
  the first page. Only *Workouts done* speaks of the past.
- **No routine saved yet?** The sessions of your last seven days of training stand in for the
  program, on the same pages.
- **Your goals.** Nobody brings up everything at once: drag each muscle to *priorities*, *to
  maintain*, *low priority* or *ignored* (or tap it), and set how many sets a week each of
  them asks for: 10, 4 and 2 by default. "Enough" then means enough for these goals on every
  page. The muscles below their goal come first, in orange, each filled up to where it is.
  Goals are saved with the account.
- **Workouts done.** What was really done, in its own tab: Hevy's count next to this one, then
  the sets planned and the sets done for each muscle, over one week, two weeks or a month.
- **Hevy next to Muscle Map.** The figure wears both at once: Hevy's one number per
  group on the left, muscle by muscle on the right, with a handle to slide to either one; a
  tap reads the muscle as its side does. Below, every group on one
  scale: a line at [Hevy's number](https://help.hevyapp.com/hc/en-us/articles/44128140257431-How-Does-Sets-per-Muscle-Group-Work)
  (1 set for an exercise's primary group, 0.5 for each secondary one, warm-ups included) and
  a dot for each muscle it stands for.
- **Whole sets.** Everything is said in sets per week, rounded: a goal is met when the rounded
  number reaches it. Only a session and the edits to make in Hevy count in sets of that session.
- **A page per muscle.** Where it stands against its target, the planned exercises that feed it,
  session by session, what would bring it there (more of an exercise of the program first, then
  staples, one variant per movement), and every exercise that trains it, folded away.
- **Custom exercises.** The program says how many of its exercises have guessed muscles, and
  that notice opens the list, the ones to check first. The closest built-in exercise is one
  tap away; otherwise choose the muscles yourself, one to four dots each.
- **The first page.** Without an account, the 3D figure comes first: the sessions of the demo, one
  tap apart, with what each targets. Connecting and the demo stay at hand under it.
- `/demo` runs on a made-up year of training, no account needed, and always shows the way to
  one's own account. See `web/README.md`.

On the figure, tap a muscle: it turns towards you, the camera closes in, the muscle lights up
and the others fade, with its numbers alongside.

The figure is a man or a woman, as you like, and closes in with a pinch, Ctrl and the wheel or
its buttons; a drag then moves it up and down as well.

It is [MakeHuman](https://github.com/makehumancommunity/makehuman)'s base mesh,
released as CC0: the young targets of its three ethnic sets in equal parts, the muscle target, arms lowered with the default rig's weights. `web/scripts/build-body.py` turns it
into `web/public/models/body-male.bin` and `body-female.bin` (240 KB each, the second loaded on
demand). Each muscle is an ellipsoid region placed on the male body and coloured per pixel in the
shader; the female body has the same vertices, so each keeps its muscle, with a groove where two meet. Without WebGL the page shows a flat front
and back map instead.

### Where the goals come from

The default goals and the mark for a high volume (20 sets) follow these zones. Weekly sets,
each set counted for the exercise's weight on it (fractional sets, as in Pelland et al.
2024):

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
are ignored unless the user says otherwise: they stay on the map but are never pointed out
as lacking. The default goals follow the same marks: 10 sets for a priority, 4 to maintain.
The 2 sets of a low priority are our choice: in young adults, a third of the usual sets, and
even a ninth, kept the muscle gained ([Bickel et al. 2011](https://pubmed.ncbi.nlm.nih.gov/21131862/)).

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

1. On developers.hevy.com, the OAuth app needs the scopes `read-workout`,
   `read-exercise` and `read-routine`. A connection made before a scope was added has to be
   made again.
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
the front runs on demo data, and the AWS infrastructure is deployed.

Independent project, not affiliated with or endorsed by Hevy.
