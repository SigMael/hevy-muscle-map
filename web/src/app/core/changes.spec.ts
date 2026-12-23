import { applyChanges, editsOf, proposeChanges } from './changes';
import { DEFAULT_GOALS, Goals } from './goals';
import { LibraryExercise, MuscleLine, MuscleWeights, Routine } from './models';
import { setsOf } from './program';

const muscle = (id: string): MuscleLine => ({
  id,
  name: id,
  name_fr: id,
  region: 'legs',
  hevy_group: id,
  sets_per_week: 0,
  estimated_share: 0,
});
const MUSCLES = [
  'quadriceps',
  'hamstrings',
  'glute_med',
  'lats',
  'biceps_brachii',
  'delt_front',
  'delt_rear',
].map(muscle);

/** A session, as `[exercise, sets, weights]`. */
const session = (id: string, ...exercises: [string, number, MuscleWeights][]): Routine => ({
  id,
  title: id,
  folder_id: null,
  updated_at: null,
  exercises: exercises.map(([title, working_sets, muscles]) => ({
    template_id: title,
    title,
    working_sets,
    source: 'curated',
    muscles,
  })),
});
const goals = (muscles: Goals['muscles']): Goals => ({
  ...DEFAULT_GOALS,
  // Only what a test speaks of counts.
  muscles: { ...Object.fromEntries(MUSCLES.map((m) => [m.id, 'ignore'])), ...muscles },
});
const propose = (routines: Routine[], wanted: Goals, library: LibraryExercise[] = [], days = 7) =>
  proposeChanges(routines, MUSCLES, wanted, days, library).map((change) => ({
    muscle: change.muscle,
    cost: change.cost,
    isNew: change.isNew,
    moves: change.moves.map((m) => `${m.routineId}: ${m.sets} ${m.exercise.title}`),
  }));

describe('proposeChanges', () => {
  it('moves sets inside a session from a muscle with plenty', () => {
    const legs = session(
      'Legs',
      ['Squat', 5, { quadriceps: 1 }],
      ['Leg Extension', 4, { quadriceps: 1 }],
      ['Leg Curl', 2, { hamstrings: 1 }],
    );

    expect(propose([legs], goals({ quadriceps: 'maintain', hamstrings: 'maintain' }))).toEqual([
      {
        muscle: 'hamstrings',
        cost: 0,
        isNew: false,
        moves: ['Legs: 2 Leg Curl', 'Legs: -1 Squat', 'Legs: -1 Leg Extension'],
      },
    ]);
  });

  it('adds sets when no muscle has any to spare', () => {
    // 5 sets for a goal of 4: above it, but not by much.
    const legs = session(
      'Legs',
      ['Squat', 5, { quadriceps: 1 }],
      ['Leg Curl', 2, { hamstrings: 1 }],
    );

    const [change] = propose([legs], goals({ quadriceps: 'maintain', hamstrings: 'maintain' }));

    expect(change).toMatchObject({ cost: 2, moves: ['Legs: 2 Leg Curl'] });
  });

  it('never takes from an exercise whose muscles are guessed', () => {
    const legs = session(
      'Legs',
      ['My squat', 9, { quadriceps: 1 }],
      ['Leg Curl', 3, { hamstrings: 1 }],
    );
    legs.exercises[0].source = 'guess';

    const [change] = propose([legs], goals({ quadriceps: 'maintain', hamstrings: 'maintain' }));

    expect(change.moves).toEqual(['Legs: 1 Leg Curl']);
  });

  it('spreads the sets over the sessions, and stops at a reasonable number', () => {
    const pull = (id: string) => session(id, ['Row', 1, { lats: 1 }]);

    const [change] = propose([pull('A'), pull('B')], goals({ lats: 'priority' }));

    // 8 are missing: no more than 3 for one exercise.
    expect(change).toMatchObject({ cost: 6, moves: ['A: 3 Row', 'B: 3 Row'] });
  });

  it('counts what is missing over the whole cycle', () => {
    const pull = session('Pull', ['Row', 4, { lats: 1 }]);

    // 4 sets in 14 days are 2 a week.
    const [change] = propose([pull], goals({ lats: 'low' }), [], 28);

    expect(change.moves).toEqual(['Pull: 2 Row']);
  });

  it('brings a new exercise only when none of the program does the job, where it fits', () => {
    const exercise = (title: string, muscles: MuscleWeights): LibraryExercise => ({
      template_id: title,
      title,
      custom: false,
      source: 'curated',
      muscles,
      working_sets: 0,
      common: true,
    });
    const program = [
      session('Pull', ['Row', 6, { lats: 1 }]),
      session('Legs', ['Split Squat', 6, { quadriceps: 1, glute_med: 0.25 }]),
    ];

    expect(
      propose(program, goals({ glute_med: 'maintain' }), [
        exercise('Split Squat', { glute_med: 1 }),
        exercise('Hip Abduction', { glute_med: 1 }),
      ]),
    ).toEqual([{ muscle: 'glute_med', cost: 3, isNew: true, moves: ['Legs: 3 Hip Abduction'] }]);
  });

  it('evens out two antagonist muscles once the goals are met', () => {
    const push = session(
      'Push',
      ['Row', 6, { lats: 1 }],
      ['Shoulder Press', 5, { delt_front: 1 }],
      ['Incline Press', 5, { delt_front: 1 }],
      ['Reverse Fly', 4, { delt_rear: 1 }],
    );

    // The rear has its 4 sets, but the front has 10: the sets come from it.
    expect(
      propose([push], goals({ lats: 'low', delt_front: 'maintain', delt_rear: 'maintain' })),
    ).toEqual([
      {
        muscle: 'delt_rear',
        cost: 0,
        isNew: false,
        moves: ['Push: 2 Reverse Fly', 'Push: -1 Incline Press', 'Push: -1 Shoulder Press'],
      },
    ]);
  });

  it('starts with the priorities, and leaves alone a program that meets the goals', () => {
    const day = session(
      'Day',
      ['Curl', 1, { biceps_brachii: 1 }],
      ['Row', 9, { lats: 1 }],
      ['Pulldown', 0, { lats: 1 }],
    );

    expect(
      propose([day], goals({ biceps_brachii: 'maintain', lats: 'priority' })).map((c) => c.muscle),
    ).toEqual(['lats', 'biceps_brachii']);
    expect(propose([day], goals({ lats: 'maintain' }))).toEqual([]);
  });
});

describe('editsOf', () => {
  it('says what to edit in each session, and changes nothing by itself', () => {
    const legs = session(
      'Legs',
      ['Squat', 5, { quadriceps: 1 }],
      ['Leg Extension', 4, { quadriceps: 1 }],
      ['Leg Curl', 2, { hamstrings: 1 }],
    );
    const pull = session('Pull', ['Row', 6, { lats: 1 }]);
    const changes = proposeChanges(
      [legs, pull],
      MUSCLES,
      goals({ quadriceps: 'maintain', hamstrings: 'maintain' }),
      7,
      [],
    );

    expect(editsOf([legs, pull], changes)).toEqual([
      {
        routine: legs,
        before: 11,
        after: 11,
        edits: [
          { title: 'Squat', before: 5, after: 4 },
          { title: 'Leg Extension', before: 4, after: 3 },
          { title: 'Leg Curl', before: 2, after: 4 },
        ],
      },
    ]);
    expect(setsOf(legs)).toBe(11);
    expect(applyChanges([legs, pull], [])).toEqual([legs, pull]);
  });
});
