import { CdkDropList } from '@angular/cdk/drag-drop';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { MuscleLine, Report } from '../../core/models';
import { Period } from '../../core/period';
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

const REPORT: Report = {
  weeks: 12,
  averaged_weeks: 12,
  empty_weeks: 0,
  workouts: 30,
  working_sets: 300,
  by_week: [],
  muscles: [muscle('lats', 9), muscle('rhomboids', 5), muscle('neck', 0)],
  not_attributed: [],
  estimated_exercises: [],
  hevy_groups: [],
  goals: { targets: { priority: 12, maintain: 6, low: 2 }, muscles: { lats: 'priority' } },
};

describe('GoalsPage', () => {
  async function render() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(I18n).lang.set('en');
    TestBed.inject(Period).weeks.set(12);
    const fixture = TestBed.createComponent(GoalsPage);
    TestBed.tick();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('api/report?weeks=12').flush(REPORT);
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

    expect(sections()).toEqual([['lats'], ['rhomboids'], [], ['neck']]);
    expect([...element.querySelectorAll('.stepper strong')].map((s) => s.textContent)).toEqual([
      '12',
      '6',
      '2',
    ]);
    expect(element.querySelector('.verdict')!.textContent).toContain('0 muscles out of 2');
  });

  it('moves a muscle dropped in another section, and saves', async () => {
    const { fixture, sections, saved } = await render();
    const [, , low] = fixture.debugElement.queryAll(By.directive(CdkDropList));

    low.triggerEventHandler('cdkDropListDropped', { item: { data: 'rhomboids' } });
    await fixture.whenStable();

    expect(sections()).toEqual([['lats'], [], ['rhomboids'], ['neck']]);
    expect((await saved()).muscles).toEqual({ lats: 'priority', rhomboids: 'low' });
  });

  it('moves a muscle without dragging: tap it, then its category', async () => {
    const { element, sections, press, saved } = await render();

    await press('[data-muscle="neck"]');
    expect(element.querySelector('.bar.open strong')!.textContent).toBe('neck');
    expect(element.querySelector('.bar [aria-pressed="true"]')!.textContent).toContain('Ignored');
    await press('.bar [data-category="priority"]');

    expect(sections()[0]).toEqual(['lats', 'neck']);
    expect(element.querySelector('.bar.open')).toBeNull();
    expect((await saved()).muscles['neck']).toBe('priority');
  });

  it('changes what a section asks for', async () => {
    const { element, press, saved } = await render();

    await press('.section:nth-child(2) .stepper button');

    expect((await saved()).targets).toEqual({ priority: 12, maintain: 5, low: 2 });
    expect(element.querySelector('.verdict')!.textContent).toContain('1 muscle out of 2');
    expect(element.querySelector('.saving')!.textContent).toContain('Saved with your account.');
  });
});
