import { layoutOf } from './figure-layout';
import { EMPTY_SETUP, MuscleInfo, MuscleSetup } from './models';
import { listMuscles, newMuscleId } from './my-muscles';

function base(id: string, region: MuscleInfo['region']): MuscleInfo {
  return {
    id,
    name: id,
    name_fr: id,
    region,
    hevy_group: 'other',
    origin: 'referential',
  };
}

const BASE: MuscleInfo[] = [
  base('biceps_brachii', 'arms'),
  base('brachialis', 'arms'),
  base('brachioradialis', 'arms'),
  base('lats', 'back'),
  base('mid_back', 'back'),
  base('neck', 'neck'),
];

const SETUP: MuscleSetup = {
  added: [
    {
      id: 'teres',
      name: 'Teres major',
      region: 'back',
      hevy_group: 'lats',
      place: { at: [-0.1, 1.2, -0.06], radius: 0.04, both_sides: true },
      exercises: {},
    },
  ],
  splits: [
    {
      muscle: 'lats',
      parts: [
        { id: 'lats-upper', name: 'Upper lats', seed: [-0.1, 1.25, -0.08], exercises: {} },
        { id: 'lats-lower', name: 'Lower lats', seed: [-0.1, 1.05, -0.08], exercises: {} },
      ],
    },
  ],
  merges: [{ id: 'front-arm', name: 'Front arm', muscles: ['biceps_brachii', 'brachialis'] }],
  hidden: ['neck', 'lats-lower'],
  names: { brachioradialis: 'Forearm' },
};

describe('listMuscles', () => {
  it('is the referential when nothing is changed', () => {
    expect(listMuscles(BASE, EMPTY_SETUP).map((m) => m.id)).toEqual(BASE.map((m) => m.id));
  });

  it('puts parts, merges and added muscles where the engine does, hidden ones left out', () => {
    const list = listMuscles(BASE, SETUP);

    expect(list.map((m) => [m.id, m.origin, m.renamed ?? false])).toEqual([
      ['front-arm', 'merged', false],
      ['brachioradialis', 'referential', true],
      ['lats-upper', 'part', false],
      ['mid_back', 'referential', false],
      ['teres', 'added', false],
    ]);
    expect(list.map((m) => m.name)).toEqual([
      'Front arm',
      'Forearm',
      'Upper lats',
      'mid_back',
      'Teres major',
    ]);
    // A part and a merge sit in their muscle's region.
    expect(list[0].region).toBe('arms');
    expect(list[2].region).toBe('back');
  });

  it('adds a muscle at the end when no muscle of its region is listed', () => {
    const setup = { ...SETUP, added: [{ ...SETUP.added[0], region: 'core' as const }] };
    expect(listMuscles(BASE, setup).at(-1)!.id).toBe('teres');
  });
});

describe('layoutOf', () => {
  it('draws merges over their muscles, nothing for hidden ones, and the visible patches', () => {
    const layout = layoutOf(SETUP);

    expect(layout.areas).toMatchObject({
      neck: null,
      biceps_brachii: 'front-arm',
      brachialis: 'front-arm',
    });
    expect(layout.areas['lats']).toBeUndefined();
    expect(layout.splits[0].parts.map((p) => [p.id, p.hidden])).toEqual([
      ['lats-upper', false],
      ['lats-lower', true],
    ]);
    expect(layout.patches).toEqual([
      { id: 'teres', at: [-0.1, 1.2, -0.06], radius: 0.04, bothSides: true },
    ]);
  });

  it('hides a merge’s whole area when the merge is hidden', () => {
    const layout = layoutOf({ ...SETUP, hidden: ['front-arm', 'teres'] });

    expect(layout.areas['biceps_brachii']).toBeNull();
    expect(layout.areas['brachialis']).toBeNull();
    expect(layout.patches).toEqual([]);
  });
});

describe('newMuscleId', () => {
  it('is readable and fits the API’s id rules', () => {
    expect(newMuscleId('Grand rond (Teres major)')).toMatch(
      /^my-grand-rond-teres-major-[a-z0-9]{1,4}$/,
    );
    expect(newMuscleId('Dentelé')).toMatch(/^my-dentele-[a-z0-9]{1,4}$/);
    expect(newMuscleId('!!!')).toMatch(/^my-muscle-[a-z0-9]{1,4}$/);
  });
});
