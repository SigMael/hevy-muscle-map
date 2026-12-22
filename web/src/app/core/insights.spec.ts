import { DEFAULT_GOALS, Goals } from './goals';
import {
  comparisons,
  hidesADifference,
  imbalances,
  movers,
  recommendations,
  trendOf,
  verdictOf,
} from './insights';
import { Library, LibraryExercise, MuscleLine } from './models';
import { muscleColor, zoneOf } from './zones';

function muscle(id: string, setsPerWeek: number, hevyGroup = 'shoulders'): MuscleLine {
  return {
    id,
    name: id,
    name_fr: id,
    region: 'shoulders',
    hevy_group: hevyGroup,
    sets_per_week: setsPerWeek,
    estimated_share: 0,
  };
}

function exercise(
  title: string,
  muscles: Record<string, number>,
  extra: Partial<LibraryExercise> = {},
): LibraryExercise {
  return {
    template_id: title,
    title,
    custom: false,
    source: 'curated',
    muscles,
    working_sets: 0,
    ...extra,
  };
}

const goals = (muscles: Goals['muscles']): Goals => ({ ...DEFAULT_GOALS, muscles });

describe('zones', () => {
  it('sorts weekly sets into the research-based zones', () => {
    expect([0, 2, 4, 9.9, 10, 20, 20.5].map(zoneOf)).toEqual([
      'none',
      'low',
      'growth',
      'growth',
      'solid',
      'solid',
      'high',
    ]);
  });
});

describe('muscle colours', () => {
  it('marks an untrained muscle in red, but leaves one the user ignores neutral', () => {
    expect(muscleColor(0, false, false)).toBe('#dc3c3d');
    expect(muscleColor(0, false, true)).toBe('#dc3c3d');
    expect(muscleColor(0, true, false)).toBe('#d9d9d9');
    expect(muscleColor(2, true, false)).toBe('#84b9f3');
  });
});

describe('verdictOf', () => {
  it('measures a muscle against its target before its zone', () => {
    const wanted = goals({ lats: 'priority', soleus: 'low', biceps_brachii: 'ignore' });

    expect(verdictOf(wanted, muscle('lats', 6))).toBe('short');
    expect(verdictOf(wanted, muscle('lats', 12))).toBe('solid');
    expect(verdictOf(wanted, muscle('hamstrings', 6))).toBe('growth');
    expect(verdictOf(wanted, muscle('hamstrings', 0))).toBe('none');
    expect(verdictOf(wanted, muscle('soleus', 2.5))).toBe('kept');
    expect(verdictOf(wanted, muscle('biceps_brachii', 0))).toBe('ignored');
  });
});

describe('week after week', () => {
  it('sets the last half of the period against the one before', () => {
    expect(trendOf([9, 4, 6, 8, 10])).toBe(4);
    expect(trendOf([4, 8, 6])).toBeUndefined();
  });

  it('shows the priorities first, then what moved the most', () => {
    const weekly = (id: string, byWeek: number[]) => ({ ...muscle(id, 5), by_week: byWeek });
    const muscles = [
      weekly('lats', [5, 5, 5, 5]),
      weekly('delt_rear', [6, 6, 2, 2]),
      weekly('neck', [0, 0, 9, 9]),
      weekly('delt_side', [4, 4, 5, 5]),
    ];

    expect(movers(muscles, goals({ lats: 'priority' }), 3).map((m) => m.id)).toEqual([
      'lats',
      'delt_rear',
      'delt_side',
    ]);
  });
});

describe('imbalances', () => {
  it('compares the busiest muscle of each side and keeps ratios of two or more', () => {
    const muscles = [
      muscle('delt_front', 8),
      muscle('delt_rear', 2),
      muscle('quadriceps', 10),
      muscle('hamstrings', 6),
      muscle('biceps_brachii', 1),
      muscle('brachialis', 1.5),
      muscle('triceps_long', 3),
      muscle('triceps_lateral_medial', 2),
    ];
    const result = imbalances(muscles, DEFAULT_GOALS);

    expect(result.map((i) => [i.pair, i.strong.muscle.id, i.weak.muscle.id, i.ratio])).toEqual([
      ['delts', 'delt_front', 'delt_rear', 4],
    ]);
  });

  it('leaves alone a gap the user asked for', () => {
    const muscles = [muscle('quadriceps', 10), muscle('hamstrings', 4)];

    expect(imbalances(muscles, DEFAULT_GOALS).length).toBe(1);
    expect(imbalances(muscles, goals({ quadriceps: 'priority' }))).toEqual([]);
    expect(imbalances(muscles, goals({ hamstrings: 'ignore' }))).toEqual([]);
  });
});

