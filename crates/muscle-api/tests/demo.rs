//! The demo data of the web front (`web/public/demo/`), computed by the real engine from a
//! made-up year of training, so the demo pages agree with each other.
//!
//! The test fails when the committed files are out of date, for example after a change of
//! coefficients. To write them again: `UPDATE_DEMO=1 cargo test -p muscle-api --test demo`.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::{env, fs};

use chrono::{DateTime, Duration, TimeZone, Utc};
use muscle_api::{
    Account, Correction, Engine, Routine, RoutineFolder, build_custom_exercises, build_library,
    build_report, build_routines, overrides_of,
};
use muscle_engine::hevy::{ExerciseTemplate, Workout, WorkoutExercise, WorkoutSet};
use serde::Serialize;

/// Those of the workouts done.
const PERIODS: [u32; 3] = [1, 2, 4];
/// The exercises are listed over a year.
const LIBRARY_WEEKS: u32 = 52;
const CATALOG: &str = include_str!("../../../data/exercises.toml");

/// One exercise of a session: a built-in exercise by its Hevy title, or a custom one by id.
struct Slot {
    exercise: &'static str,
    sets: usize,
    reps: u32,
    weight_kg: f64,
}

const fn slot(exercise: &'static str, sets: usize, reps: u32, weight_kg: f64) -> Slot {
    Slot {
        exercise,
        sets,
        reps,
        weight_kg,
    }
}

/// An upper/lower split, four sessions a week. Typical gaps on purpose: little rear delt
/// and hamstring work in the first half of the year.
const FIRST_HALF: [&[Slot]; 4] = [
    &[
        slot("Bench Press (Barbell)", 4, 8, 80.0),
        slot("Bent Over Row (Barbell)", 4, 8, 70.0),
        slot("Overhead Press (Barbell)", 3, 8, 45.0),
        slot("Lat Pulldown (Cable)", 3, 10, 60.0),
        slot("Bicep Curl (Barbell)", 3, 10, 30.0),
        slot("Triceps Pushdown", 3, 12, 25.0),
    ],
    &[
        slot("Squat (Barbell)", 4, 6, 100.0),
        slot("Leg Press (Machine)", 3, 10, 180.0),
        slot("Leg Extension (Machine)", 3, 12, 50.0),
        slot("Standing Calf Raise (Machine)", 3, 12, 80.0),
        slot("Crunch", 3, 15, 0.0),
    ],
    &[
        slot("Incline Bench Press (Dumbbell)", 3, 10, 28.0),
        slot("Pull Up", 3, 8, 0.0),
        slot("Lateral Raise (Dumbbell)", 3, 15, 10.0),
        slot("Seated Cable Row - V Grip (Cable)", 3, 10, 60.0),
        slot("Hammer Curl (Dumbbell)", 3, 10, 14.0),
        slot("demo-1", 2, 12, 15.0),
    ],
    &[
        slot("Deadlift (Barbell)", 3, 5, 140.0),
        slot("Hip Thrust (Barbell)", 3, 10, 100.0),
        slot("demo-3", 3, 10, 120.0),
        slot("Seated Calf Raise", 3, 15, 40.0),
        slot("Plank", 3, 1, 0.0),
        slot("demo-5", 2, 15, 10.0),
    ],
];

/// The second half adds rear delts, hamstrings and brachialis work.
const SECOND_HALF: [&[Slot]; 4] = [
    &[
        slot("Bench Press (Barbell)", 4, 6, 85.0),
        slot("Bent Over Row (Barbell)", 4, 8, 75.0),
        slot("Overhead Press (Barbell)", 3, 6, 50.0),
        slot("demo-6", 3, 10, 40.0),
        slot("Face Pull", 3, 15, 20.0),
        slot("demo-4", 3, 12, 20.0),
        slot("Skullcrusher (Barbell)", 3, 10, 30.0),
    ],
    &[
        slot("Squat (Barbell)", 4, 5, 110.0),
        slot("Leg Press (Machine)", 3, 10, 190.0),
        slot("Romanian Deadlift (Barbell)", 3, 8, 100.0),
        slot("Lying Leg Curl (Machine)", 3, 12, 40.0),
        slot("Standing Calf Raise (Machine)", 3, 12, 85.0),
    ],
    &[
        slot("Incline Bench Press (Dumbbell)", 3, 8, 30.0),
        slot("Chin Up", 3, 8, 0.0),
        slot("demo-2", 4, 15, 30.0),
        slot("Lat Pulldown (Cable)", 3, 10, 65.0),
        slot("Hammer Curl (Dumbbell)", 3, 10, 16.0),
        slot("Overhead Triceps Extension (Cable)", 3, 12, 25.0),
    ],
    &[
        slot("Deadlift (Barbell)", 3, 5, 150.0),
        slot("Bulgarian Split Squat (Dumbbell)", 3, 10, 18.0),
        slot("Hip Thrust (Barbell)", 3, 10, 110.0),
        slot("Seated Leg Curl (Machine)", 3, 12, 45.0),
        slot("Hanging Leg Raise", 3, 12, 0.0),
    ],
];

