import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { EMPTY_SETUP } from '../../core/models';
import { MuscleLine, Report } from '../../core/models';
import { DashboardPage } from './dashboard';

describe('DashboardPage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(I18n).lang.set('en');
  });

  it('offers to connect Hevy when the API says no account is connected', async () => {
    const fixture = TestBed.createComponent(DashboardPage);
    // Starts the report request; waiting for stability would wait for its response.
    TestBed.tick();

    TestBed.inject(HttpTestingController)
      .expectOne('api/report?weeks=12')
      .flush({ error: 'not_connected' }, { status: 401, statusText: 'Unauthorized' });
    myMuscles();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('app-connect a.primary').getAttribute('href')).toBe(
      'auth/login',
    );
  });

  it('leads with working sets per week once the report arrives', async () => {
    const report: Report = {
      weeks: 4,
      averaged_weeks: 4,
      empty_weeks: 0,
      workouts: 10,
      working_sets: 120,
      by_week: [],
      muscles: [],
      weightlifting: [],
      not_attributed: [],
      estimated_exercises: [],
      hevy_groups: [],
    };
    const fixture = TestBed.createComponent(DashboardPage);
    // Starts the report request; waiting for stability would wait for its response.
    TestBed.tick();

    TestBed.inject(HttpTestingController).expectOne('api/report?weeks=12').flush(report);
    myMuscles();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.hero-value').textContent.trim()).toBe('30');
  });

  it('averages a recent account since its first workout, and says so', async () => {
    const report: Report = {
      weeks: 12,
      averaged_weeks: 3,
      empty_weeks: 1,
      workouts: 6,
      working_sets: 120,
      by_week: [],
      muscles: [],
      weightlifting: [],
      not_attributed: [],
      estimated_exercises: [],
      hevy_groups: [],
    };
    const fixture = TestBed.createComponent(DashboardPage);
    TestBed.tick();
    TestBed.inject(HttpTestingController).expectOne('api/report?weeks=12').flush(report);
    myMuscles();
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.hero-value')!.textContent!.trim()).toBe('40');
    expect([...element.querySelectorAll('.average')].map((p) => p.textContent!.trim())).toEqual([
      'Averages start at your first workout: 3 weeks, not the whole period.',
      '1 week without a workout counts in the averages.',
    ]);
  });

  it('sets Hevy’s number against its muscles, then points out the imbalance', async () => {
    const line = (id: string, sets: number, hevyGroup: string): MuscleLine => ({
      id,
      name: id,
      name_fr: id,
      region: 'shoulders',
      hevy_group: hevyGroup,
      sets_per_week: sets,
      estimated_share: 0,
    });
    const report: Report = {
      weeks: 4,
      averaged_weeks: 4,
      empty_weeks: 0,
      workouts: 10,
      working_sets: 120,
      by_week: [],
      muscles: [
        line('delt_front', 12, 'shoulders'),
        line('delt_side', 9, 'shoulders'),
        line('delt_rear', 2, 'shoulders'),
        line('lats', 14, 'lats'),
      ],
      weightlifting: [],
      not_attributed: [],
      estimated_exercises: [],
      hevy_groups: [{ group: 'shoulders', sets_per_week: 15 }],
    };
    const fixture = TestBed.createComponent(DashboardPage);
    TestBed.tick();
    TestBed.inject(HttpTestingController).expectOne('api/report?weeks=12').flush(report);
    myMuscles();
    await fixture.whenStable();

    const cards = [...fixture.nativeElement.querySelectorAll('app-insight-cards .card')].map(
      (card: Element) => ({
        title: card.querySelector('h2')!.textContent!.trim(),
        muscles: [...card.querySelectorAll('.name')].map((n) => n.textContent!.trim()),
      }),
    );
    expect(cards).toEqual([
      { title: 'Your priorities', muscles: [] },
      { title: 'Front and rear delts', muscles: ['delt_front', 'delt_rear'] },
    ]);
    const versus = fixture.nativeElement.querySelector('app-hevy-comparison') as HTMLElement;
    expect(versus.querySelector('h2')!.textContent).toContain('a 6.0× gap');
    expect(
      [...versus.querySelectorAll('.numbers')].map((n) =>
        n.textContent!.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual(['Hevy 15.0 · you 2.0 to 12.0']);
    // The most telling group starts open on its muscles.
    expect([...versus.querySelectorAll('.name')].map((n) => n.textContent!.trim())).toEqual([
      'delt_front',
      'delt_side',
      'delt_rear',
    ]);
  });

  describe('on the figure', () => {
    const line = (id: string, sets: number, hevyGroup: string): MuscleLine => ({
      id,
      name: id,
      name_fr: id,
      region: 'shoulders',
      hevy_group: hevyGroup,
      sets_per_week: sets,
      estimated_share: 0,
    });
    const report: Report = {
      weeks: 4,
      averaged_weeks: 4,
      empty_weeks: 0,
      workouts: 10,
      working_sets: 120,
      by_week: [],
      muscles: [line('delt_front', 12, 'shoulders'), line('delt_rear', 2, 'shoulders')],
      weightlifting: [],
      not_attributed: [],
      estimated_exercises: [],
      hevy_groups: [{ group: 'shoulders', sets_per_week: 6 }],
    };

    async function render() {
      const fixture = TestBed.createComponent(DashboardPage);
      TestBed.tick();
      TestBed.inject(HttpTestingController).expectOne('api/report?weeks=12').flush(report);
      myMuscles();
      await fixture.whenStable();
      // No WebGL here: the flat map stands in for the 3D figure.
      await fixture.whenStable();
      return fixture;
    }

    const counts = (element: HTMLElement) =>
      [...element.querySelectorAll('.zones button')].map((b) => [
        b.querySelector('strong')!.textContent!.trim(),
        b.querySelector('.count')!.textContent!.trim(),
      ]);

    it('opens a muscle picked on the map in place of the summary', async () => {
      const fixture = await render();
      const element: HTMLElement = fixture.nativeElement;

      element
        .querySelector('app-body-map polygon[aria-label^="delt_rear"]')!
        .dispatchEvent(new Event('click'));
      await fixture.whenStable();

      expect(element.querySelector('.panel .muscle-name')!.textContent!.trim()).toBe('delt_rear');
      expect(element.querySelector('.panel .verdict')!.textContent).toContain('About 2 more sets');
      expect(element.querySelector('.panel a.action')!.getAttribute('href')).toBe(
        '/muscles/delt_rear',
      );
      element.querySelector<HTMLButtonElement>('.panel .close')!.click();
      await fixture.whenStable();
      expect(element.querySelector('.panel')).toBeNull();
    });

    it('filters by zone, and colours by Hevy group on demand', async () => {
      const fixture = await render();
      const element: HTMLElement = fixture.nativeElement;
      expect(counts(element)).toEqual([
        ['High volume', '0'],
        ['Solid volume', '1'],
        ['Growth zone', '0'],
        ['Light', '1'],
        ['Not trained', '0'],
      ]);

      const light = [...element.querySelectorAll<HTMLButtonElement>('.zones button')][3];
      light.click();
      await fixture.whenStable();
      expect(light.getAttribute('aria-pressed')).toBe('true');

      const [, hevy] = element.querySelectorAll<HTMLButtonElement>('.views button');
      hevy.click();
      await fixture.whenStable();
      // Hevy's one number for the group colours both delts the same.
      expect(counts(element)[2]).toEqual(['Growth zone', '2']);
      expect(light.getAttribute('aria-pressed')).toBe('false');
    });

    it('shows a muscle picked in Hevy’s view as its group, split into its muscles', async () => {
      const fixture = await render();
      const element: HTMLElement = fixture.nativeElement;
      element.querySelectorAll<HTMLButtonElement>('.views button')[1].click();
      await fixture.whenStable();

      element
        .querySelector('app-body-map polygon[aria-label^="delt_rear"]')!
        .dispatchEvent(new Event('click'));
      await fixture.whenStable();

      const panel = element.querySelector('.panel')!;
      expect(panel.querySelector('.muscle-name')!.textContent!.trim()).toBe('Shoulders');
      expect(panel.querySelector('.hero-value')!.textContent!.trim()).toBe('6.0');
      expect(
        [...panel.querySelectorAll('.split li')].map((li) => [
          li.querySelector('.part')!.textContent!.trim(),
          li.querySelector('.value')!.textContent!.trim(),
        ]),
      ).toEqual([
        ['delt_front', '12.0'],
        ['delt_rear', '2.0'],
      ]);
    });
  });
});

/** Answers the user's muscle list: the standard one. */
function myMuscles(): void {
  TestBed.inject(HttpTestingController)
    .expectOne('api/my-muscles')
    .flush({ base: [], catalog: [], setup: EMPTY_SETUP });
}