describe('comparisons', () => {
  it('sets each Hevy number against its muscles, the biggest hidden difference first', () => {
    const result = comparisons(
      [
        muscle('delt_side', 5),
        muscle('delt_front', 8),
        muscle('delt_rear', 2),
        muscle('biceps_brachii', 6, 'biceps'),
        muscle('brachialis', 5, 'biceps'),
        muscle('hamstrings', 9, 'hamstrings'),
        muscle('neck', 1, 'neck'),
      ],
      [
        { group: 'biceps', sets_per_week: 11 },
        { group: 'cardio', sets_per_week: 3 },
        { group: 'hamstrings', sets_per_week: 14 },
        { group: 'neck', sets_per_week: 2 },
        { group: 'shoulders', sets_per_week: 10 },
      ],
      DEFAULT_GOALS,
    );

    expect(result.map((c) => [c.group, c.hevySetsPerWeek, hidesADifference(c)])).toEqual([
      ['shoulders', 10, true],
      ['hamstrings', 14, false],
      ['biceps', 11, false],
    ]);
    expect(result[0].muscles.map((m) => m.id)).toEqual(['delt_front', 'delt_side', 'delt_rear']);
  });

  it('orders groups that both leave a muscle at zero by Hevy’s count', () => {
    const result = comparisons(
      [
        muscle('delt_front', 8),
        muscle('delt_rear', 0),
        muscle('mid_traps', 6, 'back'),
        muscle('lats', 0, 'back'),
      ],
      [
        { group: 'back', sets_per_week: 7 },
        { group: 'shoulders', sets_per_week: 12 },
      ],
      DEFAULT_GOALS,
    );

    expect(result.map((c) => c.group)).toEqual(['shoulders', 'back']);
  });
});

describe('recommendations', () => {
  const library: Library = {
    weeks: 4,
    averaged_weeks: 4,
    muscles: [muscle('delt_rear', 4)],
    exercises: [
      exercise('Gorilla Row', { delt_rear: 0.75, lats: 1 }),
      exercise('Rear Delt Reverse Fly (Dumbbell)', { delt_rear: 1 }, { common: true }),
      exercise('Rear Delt Reverse Fly (Cable)', { delt_rear: 1 }, { common: true }),
      exercise('Face Pull', { delt_rear: 1, mid_traps: 0.5 }, { common: true, working_sets: 12 }),
      exercise('Bent Over Row', { delt_rear: 0.5, lats: 1 }, { working_sets: 20 }),
      exercise('Snatch', {}, { working_sets: 10 }),
    ],
  };

  it('suggests more of what you do, then staples, one variant per movement', () => {
    const result = recommendations(library, 'delt_rear', 10);

    expect(result.map((r) => [r.exercise.title, r.sets, r.known])).toEqual([
      ['Face Pull', 6, true],
      ['Rear Delt Reverse Fly (Cable)', 6, false],
      ['Gorilla Row', 8, false],
    ]);
  });

  it('among exercises you already do, puts the most targeted first', () => {
    const arms: Library = {
      weeks: 4,
      averaged_weeks: 4,
      muscles: [muscle('brachialis', 6)],
      exercises: [
        exercise('Bicep Curl (Dumbbell)', { brachialis: 0.75 }, { common: true, working_sets: 20 }),
        exercise('Hammer Curl (Cable)', { brachialis: 1 }, { working_sets: 10 }),
      ],
    };

    expect(recommendations(arms, 'brachialis', 10).map((r) => r.exercise.title)).toEqual([
      'Hammer Curl (Cable)',
      'Bicep Curl (Dumbbell)',
    ]);
  });

  it('has nothing to add once the muscle reaches its target', () => {
    expect(
      recommendations({ ...library, muscles: [muscle('delt_rear', 12)] }, 'delt_rear', 10),
    ).toEqual([]);
  });
});
