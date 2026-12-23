import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { MuscleLine, Report, Routines } from '../../core/models';
import { DashboardPage } from './dashboard';

const line = (id: string, sets: number, hevyGroup: string): MuscleLine => ({
  id,
  name: id,
  name_fr: id,
  region: 'shoulders',
  hevy_group: hevyGroup,
  sets_per_week: sets,
  estimated_share: 0,
});

const REPORT: Report = {
  weeks: 4,
  averaged_weeks: 4,
  empty_weeks: 0,
  workouts: 10,
  working_sets: 120,
  muscles: [
    line('delt_front', 12, 'shoulders'),
    line('delt_side', 9, 'shoulders'),
    line('delt_rear', 2, 'shoulders'),
    line('lats', 14, 'lats'),
  ],
  not_attributed: [],
  estimated_exercises: [],
  hevy_groups: [{ group: 'shoulders', sets_per_week: 15 }],
};

/** One session a week: rows, then rear delts. */
const ROUTINES: Routines = {
  averaged_weeks: 12,
  workouts_per_week: 1,
  muscles: REPORT.muscles,
  folders: [],
  routines: [
    {
      id: 'pull',
      title: 'Pull',
      folder_id: null,
      updated_at: null,
      exercises: [
        {
          template_id: 'row',
          title: 'Row',
          working_sets: 14,
          source: 'curated',
          muscles: { lats: 1 },
        },
        {
          template_id: 'fly',
          title: 'Reverse Fly',
          working_sets: 6,
          source: 'curated',
          muscles: { delt_rear: 1 },
        },
      ],
    },
  ],
  routines_allowed: true,
  recent: [],
};

describe('DashboardPage', () => {
  beforeEach(() => {
    // The period picked in another test.
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(I18n).lang.set('en');
  });

  async function render(report = REPORT, routines = ROUTINES) {
    const fixture = TestBed.createComponent(DashboardPage);
    // Starts the requests; waiting for stability would wait for their responses.
    TestBed.tick();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('api/report?weeks=4').flush(report);
    http.expectOne('api/routines').flush(routines);
    await fixture.whenStable();
    // No WebGL here: the flat map stands in for the 3D figure.
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const text = (selector: string) =>
      [...element.querySelectorAll(selector)].map((e) =>
        e.textContent!.replace(/\s+/g, ' ').trim(),
      );
    return { fixture, element, text };
  }

  it('offers to connect Hevy when the API says no account is connected', async () => {
    const fixture = TestBed.createComponent(DashboardPage);
    // Starts the report request; waiting for stability would wait for its response.
    TestBed.tick();

    TestBed.inject(HttpTestingController)
      .expectOne('api/report?weeks=4')
      .flush({ error: 'not_connected' }, { status: 401, statusText: 'Unauthorized' });
    TestBed.inject(HttpTestingController)
      .expectOne('api/routines')
      .flush({ error: 'not_connected' }, { status: 401, statusText: 'Unauthorized' });
    // The example of the page, which does without it: asked for once the page is drawn.
    const example = await vi.waitFor(() => {
      TestBed.tick();
      return TestBed.inject(HttpTestingController).expectOne('demo/routines.json');
    });
    example.flush('', { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('app-connect a.button').getAttribute('href')).toBe(
      'auth/login',
    );
  });

  it('sets what was done against the program', async () => {
    const { element, text } = await render();

    expect(text('.intro p')).toEqual(['10 workouts over 4 weeks.']);
    expect(text('app-planned-done h2')).toEqual(['1 of 4 muscles trained as planned']);
    expect(text('app-planned-done h3')).toEqual(['Less than planned', 'More than planned']);
    expect(text('app-planned-done li')).toEqual([
      'delt_rear planned 6 · done 2',
      'delt_front planned 0 · done 12',
      'delt_side planned 0 · done 9',
      'lats planned 14 · done 14',
    ]);
    expect(element.querySelector('app-planned-done a')!.getAttribute('href')).toBe(
      '/muscles/delt_rear',
    );
  });

  it('offers the last week, two weeks or month', async () => {
    const { fixture, element, text } = await render();
    expect(text('app-period-picker button')).toEqual(['1 week', '2 weeks', '1 month']);

    element.querySelector<HTMLButtonElement>('app-period-picker button')!.click();
    TestBed.tick();
    TestBed.inject(HttpTestingController)
      .expectOne('api/report?weeks=1')
      .flush({ ...REPORT, weeks: 1, averaged_weeks: 1, workouts: 1 });
    await fixture.whenStable();

    expect(text('.intro p')).toEqual(['1 workout over 1 week.']);
  });

  it.each([
    { weeks: 1, warned: true },
    { weeks: 2, warned: false },
  ])('warns when a cycle of 14 days is longer than $weeks week(s)', async ({ weeks, warned }) => {
    const [pull] = ROUTINES.routines;
    const { text } = await render(
      { ...REPORT, weeks, averaged_weeks: weeks },
      { ...ROUTINES, routines: [pull, { ...pull, id: 'again' }] },
    );

    expect(text('app-planned-done .note')[0].includes('Your cycle lasts 14 days')).toBe(warned);
  });

  it('says so when the period has no workout', async () => {
    const { text } = await render({ ...REPORT, workouts: 0, empty_weeks: 4 });

    expect(text('.intro p')).toEqual(['No workout in this period.']);
    expect(text('app-planned-done')).toEqual([]);
    expect(text('app-hevy-comparison')).toEqual([]);
  });

  it('has nothing to compare to without a saved routine', async () => {
    const { text } = await render(REPORT, { ...ROUTINES, routines: [] });

    expect(text('app-planned-done')).toEqual([]);
    expect(text('app-hevy-comparison h2').length).toBe(1);
  });

  it('averages a recent account since its first workout, and says so', async () => {
    const { text } = await render({ ...REPORT, averaged_weeks: 3, empty_weeks: 1, workouts: 6 });

    expect(text('.intro p')).toEqual([
      '6 workouts over 3 weeks. Averages start at your first workout: 3 weeks, not the whole ' +
        'period. 1 week without a workout counts in the averages.',
    ]);
  });

  it('sets Hevy’s number against its muscles', async () => {
    const { text } = await render();

    expect(text('app-hevy-comparison h2')[0]).toContain('a 6.0× gap');
    expect(text('app-hevy-comparison .numbers')).toEqual(['Hevy 15 · you 2 to 12']);
    // The most telling group starts open on its muscles.
    expect(text('app-hevy-comparison .detail .name')).toEqual([
      'delt_front',
      'delt_side',
      'delt_rear',
    ]);
  });

  it('colours the flat figure by Hevy group on demand', async () => {
    const { fixture, element } = await render();
    const fill = (muscle: string) =>
      element.querySelector(`app-body-map polygon[aria-label^="${muscle}"]`)!.getAttribute('fill');
    expect(fill('delt_front')).not.toBe(fill('delt_rear'));

    element.querySelectorAll<HTMLButtonElement>('.views button')[1].click();
    await fixture.whenStable();

    // Hevy's one number for the group colours its muscles the same.
    expect(fill('delt_front')).toBe(fill('delt_rear'));
  });
});
