import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { ConnectPanel } from './connect';

const muscle = (id: string, name: string) => ({
  id,
  name,
  name_fr: name,
  region: 'legs',
  hevy_group: id,
  sets_per_week: 0,
  estimated_share: 0,
});
const session = (title: string, muscles: Record<string, number>) => ({
  id: title,
  title,
  folder_id: 1,
  updated_at: '2026-12-01T10:00:00Z',
  exercises: [{ template_id: title, title, working_sets: 4, muscles, source: 'curated' }],
});
const DEMO = {
  routines: [
    session('Upper', { chest: 1, triceps: 0.5 }),
    session('Lower', { quads: 1 }),
    { ...session('Older', { quads: 1 }), folder_id: 2, updated_at: '2026-01-01T10:00:00Z' },
  ],
  muscles: [muscle('chest', 'Chest'), muscle('triceps', 'Triceps'), muscle('quads', 'Quads')],
};

describe('ConnectPanel', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(I18n).lang.set('en');
  });

  function render() {
    const fixture = TestBed.createComponent(ConnectPanel);
    TestBed.tick();
    const request = TestBed.inject(HttpTestingController).expectOne('demo/routines.json');
    return { fixture, element: fixture.nativeElement as HTMLElement, request };
  }
  const texts = (element: HTMLElement, selector: string) =>
    [...element.querySelectorAll(selector)].map((e) => e.textContent!.trim());

  it('shows what a session of the demo targets, then another one', async () => {
    const { fixture, element, request } = render();
    request.flush(DEMO);
    await fixture.whenStable();

    expect(texts(element, '.sessions button')).toEqual(['Upper', 'Lower']);
    expect(texts(element, '.targets li')).toEqual(['Chest 4', 'Triceps 2', 'sets/session']);

    element.querySelectorAll<HTMLButtonElement>('.sessions button')[1].click();
    await fixture.whenStable();
    expect(texts(element, '.targets li')).toEqual(['Quads 4', 'sets/session']);
  });

  it('still says what to do when the example does not load', async () => {
    const { fixture, element, request } = render();
    request.flush('', { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();

    expect(element.querySelector('.example')).toBeNull();
    expect([...element.querySelectorAll('.actions a')].map((a) => a.getAttribute('href'))).toEqual([
      'auth/login',
      '/demo',
    ]);
  });
});
