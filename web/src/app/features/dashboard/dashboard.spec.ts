import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { Report } from '../../core/models';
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

    expect(fixture.nativeElement.querySelector('.hero-value').textContent.trim()).toBe('30.0');
  });
});
