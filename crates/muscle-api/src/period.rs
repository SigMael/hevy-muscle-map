//! The period a page looks at: the last `weeks` weeks of workouts.

use std::collections::{BTreeSet, HashMap};

use chrono::{DateTime, Duration, NaiveDate, Utc};
use muscle_engine::hevy::Workout;

use crate::error::ApiError;
use crate::store::Account;

const MAX_WEEKS: u32 = 520;

/// The `weeks` query parameter, or `default` when absent.
pub fn weeks(param: Option<u32>, default: u32) -> Result<u32, ApiError> {
    let weeks = param.unwrap_or(default);
    if (1..=MAX_WEEKS).contains(&weeks) {
        Ok(weeks)
    } else {
        Err(ApiError::BadRequest("weeks must be between 1 and 520"))
    }
}

/// The workouts started in the `weeks` weeks before `now`.
pub fn workouts(account: &Account, weeks: u32, now: DateTime<Utc>) -> Vec<&Workout> {
    let since = now - Duration::weeks(i64::from(weeks));
    account
        .workouts
        .values()
        .filter(|w| w.start_time >= since)
        .collect()
}

/// The weeks a period's averages are taken over, counted back from now.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Span {
    /// The whole period, or the weeks since the user's first workout when that is less:
    /// three weeks of training are not averaged over three months.
    pub weeks: u32,
    /// Those without a single workout. They count in the averages: a break is a break.
    pub empty_weeks: u32,
}

impl Span {
    /// Workouts a week when the user trains. Unlike the averages, a break leaves it as it
    /// was: coming back from holidays, nobody plans to train half as often.
    pub fn pace(self, workouts: usize) -> f64 {
        let trained = self.weeks - self.empty_weeks;
        workouts as f64 / f64::from(trained.max(1))
    }
}

/// What the `weeks` weeks before `now` really cover for this user.
pub fn span(account: &Account, weeks: u32, now: DateTime<Utc>) -> Span {
    let trained: BTreeSet<u32> = account
        .workouts
        .values()
        .map(|w| weeks_before(w, now))
        .collect();
    let covered = trained.last().map_or(weeks, |&first| weeks.min(first + 1));
    let trained = trained.range(..covered).count() as u32;
    Span {
        weeks: covered,
        empty_weeks: covered - trained,
    }
}

/// The period's workouts by week, oldest week first: seven-day weeks ending now, as the
/// averages count them, so the last one is never a week that has only just begun.
pub fn by_week<'w>(
    workouts: &[&'w Workout],
    span: Span,
    now: DateTime<Utc>,
) -> Vec<Vec<&'w Workout>> {
    let mut by_week = vec![Vec::new(); span.weeks as usize];
    for &workout in workouts {
        // A workout started to the second at the period's edge belongs to its first week.
        let age = weeks_before(workout, now).min(span.weeks - 1);
        by_week[(span.weeks - 1 - age) as usize].push(workout);
    }
    by_week
}

/// The first day of each of the period's weeks, in the order of [`by_week`].
pub fn week_starts(span: Span, now: DateTime<Utc>) -> Vec<NaiveDate> {
    (1..=span.weeks)
        .rev()
        .map(|age| (now - Duration::weeks(i64::from(age))).date_naive())
        .collect()
}

/// How many full weeks before `now` the workout started; 0 within the last seven days.
fn weeks_before(workout: &Workout, now: DateTime<Utc>) -> u32 {
    let age = now.signed_duration_since(workout.start_time);
    u32::try_from(age.num_seconds().max(0) / Duration::weeks(1).num_seconds())
        .unwrap_or(u32::MAX - 1)
}

/// Working sets (warm-ups left out) per exercise template.
pub fn working_sets<'w>(workouts: &[&'w Workout]) -> HashMap<&'w str, usize> {
    let mut sets = HashMap::new();
    for exercise in workouts.iter().flat_map(|w| &w.exercises) {
        *sets
            .entry(exercise.exercise_template_id.as_str())
            .or_default() += exercise.working_sets();
    }
    sets
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;
    use serde_json::json;

    use super::*;

    fn now() -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2026, 12, 21, 12, 0, 0).unwrap()
    }

    /// An account with one workout for each number of days ago.
    fn account(days_ago: &[i64]) -> Account {
        let workouts = days_ago
            .iter()
            .map(|days| {
                let start = (now() - Duration::days(*days)).to_rfc3339();
                let workout: Workout =
                    serde_json::from_value(json!({ "id": start, "start_time": start })).unwrap();
                (workout.id.clone(), workout)
            })
            .collect();
        Account {
            workouts,
            ..Account::default()
        }
    }

    #[test]
    fn a_recent_account_is_averaged_since_its_first_workout() {
        let span = span(&account(&[1, 8, 15, 20]), 12, now());

        assert_eq!((span.weeks, span.empty_weeks), (3, 0));
    }

    #[test]
    fn weeks_off_after_the_first_workout_count_and_are_reported() {
        let span = span(&account(&[2, 30, 400]), 6, now());

        assert_eq!((span.weeks, span.empty_weeks), (6, 4));
    }

    #[test]
    fn a_break_does_not_slow_the_pace_down() {
        let account = account(&[1, 3, 5, 29, 31, 33]);
        let span = span(&account, 12, now());

        assert_eq!((span.weeks, span.empty_weeks), (5, 3));
        assert_eq!(span.pace(6), 3.0);
    }

    #[test]
    fn workouts_fall_in_seven_day_weeks_ending_now() {
        let account = account(&[0, 6, 7, 21]);
        let span = span(&account, 3, now());
        let period = workouts(&account, 3, now());

        let counts: Vec<_> = by_week(&period, span, now()).iter().map(Vec::len).collect();
        let starts: Vec<_> = week_starts(span, now())
            .iter()
            .map(ToString::to_string)
            .collect();

        assert_eq!(counts, [1, 1, 2]);
        assert_eq!(starts, ["2026-11-30", "2026-12-07", "2026-12-14"]);
    }

    #[test]
    fn without_any_workout_the_whole_period_is_empty() {
        let span = span(&account(&[]), 4, now());

        assert_eq!((span.weeks, span.empty_weeks), (4, 4));
        assert_eq!(span.pace(0), 0.0);
    }
}