/// Exercises pushed over the last weeks, to bring up the side delts and the upper chest.
const PUSHED: [&str; 2] = ["demo-2", "Incline Bench Press (Dumbbell)"];
const PUSHED_WEEKS: usize = 5;

/// The program planned next, by routine: more side delts and upper chest, but the hamstrings
/// and the calves are short.
const NEXT_BLOCK: [(&str, &[Slot]); 4] = [
    (
        "Upper A",
        &[
            slot("Incline Bench Press (Dumbbell)", 5, 8, 30.0),
            slot("Bent Over Row (Barbell)", 4, 8, 75.0),
            slot("demo-2", 4, 12, 30.0),
            slot("Chin Up", 3, 8, 0.0),
            slot("Overhead Triceps Extension (Cable)", 3, 12, 25.0),
        ],
    ),
    (
        "Lower A",
        &[
            slot("Squat (Barbell)", 4, 6, 110.0),
            slot("demo-3", 3, 10, 130.0),
            slot("Leg Extension (Machine)", 3, 12, 55.0),
            slot("Seated Leg Curl (Machine)", 2, 12, 45.0),
            slot("Hanging Leg Raise", 3, 12, 0.0),
        ],
    ),
    (
        "Upper B",
        &[
            slot("Bench Press (Barbell)", 4, 6, 85.0),
            slot("Lat Pulldown (Cable)", 4, 10, 65.0),
            slot("Low Cable Fly Crossovers", 3, 12, 15.0),
            slot("demo-2", 4, 15, 28.0),
            slot("Face Pull", 3, 15, 20.0),
            slot("Hammer Curl (Dumbbell)", 3, 10, 16.0),
        ],
    ),
    (
        "Lower B",
        &[
            slot("Romanian Deadlift (Barbell)", 3, 8, 105.0),
            slot("Hip Thrust (Barbell)", 4, 10, 115.0),
            slot("Bulgarian Split Squat (Dumbbell)", 3, 10, 18.0),
            slot("Standing Calf Raise (Machine)", 3, 12, 85.0),
        ],
    ),
];

/// A shorter one, for busy weeks.
const FULL_BODY: [(&str, &[Slot]); 2] = [
    (
        "Full body A",
        &[
            slot("Squat (Barbell)", 3, 6, 105.0),
            slot("Bench Press (Barbell)", 3, 8, 80.0),
            slot("Bent Over Row (Barbell)", 3, 8, 75.0),
            slot("demo-2", 3, 15, 28.0),
        ],
    ),
    (
        "Full body B",
        &[
            slot("Romanian Deadlift (Barbell)", 3, 8, 100.0),
            slot("Overhead Press (Barbell)", 3, 8, 45.0),
            slot("Lat Pulldown (Cable)", 3, 10, 65.0),
            slot("Bicep Curl (Barbell)", 3, 10, 30.0),
        ],
    ),
];

/// The user's own exercises: made-up names, like a real user's.
const CUSTOM: [(&str, &str, &str); 6] = [
    ("demo-1", "Cable curl with cuff", "biceps"),
    ("demo-2", "Lateral raise machine (single arm)", "shoulders"),
    ("demo-3", "Old school hack squat", "quadriceps"),
    ("demo-4", "Brachialis cable curl", "biceps"),
    ("demo-5", "Gym 80 neck harness", "other"),
    ("demo-6", "Viking machine", "shoulders"),
];

