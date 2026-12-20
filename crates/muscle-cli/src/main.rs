//! Runs the muscle engine on a local export of a Hevy account.
//!
//! - `report`: where the working sets went, muscle by muscle, next to Hevy's own groups.
//! - `suggest`: for each custom exercise, the built-in exercise whose mapping fits best;
//!   accepted suggestions can be written as overrides and fed back to `report`.

use std::collections::{BTreeMap, HashMap};
use std::error::Error;
use std::fs;
use std::path::PathBuf;

use chrono::{Duration, Utc};
use clap::{Args, Parser, Subcommand, ValueEnum};
use muscle_engine::hevy::{ExerciseTemplate, Workout};
use muscle_engine::{
    Catalog, Confidence, NotAttributed, Overrides, Referential, Suggester, VolumeCalculator,
    VolumeReport, exercises_to_toml,
};

#[derive(Parser)]
#[command(about = "Fine-grained muscle volume from a Hevy export")]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Fractional working sets per muscle over the last weeks.
    Report {
        #[command(flatten)]
        input: Input,
        /// A user's own corrections, in the catalog's TOML format.
        #[arg(long)]
        overrides: Option<PathBuf>,
        /// Also count the weightlifting competition lifts (snatch, clean, jerk) in the muscles.
        #[arg(long)]
        lifts_in_muscles: bool,
    },
    /// Suggest a built-in mapping for each custom exercise used over the last weeks.
    Suggest {
        #[command(flatten)]
        input: Input,
        /// Write the suggestions at or above this confidence as overrides.
        #[arg(long, value_enum, requires = "write")]
        accept: Option<Level>,
        /// File to write the accepted suggestions to.
        #[arg(long)]
        write: Option<PathBuf>,
    },
}

#[derive(Args)]
struct Input {
    /// Folder holding muscles.toml, exercises.toml and fallback.toml.
    #[arg(long, default_value = "data")]
    data: PathBuf,
    /// JSON array of the account's exercise templates.
    #[arg(long, default_value = "local/templates.json")]
    templates: PathBuf,
    /// JSON array of the account's workouts.
    #[arg(long, default_value = "local/workouts.json")]
    workouts: PathBuf,
    /// Only look at workouts of the last N weeks.
    #[arg(long, default_value_t = 12)]
    weeks: i64,
}

#[derive(Clone, Copy, ValueEnum)]
enum Level {
    Exact,
    High,
    Medium,
}

impl Level {
    fn accepts(self, confidence: Confidence) -> bool {
        let minimum = match self {
            Self::Exact => Confidence::Exact,
            Self::High => Confidence::High,
            Self::Medium => Confidence::Medium,
        };
        confidence >= minimum
    }
}

struct Account {
    referential: Referential,
    catalog: Catalog,
    templates: Vec<ExerciseTemplate>,
    workouts: Vec<Workout>,
}

impl Account {
    fn load(input: &Input) -> Result<Self, Box<dyn Error>> {
        let read = |name: &str| fs::read_to_string(input.data.join(name));
        let referential = Referential::from_toml(&read("muscles.toml")?)?;
        let catalog = Catalog::from_toml(
            &read("exercises.toml")?,
            &read("fallback.toml")?,
            &referential,
        )?;
        let templates = serde_json::from_str(&fs::read_to_string(&input.templates)?)?;
        let since = Utc::now() - Duration::weeks(input.weeks);
        let workouts: Vec<Workout> = serde_json::from_str(&fs::read_to_string(&input.workouts)?)?;
        let workouts = workouts
            .into_iter()
            .filter(|w| w.start_time >= since)
            .collect();
        Ok(Self {
            referential,
            catalog,
            templates,
            workouts,
        })
    }

    fn working_sets_by_template(&self) -> HashMap<&str, usize> {
        let mut sets = HashMap::new();
        for exercise in self.workouts.iter().flat_map(|w| &w.exercises) {
            *sets
                .entry(exercise.exercise_template_id.as_str())
                .or_default() += exercise.working_sets();
        }
        sets
    }
}

fn main() -> Result<(), Box<dyn Error>> {
    match Cli::parse().command {
        Command::Report {
            input,
            overrides,
            lifts_in_muscles,
        } => {
            let account = Account::load(&input)?;
            let overrides = match overrides {
                Some(path) => {
                    Overrides::from_toml(&fs::read_to_string(path)?, &account.referential)?
                }
                None => Overrides::default(),
            };
            report(&account, &overrides, lifts_in_muscles, input.weeks as f64);
        }
        Command::Suggest {
            input,
            accept,
            write,
        } => {
            let account = Account::load(&input)?;
            let suggestions = suggest(&account);
            if let (Some(level), Some(path)) = (accept, write) {
                let entries: Vec<_> = suggestions
                    .iter()
                    .filter(|(_, confidence, _)| level.accepts(*confidence))
                    .filter_map(|(custom, _, built_in)| {
                        let mapping = account.catalog.mapping(built_in)?;
                        Some((custom.id.as_str(), custom.title.as_str(), mapping))
                    })
                    .collect();
                fs::write(&path, exercises_to_toml(entries.iter().copied()))?;
                println!("\nWrote {} overrides to {}", entries.len(), path.display());
            }
        }
    }
    Ok(())
}

