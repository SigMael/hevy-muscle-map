import {
  DEFAULT_GOALS,
  Goals,
  categoryOf,
  coverageOf,
  missingSets,
  standingOf,
  targetOf,
  withCategory,
  withTarget,
} from './goals';
import { MuscleLine } from './models';

function muscle(id: string, setsPerWeek: number): MuscleLine {
  return {
    id,
    name: id,
    name_fr: id,
    region: 'legs',
    hevy_group: id,
    sets_per_week: setsPerWeek,
    estimated_share: 0,
  };
}

describe('goals', () => {
  it('maintain a muscle by default, and ignore the small ones few people train on purpose', () => {
    expect(categoryOf(DEFAULT_GOALS, 'lats')).toBe('maintain');
    expect(categoryOf(DEFAULT_GOALS, 'neck')).toBe('ignore');
    expect(categoryOf(withCategory(DEFAULT_GOALS, 'neck', 'low'), 'neck')).toBe('low');
  });

  it('ask of a muscle the sets of its category, as the user set them', () => {
    let goals = withCategory(DEFAULT_GOALS, 'lats', 'priority');
    goals = withTarget(goals, 'priority', 14);

    expect(['lats', 'quadriceps', 'neck'].map((id) => targetOf(goals, id))).toEqual([14, 4, 0]);
    expect(missingSets(goals, muscle('lats', 9.4))).toBe(5);
    // Half a set is no gap: it reads 4.
    expect(missingSets(goals, muscle('quadriceps', 3.5))).toBe(0);
    expect(missingSets(goals, muscle('neck', 0))).toBe(0);
  });

  it('say where a muscle stands', () => {
    const lines = [
      muscle('lats', 0),
      muscle('soleus', 3),
      muscle('quadriceps', 4),
      muscle('neck', 0),
    ];

    expect(lines.map((m) => standingOf(DEFAULT_GOALS, m))).toEqual([
      'none',
      'below',
      'reached',
      'ignored',
    ]);
  });

  it('never ask less of what matters more', () => {
    const targets = (goals: Goals) => Object.values(goals.targets);

    expect(targets(withTarget(DEFAULT_GOALS, 'maintain', 12))).toEqual([10, 10, 2]);
    expect(targets(withTarget(DEFAULT_GOALS, 'priority', 3))).toEqual([4, 4, 2]);
    expect(targets(withTarget(DEFAULT_GOALS, 'low', 0))).toEqual([10, 4, 1]);
    expect(targets(withTarget(DEFAULT_GOALS, 'priority', 90))).toEqual([40, 4, 2]);
  });

  it('are met or not muscle by muscle, what matters the most first', () => {
    const goals: Goals = {
      ...DEFAULT_GOALS,
      muscles: { hamstrings: 'priority', soleus: 'low', adductors: 'ignore' },
    };
    const lines = [
      muscle('soleus', 0),
      muscle('gastrocnemius', 0),
      muscle('quadriceps', 22),
      muscle('hamstrings', 9),
      muscle('adductors', 0),
    ];

    const coverage = coverageOf(lines, goals);

    expect(coverage.short.map((m) => m.id)).toEqual(['hamstrings', 'gastrocnemius', 'soleus']);
    expect([coverage.covered, coverage.total]).toEqual([1, 4]);
  });
});