#[test]
fn the_demo_data_is_up_to_date() {
    let engine = Engine::bundled();
    let now = Utc.with_ymd_and_hms(2026, 12, 19, 12, 0, 0).unwrap();
    let account = account(now);
    let corrections = BTreeMap::from([
        (
            "demo-2".to_owned(),
            Correction::SameAs(id_of("Lateral Raise (Machine)")),
        ),
        (
            "demo-4".to_owned(),
            Correction::Muscles(BTreeMap::from([
                ("brachialis".to_owned(), 1.0),
                ("brachioradialis".to_owned(), 0.5),
                ("biceps_brachii".to_owned(), 0.5),
            ])),
        ),
    ]);
    let overrides = overrides_of(&engine, &account, &corrections);

    let routines = routines(now);
    let planned = routines
        .iter()
        .flat_map(|r| &r.exercises)
        .map(|e| e.exercise_template_id.as_str())
        .collect();

    let mut files = vec![(
        "custom-exercises.json".to_owned(),
        pretty(&build_custom_exercises(
            &engine,
            &account,
            &corrections,
            &planned,
            LIBRARY_WEEKS,
            now,
        )),
    )];
    files.push((
        "routines.json".to_owned(),
        pretty(&build_routines(
            &engine,
            &account,
            &corrections,
            Some(&routines),
            vec![
                RoutineFolder {
                    id: 1,
                    index: 0,
                    title: "Upper / Lower, next block".to_owned(),
                },
                RoutineFolder {
                    id: 2,
                    index: 1,
                    title: "Full body, busy weeks".to_owned(),
                },
            ],
            now,
        )),
    ));
    for weeks in PERIODS {
        files.push((
            format!("report-{weeks}.json"),
            pretty(&build_report(&engine, &account, &overrides, weeks, now)),
        ));
    }
    files.push((
        format!("exercises-{LIBRARY_WEEKS}.json"),
        compact(&build_library(
            &engine,
            &account,
            &overrides,
            LIBRARY_WEEKS,
            now,
        )),
    ));

    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../web/public/demo");
    if env::var_os("UPDATE_DEMO").is_some() {
        for (name, content) in &files {
            fs::write(dir.join(name), content).unwrap();
        }
        return;
    }
    for (name, content) in &files {
        let committed = fs::read_to_string(dir.join(name)).unwrap_or_default();
        assert!(
            committed == *content,
            "web/public/demo/{name} is out of date: run UPDATE_DEMO=1 cargo test -p muscle-api --test demo"
        );
    }
}

fn account(now: DateTime<Utc>) -> Account {
    let mut templates = built_in_templates();
    templates.extend(CUSTOM.iter().map(|(id, title, group)| ExerciseTemplate {
        id: (*id).to_owned(),
        title: (*title).to_owned(),
        primary_muscle_group: (*group).to_owned(),
        secondary_muscle_groups: vec![],
        equipment: Some("machine".to_owned()),
        is_custom: true,
    }));
    let mut workouts = BTreeMap::new();
    let last_monday = now - Duration::days(5);
    for week in 0..52 {
        let program = if week < 26 { SECOND_HALF } else { FIRST_HALF };
        for (day, session) in program.iter().enumerate() {
            // One session in eleven is missed, as in real life.
            if (week * 4 + day) % 11 == 7 {
                continue;
            }
            let start = last_monday - Duration::weeks(week as i64)
                + Duration::days([0, 1, 3, 4][day])
                + Duration::hours(18);
            let id = format!("demo-w{week:02}-{day}");
            workouts.insert(id.clone(), workout(id, start, session, week));
        }
    }
    Account {
        templates,
        workouts,
        synced_at: Some(now),
        templates_synced_at: Some(now),
        ..Account::default()
    }
}

/// The sets of an exercise `week` weeks ago: half of them in a deload every seven weeks, and
/// two more of what is being pushed.
fn sets_done(slot: &Slot, week: usize) -> usize {
    if week % 7 == 6 {
        slot.sets.div_ceil(2)
    } else if week < PUSHED_WEEKS && PUSHED.contains(&slot.exercise) {
        slot.sets + 2
    } else {
        slot.sets
    }
}

