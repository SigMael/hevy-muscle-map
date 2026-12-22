import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { DEFAULT_GOALS, Goals } from '../../core/goals';
import { I18n } from '../../core/i18n';
import { MuscleLine } from '../../core/models';
import { GoalsCard } from './goals-card';

function muscle(id: string, setsPerWeek: number): MuscleLine {
  return {
    id,
    name: id,
    name_fr: id,
    region: 'shoulders',
    hevy_group: 'shoulders',
    sets_per_week: setsPerWeek,
    estimated_share: 0,
  };
}

describe('GoalsCard', () => {
  async function render(muscles: MuscleLine[], goals: Goals) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.inject(I18n).lang.set('en');
    const fixture = TestBed.createComponent(GoalsCard);
    fixture.componentRef.setInput('muscles', muscles);
    fixture.componentRef.setInput('goals', goals);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    return (selector: string) =>
      [...element.querySelectorAll(selector)].map((e) =>
        e.textContent!.replace(/\s+/g, ' ').trim(),
      );
  }

  it('says how many muscles meet their goal, then which fall short', async () => {
    const text = await render(
      [muscle('a', 6.4), muscle('b', 12), muscle('c', 1), muscle('d', 1), muscle('e', 0)],
      { ...DEFAULT_GOALS, muscles: { a: 'priority', b: 'priority', d: 'low', e: 'ignore' } },
    );

    expect(text('h2')).toEqual(['1 muscle out of 4 meets your goals']);
    // The priorities first, then the furthest from its goal.
    expect(text('p')).toEqual(['Below their goal, in sets a week:']);
    expect(text('li')).toEqual(['a 6.4 / 10', 'c 1.0 / 4', 'd 1.0 / 2']);
    expect(text('.priority')).toEqual(['a 6.4 / 10']);
  });

  it('names the first ones only when many fall short', async () => {
    const text = await render(
      ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => muscle(id, 1)),
      DEFAULT_GOALS,
    );

    expect(text('li').length).toBe(7);
    expect(text('.others')).toEqual(['+2 others']);
  });

  it('asks for priorities when there are none', async () => {
    const text = await render([muscle('a', 5)], DEFAULT_GOALS);

    expect(text('p').length).toBe(1);
    expect(text('p')[0]).toContain('No priority yet');
  });
});
