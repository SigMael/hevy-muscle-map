import { Library, LibraryExercise, MuscleLine, Routine, RoutineExercise } from './models';
import {
  addFix,
  coverageOf,
  currentFolder,
  fixFor,
  mainMuscles,
  planned,
  usualCycle,
  withFixes,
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
    expect(mainMuscles(LEGS, TODAY).map((m) => m.id)).toEqual(['quadriceps', 'hamstrings']);
  });
});

describe('coverageOf', () => {
  it('asks more of the priorities, puts them first, and leaves accessory muscles aside', () => {
    const lines = [
      muscle('quadriceps', 22),
      muscle('gastrocnemius', 0),
      muscle('hamstrings', 9),
      muscle('neck', 0),
    ];
    const coverage = coverageOf(lines, ['hamstrings']);

    expect(coverage.short.map((m) => m.id)).toEqual(['hamstrings', 'gastrocnemius']);
    expect([coverage.covered, coverage.total]).toEqual([1, 3]);
    expect(coverage.high.map((m) => m.id)).toEqual(['quadriceps']);
  });
});

describe('fixFor', () => {
  const library: Library = {
    weeks: 12,
    averaged_weeks: 12,
    muscles: [...TODAY, muscle('chest_sternal', 6, 'chest')],
    exercises: [
      {
        ...exercise('Calf Raise', 0, { gastrocnemius: 1 }),
        custom: false,
        source: 'curated',
      } satisfies LibraryExercise,
    ],
  };

  it('prefers more sets of the most targeted exercise already planned', () => {
    const fix = fixFor(muscle('hamstrings', 7.5), true, [LEGS, PUSH], 14 / 3, library)!;

    expect([fix.exercise.title, fix.routine.title, fix.added]).toEqual(['Leg Curl', 'Legs', false]);
    // 2.5 sets a week missing, one session and a half a week.
    expect(fix.sets).toBe(2);
  });

  it('else adds an exercise to the session of that region, a few sets at most', () => {
    const fix = fixFor(muscle('gastrocnemius', 0), true, [PUSH, LEGS], 7, library)!;

    expect([fix.exercise.title, fix.routine.title, fix.added]).toEqual([
      'Calf Raise',
      'Legs',
      true,
    ]);
    expect(fix.sets).toBe(3);
  });

  it('has nothing to say of a muscle on target, nor without any exercise for it', () => {
    expect(fixFor(muscle('hamstrings', 4), false, [LEGS], 7, library)).toBeUndefined();
    expect(fixFor(muscle('gastrocnemius', 0), false, [LEGS], 7, undefined)).toBeUndefined();
  });

  it('can be tried: the program changes, the saved routines do not', () => {
    const more = fixFor(muscle('hamstrings', 7.5), true, [LEGS, PUSH], 14 / 3, library)!;
    const add = fixFor(muscle('gastrocnemius', 0), false, [LEGS, PUSH], 14 / 3, library)!;
    const fixes = addFix(addFix(addFix([], more), add), { ...more, sets: 1 });
    expect(fixes.map((f) => f.sets)).toEqual([3, 3]);

    const changed = withFixes([LEGS, PUSH], fixes);
    expect(volumes(planned(TODAY, changed, 14 / 3))).toEqual({
      quadriceps: 8.25,
      hamstrings: 12,
      gastrocnemius: 4.5,
    });
    expect(LEGS.exercises[2].working_sets).toBe(2);
    expect(changed[1]).toEqual(PUSH);
  });
});
