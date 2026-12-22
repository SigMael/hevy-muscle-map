import { MuscleLine, Routine, RoutineExercise } from './models';
import {
  confirmedShare,
  contributions,
  currentFolder,
  inSession,
  mainMuscles,
  planned,
  toConfirm,
  usualCycle,
  weeklyContributions,
} from './program';

function muscle(id: string, setsPerWeek: number, region: MuscleLine['region'] = 'legs') {
  return {
    id,
    name: id,
    name_fr: id,
    region,
    hevy_group: id,
    sets_per_week: setsPerWeek,
    estimated_share: 0,
  } satisfies MuscleLine;
}

function exercise(
  title: string,
  sets: number,
  muscles: Record<string, number>,
  source: RoutineExercise['source'] = 'curated',
): RoutineExercise {
  return { template_id: title, title, working_sets: sets, source, muscles };
}

function routine(title: string, exercises: RoutineExercise[], extra: Partial<Routine> = {}) {
  return { id: title, title, folder_id: 1, updated_at: null, exercises, ...extra };
}

const TODAY = [muscle('quadriceps', 12), muscle('hamstrings', 9), muscle('gastrocnemius', 2)];
const LEGS = routine('Legs', [
  exercise('Squat', 4, { quadriceps: 1 }),
  exercise('Deadlift', 3, { hamstrings: 1, quadriceps: 0.5 }),
  exercise('Leg Curl', 2, { hamstrings: 1 }, 'guess'),
]);
const PUSH = routine('Push', [exercise('Bench Press', 4, { chest_sternal: 1 })]);

function volumes(lines: MuscleLine[]): Record<string, number> {
  return Object.fromEntries(lines.map((m) => [m.id, m.sets_per_week]));
}

describe('planned', () => {
  it('adds up the sets of a cycle, brought to a week, and what is estimated', () => {
    const lines = planned(TODAY, [LEGS, PUSH], 14 / 3);

    // One and a half cycles a week: 5.5 × 1.5, 5 × 1.5.
    expect(volumes(lines)).toEqual({ quadriceps: 8.25, hamstrings: 7.5, gastrocnemius: 0 });
    expect(lines.map((m) => m.estimated_share)).toEqual([0, 0.4, 0]);
  });

  it('brings less the longer the cycle', () => {
    expect(volumes(planned(TODAY, [LEGS], 7))['quadriceps']).toBe(5.5);
    expect(volumes(planned(TODAY, [LEGS], 10))['quadriceps']).toBe(3.85);
  });

  it('is nothing without a routine', () => {
    expect(planned(TODAY, [], 3).every((m) => m.sets_per_week === 0)).toBe(true);
  });
});

describe('usualCycle', () => {
  it('is as long as the user takes for that many sessions, a week by default', () => {
    expect(usualCycle(4, 3.5)).toBe(8);
    expect(usualCycle(3, 6)).toBe(4);
    expect(usualCycle(3, 0)).toBe(7);
    expect(usualCycle(6, 0.5)).toBe(28);
  });
});

describe('currentFolder', () => {
  it('is the one of the last routine changed, even the default one', () => {
    const old = routine('Old', [], { folder_id: 1, updated_at: '2026-01-05T10:00:00Z' });
    const recent = routine('New', [], { folder_id: null, updated_at: '2026-12-01T10:00:00Z' });
    expect(currentFolder([old, recent])).toBeNull();
    expect(currentFolder([old])).toBe(1);
  });
});

describe('mainMuscles', () => {
  it('are those with the most sets', () => {
    expect(mainMuscles(LEGS, TODAY, 1).map((m) => m.id)).toEqual(['quadriceps']);
    expect(mainMuscles(LEGS, TODAY, 3).map((m) => m.id)).toEqual(['quadriceps', 'hamstrings']);
  });
});

describe('a session', () => {
  it('brings each muscle its sets, whatever the length of the cycle', () => {
    expect(volumes(inSession(TODAY, LEGS))).toEqual({
      quadriceps: 5.5,
      hamstrings: 5,
      gastrocnemius: 0,
    });
  });

  it('says which exercises they come from, the biggest part first', () => {
    const parts = contributions(LEGS, 'quadriceps');

    expect(parts.map((p) => [p.exercise.title, p.weight, p.sets])).toEqual([
      ['Squat', 1, 4],
      ['Deadlift', 0.5, 1.5],
    ]);
    expect(contributions(LEGS, 'gastrocnemius')).toEqual([]);
  });
});

describe('what is to confirm', () => {
  const exercise = (title: string, source: RoutineExercise['source'], sets: number) => ({
    template_id: title,
    title,
    working_sets: sets,
    source,
    muscles: {},
  });
  const UPPER = routine('Upper', [
    exercise('Bench Press', 'curated', 5),
    exercise('My machine', 'guess', 2),
    exercise('My cable', 'correction', 3),
  ]);
  const LOWER = routine('Lower', [
    exercise('My machine', 'guess', 2),
    exercise('My stretch', 'none', 3),
    exercise('My press', 'estimate', 5),
  ]);

  it('is each exercise guessed or not counted, once, the most sets first', () => {
    expect(toConfirm([UPPER, LOWER]).map((u) => [u.exercise.title, u.sets])).toEqual([
      ['My press', 5],
      ['My machine', 4],
      ['My stretch', 3],
    ]);
    expect(confirmedShare([UPPER, LOWER])).toBeCloseTo(0.4);
    expect(confirmedShare([])).toBe(1);
  });
});

describe('weeklyContributions', () => {
  it('says which session and exercise a muscle’s week comes from', () => {
    const other = routine('Other', [
      {
        template_id: 'x',
        title: 'Curl',
        working_sets: 6,
        source: 'curated',
        muscles: { quadriceps: 1 },
      },
    ]);
    const parts = weeklyContributions([LEGS, other], 'quadriceps', 14);

    expect(parts.map((p) => [p.routine.title, p.exercise.title, p.sets])).toEqual([
      ['Other', 'Curl', 3],
      [LEGS.title, 'Squat', 2],
      [LEGS.title, 'Deadlift', 0.75],
    ]);
  });
});
