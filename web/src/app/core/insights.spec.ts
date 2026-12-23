import { DEFAULT_GOALS, Goals } from './goals';
import {
  balances,
  comparisons,
  hidesADifference,
  imbalances,
  plannedAndDone,
  recommendations,
  verdictOf,
} from './insights';
import { LibraryExercise, MuscleLine } from './models';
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
    expect([0, 3.4, 3.6, 9.4, 10, 20.4, 20.5].map(zoneOf)).toEqual([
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

describe('plannedAndDone', () => {
  it('keeps the gaps worth a look, the widest first, without the muscles ignored', () => {
    const program = [
      muscle('lats', 10),
      muscle('delt_rear', 9),
      muscle('quadriceps', 20),
      muscle('soleus', 4),
      muscle('hamstrings', 5),
      muscle('neck', 6),
    ];
    const done = [
      muscle('lats', 7),
      muscle('delt_rear', 4),
      muscle('quadriceps', 17),
      muscle('soleus', 5),
      muscle('hamstrings', 11),
    ];

    const { less, more, same } = plannedAndDone(program, done, DEFAULT_GOALS);
    const read = (lines: typeof less) => lines.map((l) => [l.muscle.id, l.planned, l.done]);

    expect(read(less)).toEqual([
      ['delt_rear', 9, 4],
      ['lats', 10, 7],
    ]);
    expect(read(more)).toEqual([['hamstrings', 5, 11]]);
    // Three sets of twenty, or one of four, are no gap.
    expect(read(same)).toEqual([
      ['quadriceps', 20, 17],
      ['soleus', 4, 5],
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

describe('balances', () => {
  const state = (front: number, rear: number, muscles: Goals['muscles'] = {}) =>
    balances([muscle('delt_front', front), muscle('delt_rear', rear)], goals(muscles)).map(
      (b) => b.state,
    );

  it('says of each pair whether it is even, leans or is uneven', () => {
    expect(state(8, 6)).toEqual(['even']);
    expect(state(6, 10)).toEqual(['leans']);
    expect(state(16, 8)).toEqual(['uneven']);
    expect(state(8, 0)).toEqual(['uneven']);
    expect(state(3, 0)).toEqual(['light']);
    expect(state(0, 0)).toEqual(['light']);
  });

  it('follows the goals', () => {
    expect(state(16, 8, { delt_front: 'priority' })).toEqual(['wanted']);
    expect(state(24, 8, { delt_front: 'priority' })).toEqual(['uneven']);
    expect(state(16, 8, { delt_rear: 'ignore' })).toEqual([]);
  });
});

describe('recommendations', () => {
  const exercises = [
    exercise('Gorilla Row', { delt_rear: 0.75, lats: 1 }),
    exercise('Rear Delt Reverse Fly (Dumbbell)', { delt_rear: 1 }, { common: true }),
    exercise('Rear Delt Reverse Fly (Cable)', { delt_rear: 1 }, { common: true }),
    exercise('Face Pull', { delt_rear: 1, mid_traps: 0.5 }, { common: true, working_sets: 12 }),
    exercise('Bent Over Row', { delt_rear: 0.5, lats: 1 }, { working_sets: 20 }),
    exercise('Snatch', {}, { working_sets: 10 }),
  ];

  it('suggests more of what is planned, then of what was done, then staples', () => {
    const recommended = recommendations(exercises, new Set(['Gorilla Row']), 'delt_rear');

    expect(recommended.map((r) => [r.exercise.title, r.planned])).toEqual([
      ['Gorilla Row', true],
      ['Face Pull', false],
      ['Rear Delt Reverse Fly (Cable)', false],
    ]);
  });
});
