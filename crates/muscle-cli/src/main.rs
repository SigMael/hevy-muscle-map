//! Runs the muscle engine on a local export of a Hevy account and prints where the
//! working sets went, muscle by muscle, next to Hevy's own primary groups.
//!
//! Usage: muscle-cli <data-dir> <templates.json> <workouts.json> [--weeks N] [--overrides FILE]

use std::collections::BTreeMap;
use std::error::Error;
use std::fs;
use std::path::PathBuf;

use chrono::{Duration, Utc};
use muscle_engine::hevy::{ExerciseTemplate, Workout};
use muscle_engine::{
    Catalog, NotAttributed, Overrides, Referential, VolumeCalculator, VolumeReport,
};

struct Args {
    data_dir: PathBuf,
    templates: PathBuf,
    workouts: PathBuf,
    weeks: i64,
    overrides: Option<PathBuf>,
}

fn parse_args() -> Result<Args, String> {
    let usage = "usage: muscle-cli <data-dir> <templates.json> <workouts.json> [--weeks N] [--overrides FILE]";
    let mut positional = Vec::new();
    let mut weeks = 12;
    let mut overrides = None;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--weeks" => weeks = args.next().and_then(|n| n.parse().ok()).ok_or(usage)?,
            "--overrides" => overrides = Some(args.next().ok_or(usage)?.into()),
            _ => positional.push(PathBuf::from(arg)),
        }
    }
    let [data_dir, templates, workouts] =
        <[PathBuf; 3]>::try_from(positional).map_err(|_| usage)?;
    Ok(Args {
        data_dir,
        templates,
        workouts,
        weeks,
        overrides,
    })
}

fn main() -> Result<(), Box<dyn Error>> {
    let args = parse_args()?;
    let referential =
        Referential::from_toml(&fs::read_to_string(args.data_dir.join("muscles.toml"))?)?;
    let catalog = Catalog::from_toml(
        &fs::read_to_string(args.data_dir.join("exercises.toml"))?,
        &fs::read_to_string(args.data_dir.join("fallback.toml"))?,
        &referential,
    )?;
    let overrides = match &args.overrides {
        Some(path) => Overrides::from_toml(&fs::read_to_string(path)?, &referential)?,
        None => Overrides::default(),
    };
    let templates: Vec<ExerciseTemplate> =
        serde_json::from_str(&fs::read_to_string(&args.templates)?)?;
    let workouts: Vec<Workout> = serde_json::from_str(&fs::read_to_string(&args.workouts)?)?;

    let since = Utc::now() - Duration::weeks(args.weeks);
    let period: Vec<&Workout> = workouts.iter().filter(|w| w.start_time >= since).collect();
    let calculator = VolumeCalculator::new(&catalog, &templates, &overrides);
    let report = calculator.report(period.iter().copied());

    println!(
        "Last {} weeks: {} workouts, {} working sets\n",
        args.weeks, report.workouts, report.working_sets
    );
    print_muscles(&report, &referential, args.weeks as f64);
    print_hevy_groups(&period, &templates, args.weeks as f64);
    print_gaps(&report, &templates);
    Ok(())
}

fn print_muscles(report: &VolumeReport, referential: &Referential, weeks: f64) {
    println!(
        "{:<34} {:>9} {:>11}  Hevy group",
        "Muscle", "sets/week", "estimated"
    );
    let mut region = "";
    for muscle in referential.muscles() {
        if muscle.region != region {
            region = &muscle.region;
            println!("-- {region}");
        }
        let volume = report
            .by_muscle
            .get(&muscle.id)
            .copied()
            .unwrap_or_default();
        let estimated = if volume.sets > 0.0 {
            100.0 * volume.estimated_sets / volume.sets
        } else {
            0.0
        };
        println!(
            "{:<34} {:>9.1} {:>10.0}%  {}",
            muscle.name,
            volume.sets / weeks,
            estimated,
            muscle.hevy_group
        );
    }
}

/// Hevy's own view, counting each working set once under the exercise's primary group.
fn print_hevy_groups(workouts: &[&Workout], templates: &[ExerciseTemplate], weeks: f64) {
    let groups: BTreeMap<&str, &str> = templates
        .iter()
        .map(|t| (t.id.as_str(), t.primary_muscle_group.as_str()))
        .collect();
    let mut sets: BTreeMap<&str, usize> = BTreeMap::new();
    for exercise in workouts.iter().flat_map(|w| &w.exercises) {
        let group = groups
            .get(exercise.exercise_template_id.as_str())
            .copied()
            .unwrap_or("unknown");
        *sets.entry(group).or_default() += exercise.working_sets();
    }
    let mut sets: Vec<_> = sets.into_iter().collect();
    sets.sort_by_key(|(_, count)| std::cmp::Reverse(*count));
    println!("\nHevy primary groups (sets/week):");
    for (group, count) in sets {
        println!("  {:<14} {:>5.1}", group, count as f64 / weeks);
    }
}

fn print_gaps(report: &VolumeReport, templates: &[ExerciseTemplate]) {
    println!("\nNot attributed to any muscle:");
    for (reason, sets) in &report.not_attributed {
        let label = match reason {
            NotAttributed::Kind(kind) => format!("{kind:?}").to_lowercase(),
            NotAttributed::NoMuscleGroup => "Hevy group full_body/other".to_owned(),
            NotAttributed::UnknownTemplate => "unknown exercise".to_owned(),
        };
        println!("  {label:<28} {sets:>5} sets");
    }
    let titles: BTreeMap<&str, &str> = templates
        .iter()
        .map(|t| (t.id.as_str(), t.title.as_str()))
        .collect();
    let mut estimated: Vec<_> = report.estimated_exercises.iter().collect();
    estimated.sort_by_key(|(_, sets)| std::cmp::Reverse(**sets));
    let total: usize = estimated.iter().map(|(_, sets)| **sets).sum();
    println!(
        "\nEstimated from Hevy groups: {total} sets over {} exercises. Most used:",
        estimated.len()
    );
    for (id, sets) in estimated.into_iter().take(15) {
        println!(
            "  {:<44} {:>5} sets",
            titles.get(id.as_str()).copied().unwrap_or(id),
            sets
        );
    }
}
