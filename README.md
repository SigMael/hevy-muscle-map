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
| `GET /api/custom-exercises?weeks=52` | The user's custom exercises, most used first, with suggested built-in matches |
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

Storage is in memory for now (lost on restart); a DynamoDB store comes next.

## Web front

`web/` is the Angular app: front and back body map coloured by sets per week, every
muscle as a bar, Hevy's groups split into the muscles they hide, the weightlifting view,
and the page that matches custom exercises to built-in ones. English and French, light and
dark. `/demo` runs on synthetic data. See `web/README.md`.

## Status

The mapping is validated against the research listed in `docs/revue-correspondances.md`.
The API works against Hevy's documented endpoints (tested with a fake Hevy) and the front
runs on demo data; persistent storage and deployment are still to come.

Independent project, not affiliated with or endorsed by Hevy.
