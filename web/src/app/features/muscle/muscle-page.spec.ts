import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { Library, LibraryExercise, MuscleLine } from '../../core/models';
import { Period } from '../../core/period';
import { MusclePage } from './muscle-page';

function muscle(id: string, setsPerWeek: number): MuscleLine {
  return {
    id,
    name: id,
    name_fr: id,
    region: 'arms',
    hevy_group: 'biceps',
    sets_per_week: setsPerWeek,
    estimated_share: 0,
  };
}

function exercise(
  title: string,
  muscles: Record<string, number>,
  workingSets: number,
  extra: Partial<LibraryExercise> = {},
): LibraryExercise {
  return {
    template_id: title,
    title,
    custom: false,
    source: 'curated',
    muscles,
    working_sets: workingSets,
    ...extra,
  };
}

/** Four weeks: 8 hammer curls and 8 cable curls, plus an untouched preacher curl. */
const LIBRARY: Library = {
  weeks: 4,
  muscles: [muscle('biceps_brachii', 5), muscle('brachialis', 3), muscle('brachioradialis', 2)],
  exercises: [
    exercise('Hammer Curl', { brachialis: 1, brachioradialis: 0.75, biceps_brachii: 0.5 }, 8),
    exercise('Preacher Curl', { biceps_brachii: 1, brachialis: 0.75 }, 0),
    exercise('My cable curl', { biceps_brachii: 1, brachialis: 0.5 }, 8, {
      custom: true,
      source: 'estimate',
    }),
    exercise('Power Clean', { brachialis: 0.25 }, 10, { weightlifting: 'clean' }),
  ],
};

describe('MusclePage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(I18n).lang.set('en');
    TestBed.inject(Period).weeks.set(4);
  });

  async function render(muscleId: string) {
    const fixture = TestBed.createComponent(MusclePage);
    fixture.componentRef.setInput('muscle', muscleId);
    // Starts the request; waiting for stability would wait for its response.
    TestBed.tick();
    TestBed.inject(HttpTestingController).expectOne('api/exercises?weeks=4').flush(LIBRARY);
    await fixture.whenStable();
    return fixture;
  }

  it('shows where the muscle’s sets come from, competition lifts left out', async () => {
    const fixture = await render('brachialis');
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('.hero-value')!.textContent!.trim()).toBe('3.0');
    const sources = [...element.querySelectorAll('.sources tr')].map((tr) =>
      [...tr.querySelectorAll('th, .value')].map((cell) => cell.textContent!.trim()),
    );
    // 8 sets × 1 / 4 weeks, then 8 sets × 0.5 / 4 weeks.
    expect(sources).toEqual([
      ['Hammer Curl', '2.0'],
      ['My cable curl', '1.0'],
    ]);
  });

  it('lists your exercises by level, the others on demand', async () => {
    const fixture = await render('brachialis');
    const element: HTMLElement = fixture.nativeElement;
    const sections = () =>
      [...element.querySelectorAll('section.level')].map((section) => ({
        level: section.querySelector('h3')!.firstChild!.textContent!.trim(),
        exercises: [...section.querySelectorAll('.exercise')].map((e) => e.textContent!.trim()),
      }));

    expect(sections()).toEqual([
      { level: 'Target', exercises: ['Hammer Curl'] },
      { level: 'Strong', exercises: [] },
      { level: 'Synergist', exercises: ['My cable curl'] },
      { level: 'Minor', exercises: ['Power Clean'] },
    ]);
    expect(element.textContent).toContain('None done over the period.');
    expect(element.textContent).toContain('Weightlifting, counted apart');
    expect(element.textContent).toContain('Also: brachioradialis, biceps_brachii');

    const more = element.querySelector<HTMLButtonElement>('.more button')!;
    expect(more.textContent!.trim()).toBe('Show 1 more');
    more.click();
    await fixture.whenStable();
    expect(sections()[1].exercises).toEqual(['Preacher Curl']);
  });

  it('shows every exercise matching a search, accents aside', async () => {
    const fixture = await render('brachialis');
    const element: HTMLElement = fixture.nativeElement;

    const search = element.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'CURL';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect([...element.querySelectorAll('.exercise')].map((e) => e.textContent!.trim())).toEqual([
      'Hammer Curl',
      'Preacher Curl',
      'My cable curl',
    ]);

    search.value = 'CÂBLE';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect([...element.querySelectorAll('.exercise')].map((e) => e.textContent!.trim())).toEqual([
      'My cable curl',
    ]);
  });

  it('opens the muscle editor on a custom exercise only', async () => {
    const fixture = await render('brachialis');
    const element: HTMLElement = fixture.nativeElement;

    const edit = element.querySelectorAll<HTMLButtonElement>('li .link-button');
    expect(edit.length).toBe(1);
    edit[0].click();
    await fixture.whenStable();

    expect(element.querySelector('app-muscle-editor legend')!.textContent).toContain(
      'My cable curl',
    );
  });
});
