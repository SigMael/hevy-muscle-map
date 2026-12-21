import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { LoadProblem } from './load-problem';

describe('LoadProblem', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(I18n).lang.set('en');
  });

  async function render(status: number, code?: string) {
    const fixture = TestBed.createComponent(LoadProblem);
    fixture.componentRef.setInput(
      'error',
      new HttpErrorResponse({ status, error: code ? { error: code } : undefined }),
    );
    let retries = 0;
    fixture.componentInstance.retry.subscribe(() => retries++);
    await fixture.whenStable();
    return { fixture, element: fixture.nativeElement as HTMLElement, retries: () => retries };
  }

  it.each([
    [0, undefined, 'Muscle Map cannot be reached. Check your connection.'],
    [502, 'hevy_unavailable', 'Hevy cannot be reached right now.'],
    [503, 'hevy_rate_limited', 'Hevy is limiting requests. Try again in a minute.'],
    [500, 'storage_failed', 'Something went wrong on our side. Your Hevy data is safe.'],
  ])('says what went wrong (%s %s) and offers to try again', async (status, code, message) => {
    const { element, retries } = await render(status, code);

    expect(element.querySelector('[role=alert] p')!.textContent).toBe(message);
    element.querySelector('button')!.click();
    expect(retries()).toBe(1);
  });

  it('carries the first import on, step after step, then loads the page', async () => {
    const { fixture, element, retries } = await render(409, 'not_synced');
    const http = TestBed.inject(HttpTestingController);

    http.expectOne('api/sync').flush({ done: false, pages_read: 24, page_count: 96 });
    await fixture.whenStable();
    expect(element.querySelector('[role=progressbar]')!.getAttribute('aria-valuenow')).toBe('25');
    expect(element.querySelector('.count')!.textContent).toContain('About 240 workouts out of 960');
    expect(retries()).toBe(0);

    http.expectOne('api/sync').flush({ done: true, pages_read: 0, page_count: 0 });
    expect(retries()).toBe(1);
  });

  it('keeps the progress of an import that fails, and resumes it on demand', async () => {
    const { fixture, element } = await render(409, 'not_synced');
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('api/sync').flush({ done: false, pages_read: 48, page_count: 96 });
    http
      .expectOne('api/sync')
      .flush({ error: 'hevy_unavailable' }, { status: 502, statusText: 'Bad Gateway' });
    await fixture.whenStable();

    expect(element.querySelector('[role=alert]')!.textContent).toContain(
      'What was already read is kept.',
    );
    expect(element.querySelector('[role=progressbar]')!.getAttribute('aria-valuenow')).toBe('50');
    element.querySelector('button')!.click();
    http.expectOne('api/sync');
  });
});
