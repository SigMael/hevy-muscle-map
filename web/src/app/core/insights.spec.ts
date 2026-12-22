import {
  comparisons,
  hidesADifference,
  imbalances,
  missingSets,
  movers,
  recommendations,
  trendOf,
  underMinimum,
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
  it('marks an untrained muscle in red, but leaves small accessory muscles neutral', () => {
    expect(muscleColor('glute_med', 0, false)).toBe('#dc3c3d');
    expect(muscleColor('glute_med', 0, true)).toBe('#dc3c3d');
    expect(muscleColor('neck', 0, false)).toBe('#d9d9d9');
    expect(muscleColor('neck', 2, false)).toBe('#84b9f3');
  });
});

describe('targets', () => {
  it('asks 10 sets of a muscle the user wants to bring up, 4 of the others', () => {
    expect([missingSets(2.5, true), missingSets(2.5, false)]).toEqual([8, 2]);
    expect([missingSets(6, true), missingSets(6, false)]).toEqual([4, 0]);
  });

  it('calls a muscle in the growth zone short only when it is a priority', () => {
    expect([verdictOf(6, true), verdictOf(6, false), verdictOf(12, true)]).toEqual([
      'focus',
      'growth',
      'solid',
    ]);
  });

  it('lists the other muscles under the minimum in order, small accessory ones aside', () => {
    const muscles = [
      muscle('delt_front', 3),
      muscle('delt_rear', 2),
      muscle('neck', 0),
      muscle('lats', 5),
      muscle('soleus', 0),
    ];

    expect(underMinimum(muscles, ['delt_rear']).map((m) => m.id)).toEqual(['delt_front', 'soleus']);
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

    expect(movers(muscles, ['lats'], 3).map((m) => m.id)).toEqual([
      'lats',
      'delt_rear',
      'delt_side',
    ]);
  });
});

describe('imbalances', () => {
  it('compares the busiest muscle of each side and keeps ratios of two or more', () => {
    const result = imbalances([
      muscle('delt_front', 8),
      muscle('delt_rear', 2),
      muscle('quadriceps', 10),
      muscle('hamstrings', 6),
      muscle('biceps_brachii', 1),
      muscle('brachialis', 1.5),
      muscle('triceps_long', 3),
      muscle('triceps_lateral_medial', 2),
    ]);

    expect(result.map((i) => [i.pair, i.strong.muscle.id, i.weak.muscle.id, i.ratio])).toEqual([
      ['delts', 'delt_front', 'delt_rear', 4],
    ]);
  });

  it('counts a muscle detailed into its parts through them', () => {
    const result = imbalances([
      { ...muscle('vastus_lateralis', 6), part_of: 'quadriceps' },
      { ...muscle('vastus_medialis', 6), part_of: 'quadriceps' },
      { ...muscle('quads_rectus_femoris', 1), part_of: 'quadriceps' },
      muscle('hamstrings', 11),
    ]);

    expect(result.map((i) => i.pair)).not.toContain('thighs');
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
        muscle('mid_back', 6, 'back'),
        muscle('lats', 0, 'back'),
      ],
      [
        { group: 'back', sets_per_week: 7 },
        { group: 'shoulders', sets_per_week: 12 },
      ],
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
      exercise('Face Pull', { delt_rear: 1, mid_back: 0.5 }, { common: true, working_sets: 12 }),
      exercise('Bent Over Row', { delt_rear: 0.5, lats: 1 }, { working_sets: 20 }),
      exercise('Snatch', { delt_rear: 1 }, { weightlifting: 'snatch', working_sets: 10 }),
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