fn workout(id: String, start: DateTime<Utc>, session: &[Slot], week: usize) -> Workout {
    Workout {
        id,
        start_time: start.fixed_offset(),
        exercises: session
            .iter()
            .map(|slot| {
                let template_id = if slot.exercise.starts_with("demo-") {
                    slot.exercise.to_owned()
                } else {
                    id_of(slot.exercise)
                };
                let warm_up = WorkoutSet {
                    set_type: "warmup".to_owned(),
                    reps: Some(slot.reps),
                    weight_kg: Some(slot.weight_kg / 2.0),
                };
                let working = WorkoutSet {
                    set_type: "normal".to_owned(),
                    reps: Some(slot.reps),
                    weight_kg: Some(slot.weight_kg),
                };
                let title = CUSTOM
                    .iter()
                    .find(|(id, ..)| *id == slot.exercise)
                    .map_or(slot.exercise, |(_, title, _)| title);
                WorkoutExercise {
                    exercise_template_id: template_id,
                    title: title.to_owned(),
                    sets: std::iter::once(warm_up)
                        .chain(std::iter::repeat_n(working, sets_done(slot, week)))
                        .collect(),
                }
            })
            .collect(),
    }
}

fn routines(now: DateTime<Utc>) -> Vec<Routine> {
    let folder = |id: i64, age: i64, program: &'static [(&str, &[Slot])]| {
        program.iter().map(move |(title, slots)| {
            let plan = workout(String::new(), now, slots, PUSHED_WEEKS);
            Routine {
                id: format!("demo-{title}"),
                title: (*title).to_owned(),
                folder_id: Some(id),
                updated_at: Some(now - Duration::days(age)),
                exercises: plan.exercises,
            }
        })
    };
    folder(1, 2, &NEXT_BLOCK)
        .chain(folder(2, 90, &FULL_BODY))
        .collect()
}

/// Hevy's own templates of the built-in exercises, as an account receives them: the
/// catalog keeps Hevy's groups in the comment above each entry (`# primary | secondary`).
fn built_in_templates() -> Vec<ExerciseTemplate> {
    let mut templates = Vec::new();
    let mut groups: Option<(String, Vec<String>)> = None;
    let mut id: Option<String> = None;
    for line in CATALOG.lines() {
        if let Some((primary, secondary)) = line
            .strip_prefix("# ")
            .and_then(|comment| comment.split_once(" | "))
        {
            let secondary = match secondary {
                "-" => vec![],
                list => list.split(", ").map(str::to_owned).collect(),
            };
            groups = Some((primary.to_owned(), secondary));
        } else if let Some(entry) = line.strip_prefix("[exercise.\"") {
            id = entry.strip_suffix("\"]").map(str::to_owned);
        } else if let Some(title) = line.strip_prefix("title = \"") {
            let title = title.strip_suffix('"').unwrap().to_owned();
            let (primary, secondary) = groups.take().expect("Hevy's groups above each entry");
            templates.push(ExerciseTemplate {
                id: id.take().expect("an id before each title"),
                equipment: Some(equipment_of(&title).to_owned()),
                title,
                primary_muscle_group: primary,
                secondary_muscle_groups: secondary,
                is_custom: false,
            });
        }
    }
    templates
}

/// Hevy's equipment, guessed from the title's parenthesis: close enough for a demo.
fn equipment_of(title: &str) -> &'static str {
    [
        ("(Smith Machine", "machine"),
        ("(Barbell", "barbell"),
        ("(Dumbbell", "dumbbell"),
        ("(Machine", "machine"),
        ("(Cable", "machine"),
        ("(Kettlebell", "kettlebell"),
        ("(Band", "resistance_band"),
    ]
    .iter()
    .find(|(hint, _)| title.contains(hint))
    .map_or("none", |(_, equipment)| equipment)
}

fn id_of(title: &str) -> String {
    built_in_templates()
        .into_iter()
        .find(|t| t.title == title)
        .unwrap_or_else(|| panic!("no built-in exercise titled {title:?}"))
        .id
}

fn pretty(value: &impl Serialize) -> String {
    serde_json::to_string_pretty(value).unwrap() + "\n"
}

fn compact(value: &impl Serialize) -> String {
    serde_json::to_string(value).unwrap() + "\n"
}
