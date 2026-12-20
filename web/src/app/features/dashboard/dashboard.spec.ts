import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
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
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('app-connect a.primary').getAttribute('href')).toBe(
      'auth/login',
    );
  });

  it('leads with working sets per week once the report arrives', async () => {
    const report: Report = {
      weeks: 4,
      workouts: 10,
      working_sets: 120,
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
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.hero-value').textContent.trim()).toBe('30');
  });

  it('points out the least trained muscles and what Hevy’s groups hide', async () => {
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
      workouts: 10,
      working_sets: 120,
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
    await fixture.whenStable();

    const cards = [...fixture.nativeElement.querySelectorAll('app-insight-cards .card')].map(
      (card: Element) => ({
        title: card.querySelector('h2')!.textContent!.trim(),
        muscles: [...card.querySelectorAll('.name')].map((n) => n.textContent!.trim()),
      }),
    );
    expect(cards).toEqual([
      { title: 'Work on these first', muscles: ['delt_rear', 'delt_side'] },
      { title: 'Front and rear delts', muscles: ['delt_front', 'delt_rear'] },
      { title: 'What Hevy doesn’t show', muscles: ['delt_front', 'delt_side', 'delt_rear'] },
    ]);
  });
});
