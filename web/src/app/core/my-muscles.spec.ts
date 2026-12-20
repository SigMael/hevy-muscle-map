import { layoutOf } from './figure-layout';
import { EMPTY_SETUP, MuscleInfo, MuscleSetup } from './models';
import { listMuscles, newMuscleId, optionalMuscles, partsOf } from './my-muscles';

function muscle(
  id: string,
  region: MuscleInfo['region'],
  extra: Partial<MuscleInfo> = {},
): MuscleInfo {
  return { id, name: id, name_fr: id, region, hevy_group: 'other', ...extra };
}

const BASE: MuscleInfo[] = [
  muscle('biceps_brachii', 'arms'),
  muscle('brachialis', 'arms'),
  muscle('brachioradialis', 'arms'),
  muscle('lats', 'back'),
  muscle('mid_back', 'back'),
  muscle('neck', 'neck'),
];

const CATALOG: MuscleInfo[] = [
  muscle('teres_major', 'back', { origin: 'added', why: 'Width' }),
  muscle('serratus_anterior', 'chest', { origin: 'added' }),
  muscle('mid_traps_rhomboids', 'back', { origin: 'part', part_of: 'mid_back' }),
  muscle('lower_traps', 'back', { origin: 'part', part_of: 'mid_back' }),
];

const SETUP: MuscleSetup = {
  ...EMPTY_SETUP,
  added: ['teres_major'],
  splits: ['mid_back'],
  merges: [{ id: 'front-arm', name: 'Front arm', muscles: ['biceps_brachii', 'brachialis'] }],
  hidden: ['neck', 'lower_traps'],
  names: { brachioradialis: 'Forearm' },
};

describe('the catalog', () => {
  it('tells optional muscles from the parts of a muscle', () => {
    expect(optionalMuscles(CATALOG).map((m) => m.id)).toEqual(['teres_major', 'serratus_anterior']);
    expect(partsOf(CATALOG, 'mid_back').map((m) => m.id)).toEqual([
      'mid_traps_rhomboids',
      'lower_traps',
    ]);
    expect(partsOf(CATALOG, 'lats')).toEqual([]);
  });
});

describe('listMuscles', () => {
  it('is the standard list when nothing is changed', () => {
    expect(listMuscles(BASE, CATALOG, EMPTY_SETUP).map((m) => m.id)).toEqual(BASE.map((m) => m.id));
  });

  it('puts parts, merges and added muscles where the engine does, hidden ones left out', () => {
    const list = listMuscles(BASE, CATALOG, SETUP);

    expect(list.map((m) => [m.id, m.origin, m.renamed ?? false])).toEqual([
      ['front-arm', 'merged', false],
      ['brachioradialis', 'referential', true],
      ['lats', 'referential', false],
      ['mid_traps_rhomboids', 'part', false],
      ['teres_major', 'added', false],
    ]);
    expect(list.map((m) => m.name)).toEqual([
      'Front arm',
      'Forearm',
      'lats',
      'mid_traps_rhomboids',
      'teres_major',
    ]);
    // An added muscle keeps why it is worth following.
    expect(list.at(-1)!.why).toBe('Width');
    expect(list[0].region).toBe('arms');
  });

  it('adds a muscle at the end when no muscle of its region is listed', () => {
    const setup = { ...EMPTY_SETUP, added: ['serratus_anterior'] };
    expect(listMuscles(BASE, CATALOG, setup).at(-1)!.id).toBe('serratus_anterior');
  });

  it('renames parts and added muscles too', () => {
    const setup = { ...SETUP, names: { teres_major: 'Teres', lower_traps: 'Low traps' } };
    const list = listMuscles(BASE, CATALOG, { ...setup, hidden: [] });

    expect(list.find((m) => m.id === 'teres_major')!.name).toBe('Teres');
    expect(list.find((m) => m.id === 'lower_traps')!.renamed).toBe(true);
  });
});

describe('layoutOf', () => {
  it('draws merges over their muscles, the added muscles, and the parts of split ones', () => {
    const layout = layoutOf(SETUP, CATALOG);

    expect(layout.areas).toMatchObject({
      neck: null,
      biceps_brachii: 'front-arm',
      brachialis: 'front-arm',
    });
    expect(layout.areas['lats']).toBeUndefined();
    expect(layout.added).toEqual(['teres_major']);
    expect(layout.splits).toEqual([
      {
        muscle: 'mid_back',
        parts: [
          { id: 'mid_traps_rhomboids', hidden: false },
          { id: 'lower_traps', hidden: true },
        ],
      },
    ]);
  });

  it('hides a merge’s whole area when the merge is hidden', () => {
    const layout = layoutOf({ ...SETUP, hidden: ['front-arm'] }, CATALOG);

    expect(layout.areas['biceps_brachii']).toBeNull();
    expect(layout.areas['brachialis']).toBeNull();
  });
});

describe('newMuscleId', () => {
  it('is readable and fits the API’s id rules', () => {
    expect(newMuscleId('Fléchisseurs du coude')).toMatch(
      /^my-flechisseurs-du-coude-[a-z0-9]{1,4}$/,
    );
    expect(newMuscleId('!!!')).toMatch(/^my-muscle-[a-z0-9]{1,4}$/);
  });
});
