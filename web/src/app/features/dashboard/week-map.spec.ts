import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { DEFAULT_GOALS } from '../../core/goals';
import { I18n } from '../../core/i18n';
import { MuscleLine, Report } from '../../core/models';
import { WeekMap } from './week-map';

function muscle(id: string, byWeek: number[]): MuscleLine {
  return {
    id,
    name: id,
    name_fr: id,
    region: 'shoulders',
    hevy_group: 'shoulders',
    sets_per_week: byWeek.reduce((sum, sets) => sum + sets, 0) / byWeek.length,
    estimated_share: 0,
    by_week: byWeek,
  };
}

const REPORT: Report = {
  weeks: 4,
  averaged_weeks: 4,
  empty_weeks: 0,
  workouts: 8,
  working_sets: 100,
  by_week: [
    { start: '2026-11-23', workouts: 2, working_sets: 20 },
    { start: '2026-11-30', workouts: 2, working_sets: 20 },
    { start: '2026-12-07', workouts: 1, working_sets: 20 },
    { start: '2026-12-14', workouts: 3, working_sets: 40 },
  ],
  muscles: [muscle('steady', [5, 5, 5, 5]), muscle('rising', [2, 2, 4, 6.5])],
  not_attributed: [],
  estimated_exercises: [],
  hevy_groups: [],
};

describe('WeekMap', () => {
  async function render() {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.inject(I18n).lang.set('en');
    const fixture = TestBed.createComponent(WeekMap);
    fixture.componentRef.setInput('report', REPORT);
    fixture.componentRef.setInput('goals', DEFAULT_GOALS);
    await fixture.whenStable();
    return fixture;
  }

  it('shows what moved the most first, and which way', async () => {
    const element: HTMLElement = (await render()).nativeElement;

    expect([...element.querySelectorAll('a.name')].map((name) => name.textContent!.trim())).toEqual(
      ['rising', 'steady'],
    );
    expect(
      [...element.querySelectorAll('.trend')].map((trend) =>
        trend.textContent!.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual(['▲up 3.3', 'steady']);
  });

  it('reads out a week under the finger or with the arrow keys', async () => {
    const fixture = await render();
    const element: HTMLElement = fixture.nativeElement;
    const readout = () => element.querySelector('.readout')!.textContent!.trim();
    const map = element.querySelector('.map')!;

    element
      .querySelector('[data-week="3"][data-muscle="rising"]')!
      .dispatchEvent(new Event('click', { bubbles: true }));
    await fixture.whenStable();
    expect(readout()).toMatch(/^rising: 6\.5 sets\. Dec 14\s–\s20: 40 sets in all, 3 workouts\.$/);

    for (const key of ['ArrowLeft', 'ArrowDown']) {
      map.dispatchEvent(new KeyboardEvent('keydown', { key }));
    }
    await fixture.whenStable();
    expect(readout()).toMatch(/^steady: 5\.0 sets\. Dec 7\s–\s13: 20 sets in all, 1 workout\.$/);
  });
});
