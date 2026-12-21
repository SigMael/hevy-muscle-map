import { imbalances, mostHiddenSplit, priorities, recommendations } from './insights';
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
      'maintenance',
      'maintenance',
      'growth',
      'growth',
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

describe('priorities', () => {
  it('names the muscles furthest under the growth zone, small accessory muscles aside', () => {
    const result = priorities([
      muscle('delt_front', 12),
      muscle('delt_rear', 2),
      muscle('neck', 0),
      muscle('hamstrings', 6),
      muscle('lats', 11),
    ]);

    expect(result.map((p) => [p.muscle.id, p.missing])).toEqual([
      ['delt_rear', 8],
      ['hamstrings', 4],
    ]);
  });
});

describe('imbalances', () => {
  it('compares the busiest muscle of each side and keeps ratios of two or more', () => {
    const result = imbalances([
      muscle('delt_front', 8),
      muscle('delt_rear', 2),
      muscle('quads_vasti', 10),
      muscle('quads_rectus_femoris', 3),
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
      { ...muscle('vastus_lateralis', 6), part_of: 'quads_vasti' },
      { ...muscle('vastus_medialis', 6), part_of: 'quads_vasti' },
      muscle('quads_rectus_femoris', 1),
      muscle('hamstrings', 11),
    ]);

    expect(result.map((i) => i.pair)).not.toContain('thighs');
  });
});

describe('mostHiddenSplit', () => {
  it('picks the Hevy group whose muscles differ the most', () => {
    const split = mostHiddenSplit(
      [
        muscle('delt_front', 8),
        muscle('delt_side', 5),
        muscle('delt_rear', 2),
        muscle('biceps_brachii', 6, 'biceps'),
        muscle('brachialis', 5, 'biceps'),
      ],
      [
        { group: 'shoulders', sets_per_week: 10 },
        { group: 'biceps', sets_per_week: 6 },
      ],
    );

    expect(split?.group).toBe('shoulders');
    expect(split?.hevySetsPerWeek).toBe(10);
    expect(split?.muscles.map((m) => m.id)).toEqual(['delt_front', 'delt_side', 'delt_rear']);
  });
});

describe('recommendations', () => {
  const library: Library = {
    weeks: 4,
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
    const result = recommendations(library, 'delt_rear');

    expect(result.map((r) => [r.exercise.title, r.sets, r.known])).toEqual([
      ['Face Pull', 6, true],
      ['Rear Delt Reverse Fly (Cable)', 6, false],
      ['Gorilla Row', 8, false],
    ]);
  });

  it('among exercises you already do, puts the most targeted first', () => {
    const arms: Library = {
      weeks: 4,
      muscles: [muscle('brachialis', 6)],
      exercises: [
        exercise('Bicep Curl (Dumbbell)', { brachialis: 0.75 }, { common: true, working_sets: 20 }),
        exercise('Hammer Curl (Cable)', { brachialis: 1 }, { working_sets: 10 }),
      ],
    };

    expect(recommendations(arms, 'brachialis').map((r) => r.exercise.title)).toEqual([
      'Hammer Curl (Cable)',
      'Bicep Curl (Dumbbell)',
    ]);
  });

  it('has nothing to add once the muscle is in the growth zone', () => {
    expect(
      recommendations({ ...library, muscles: [muscle('delt_rear', 12)] }, 'delt_rear'),
    ).toEqual([]);
  });
});
