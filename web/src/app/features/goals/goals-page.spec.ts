import { CdkDropList } from '@angular/cdk/drag-drop';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { MuscleLine, Routines } from '../../core/models';
import { GoalsPage } from './goals-page';

function muscle(id: string, setsPerWeek: number): MuscleLine {
  return {
    id,
    name: id,
    name_fr: id,
    region: 'back',
    hevy_group: id,
    sets_per_week: setsPerWeek,
    estimated_share: 0,
  };
}

/** One session a week, that brings the muscles these sets. */
const ROUTINES: Routines = {
  averaged_weeks: 12,
  workouts_per_week: 1,
  // What was really done: not what this page shows.
  muscles: [muscle('lats', 2), muscle('mid_traps', 1), muscle('neck', 3)],
  folders: [],
  routines: [
    {
      id: 'back',
      title: 'Back',
      folder_id: null,
      updated_at: null,
      exercises: [
        {
          template_id: 'row',
          title: 'Row',
          working_sets: 10,
          source: 'curated',
          muscles: { lats: 0.9, mid_traps: 0.5 },
        },
      ],
    },
  ],
  routines_allowed: true,
  recent: [],
  goals: { targets: { priority: 12, maintain: 6, low: 2 }, muscles: { lats: 'priority' } },
};

describe('GoalsPage', () => {
  async function render() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(I18n).lang.set('en');
    const fixture = TestBed.createComponent(GoalsPage);
    TestBed.tick();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('api/routines').flush(ROUTINES);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const sections = () =>
      [...element.querySelectorAll('.section')].map((section) =>
        [...section.querySelectorAll('.muscle')].map((m) => m.getAttribute('data-muscle')),
      );
    const press = async (selector: string) => {
      element.querySelector<HTMLElement>(selector)!.click();
      await fixture.whenStable();
    };
    const saved = async () => {
      const request = http.expectOne('api/goals');
      request.flush(null);
      await fixture.whenStable();
      return request.request.body;
    };
    return { fixture, element, sections, press, saved };
  }

  it('sorts the muscles as the user did, the others by default', async () => {
    const { element, sections } = await render();

    expect(sections()).toEqual([['lats'], ['mid_traps'], [], ['neck']]);
    expect([...element.querySelectorAll('.stepper strong')].map((s) => s.textContent)).toEqual([
      '12',
      '6',
      '2',
    ]);
    expect(element.querySelector('app-goals-score h2')!.textContent).toContain('0 of 2 muscles');
    expect(element.querySelector('[data-muscle="lats"] small')!.textContent).toMatch(/9\s+\/ 12/);
  });

  it('points out the muscles below their goal, the furthest first', async () => {
    const { element, press } = await render();
    const below = () =>
      [...element.querySelectorAll<HTMLElement>('.below-goal')].map((m) => [
        m.dataset['muscle'],
        Math.round(parseFloat(m.style.getPropertyValue('--share'))),
      ]);

    // The neck is ignored: 0 sets, and nothing to say.
    expect(below()).toEqual([
      ['lats', 75],
      ['mid_traps', 83],
    ]);
    expect(element.querySelector('.section .below')!.textContent).toContain('1 below the goal.');
    expect(element.querySelector('.summary .below')!.textContent).toContain('2 below, in orange.');

    await press('.section:nth-child(2) .stepper button');

    expect(below()).toEqual([['lats', 75]]);
    expect(element.querySelector('[data-muscle="mid_traps"]')!.textContent).toContain('✓');
  });

  it('moves a muscle dropped in another section, and saves', async () => {
    const { fixture, sections, saved } = await render();
    const [, , low] = fixture.debugElement.queryAll(By.directive(CdkDropList));

    low.triggerEventHandler('cdkDropListDropped', { item: { data: 'mid_traps' } });
    await fixture.whenStable();

    expect(sections()).toEqual([['lats'], [], ['mid_traps'], ['neck']]);
    expect((await saved()).muscles).toEqual({ lats: 'priority', mid_traps: 'low' });
  });

  it('moves a muscle without dragging: tap it, then its category', async () => {
    const { element, sections, press, saved } = await render();

    await press('[data-muscle="neck"]');
    expect(element.querySelector('.bar.open strong')!.textContent).toBe('neck');
    expect(element.querySelector('.bar [aria-pressed="true"]')!.textContent).toContain('Ignored');
    await press('.bar [data-category="priority"]');

    // 3 sets out of 12: further from the goal than the lats.
    expect(sections()[0]).toEqual(['neck', 'lats']);
    expect(element.querySelector('.bar.open')).toBeNull();
    expect((await saved()).muscles['neck']).toBe('priority');
  });

  it('changes what a section asks for', async () => {
    const { element, press, saved } = await render();

    await press('.section:nth-child(2) .stepper button');

    expect((await saved()).targets).toEqual({ priority: 12, maintain: 5, low: 2 });
    expect(element.querySelector('app-goals-score h2')!.textContent).toContain('1 of 2 muscles');
    expect(element.querySelector('.saving')!.textContent).toContain('Saved with your account.');
  });
});