fn report(account: &Account, overrides: &Overrides, lifts_in_muscles: bool, weeks: f64) {
    let mut calculator = VolumeCalculator::new(&account.catalog, &account.templates, overrides);
    if lifts_in_muscles {
        calculator = calculator.with_competition_lifts_in_muscles();
    }
    let report = calculator.report(&account.workouts);
    println!(
        "{} workouts, {} working sets\n",
        report.workouts, report.working_sets
    );
    print_muscles(&report, &account.referential, weeks);
    print_weightlifting(&report);
    print_hevy_groups(account, weeks);
    print_gaps(&report, &account.templates);
}

/// Prints the best suggestion for each custom exercise, most used first, and returns
/// `(custom exercise, confidence, suggested built-in id)`.
fn suggest(account: &Account) -> Vec<(&ExerciseTemplate, Confidence, String)> {
    let suggester = Suggester::new(&account.catalog, &account.templates);
    let sets = account.working_sets_by_template();
    let mut customs: Vec<_> = account
        .templates
        .iter()
        .filter(|t| t.is_custom && sets.contains_key(t.id.as_str()))
        .collect();
    customs.sort_by_key(|t| std::cmp::Reverse(sets[t.id.as_str()]));

    let mut by_confidence: BTreeMap<Option<Confidence>, usize> = BTreeMap::new();
    let mut suggestions = Vec::new();
    println!(
        "{:>5}  {:<44} {:<6} {:>5}  Suggested built-in",
        "sets", "Custom exercise", "", "score"
    );
    for custom in customs {
        let used = sets[custom.id.as_str()];
        let best = suggester.suggest(custom, 1).into_iter().next();
        *by_confidence
            .entry(best.as_ref().map(|s| s.confidence))
            .or_default() += used;
        let title = clip(&custom.title, 44);
        match best {
            Some(s) => {
                let confidence = format!("{:?}", s.confidence);
                println!(
                    "{used:>5}  {title:<44} {confidence:<6} {:>5.2}  {}",
                    s.score, s.title
                );
                suggestions.push((custom, s.confidence, s.template_id));
            }
            None => println!("{used:>5}  {title:<44} none"),
        }
    }
    let total: usize = by_confidence.values().sum();
    println!("\nSets of custom exercises by confidence of the best suggestion ({total} sets):");
    for (confidence, used) in by_confidence.iter().rev() {
        let label = confidence.map_or("none".to_owned(), |c| format!("{c:?}"));
        println!(
            "  {label:<7} {used:>5} sets  {:>3.0}%",
            100.0 * *used as f64 / total as f64
        );
    }
    suggestions
}

fn clip(text: &str, width: usize) -> String {
    text.trim().chars().take(width).collect()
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
    let (sets, estimated) = report
        .by_muscle
        .values()
        .fold((0.0, 0.0), |(sets, estimated), v| {
            (sets + v.sets, estimated + v.estimated_sets)
        });
    if sets > 0.0 {
        println!(
            "{:<34} {:>9.1} {:>10.0}%",
            "All muscles",
            sets / weeks,
            100.0 * estimated / sets
        );
    }
}

fn print_weightlifting(report: &VolumeReport) {
    if report.weightlifting.is_empty() {
        return;
    }
    println!(
        "\nWeightlifting (snatch, clean and jerk are not in the muscle map unless --lifts-in-muscles):"
    );
    for (family, volume) in &report.weightlifting {
        println!(
            "  {:<15} {:>5} sets {:>6} reps {:>9.0} kg",
            family.as_str(),
            volume.sets,
            volume.reps,
            volume.tonnage_kg
        );
    }
}

/// Hevy's own view, counting each working set once under the exercise's primary group.
fn print_hevy_groups(account: &Account, weeks: f64) {
    let groups: BTreeMap<&str, &str> = account
        .templates
        .iter()
        .map(|t| (t.id.as_str(), t.primary_muscle_group.as_str()))
        .collect();
    let mut sets: BTreeMap<&str, usize> = BTreeMap::new();
    for (id, used) in account.working_sets_by_template() {
        *sets
            .entry(groups.get(id).copied().unwrap_or("unknown"))
            .or_default() += used;
    }
    let mut sets: Vec<_> = sets.into_iter().collect();
    sets.sort_by_key(|(_, used)| std::cmp::Reverse(*used));
    println!("\nHevy primary groups (sets/week):");
    for (group, used) in sets {
        println!("  {:<14} {:>5.1}", group, used as f64 / weeks);
    }
}

fn print_gaps(report: &VolumeReport, templates: &[ExerciseTemplate]) {
    println!("\nNot attributed to any muscle:");
    for (reason, sets) in &report.not_attributed {
        let label = match reason {
            NotAttributed::Kind(kind) => kind.as_str().to_owned(),
            NotAttributed::NoMuscleGroup => "Hevy group full_body/other".to_owned(),
            NotAttributed::UnknownTemplate => "unknown exercise".to_owned(),
            NotAttributed::CompetitionLift => "weightlifting lifts".to_owned(),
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
