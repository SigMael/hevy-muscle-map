import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AdvancedMode } from '../../core/advanced';
import { I18n } from '../../core/i18n';
import { EMPTY_SETUP } from '../../core/models';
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
  averaged_weeks: 4,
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
    myMuscles();
    await fixture.whenStable();
    return fixture;
  }

  it('says where the muscle stands and what would bring it to its target', async () => {
    const fixture = await render('brachialis');
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('.hero-value')!.textContent!.trim()).toBe('3.0');
    expect(element.querySelector('.pill')!.textContent!.trim()).toBe('Light');
    expect(element.querySelector('.verdict')!.textContent).toContain('About 1 more set a week');
    const recos = () =>
      [...element.querySelectorAll('.recos li')].map((li) => [
        li.querySelector('strong')!.textContent!.trim(),
        li.querySelector('.plus')!.textContent!.trim(),
      ]);
    // More of what is already done first; the competition lift is never suggested.
    expect(recos()).toEqual([
      ['Hammer Curl', '+1 set/week'],
      ['Preacher Curl', '2 sets/week'],
    ]);

    // A priority aims higher.
    element.querySelector<HTMLButtonElement>('button.focus')!.click();
    await fixture.whenStable();
    expect(element.querySelector('.verdict')!.textContent).toContain(
      'about 7 more sets a week to reach 10',
    );
    expect(recos()).toEqual([
      ['Hammer Curl', '+7 sets/week'],
      ['Preacher Curl', '10 sets/week'],
    ]);
    localStorage.clear();
  });

  it('shows where the muscle’s sets come from, competition lifts left out', async () => {
    const fixture = await render('brachialis');
    const element: HTMLElement = fixture.nativeElement;

    const sources = [...element.querySelectorAll('.sources li')].map((li) => [
      li.querySelector('.title')!.textContent!.trim(),
      li.querySelector('.value')!.textContent!.trim(),
    ]);
    // 8 sets × 1 / 4 weeks, then 8 sets × 0.5 / 4 weeks.
    expect(sources).toEqual([
      ['Hammer Curl', '2.0'],
      ['My cable curl', '1.0'],
    ]);
  });

  it('keeps every exercise by level in a folded list, with a search', async () => {
    const fixture = await render('brachialis');
    const element: HTMLElement = fixture.nativeElement;
    const sections = () =>
      [...element.querySelectorAll('section.level')].map((section) => ({
        level: section.querySelector('h3')!.textContent!.trim(),
        exercises: [...section.querySelectorAll('.exercise')].map((e) => e.textContent!.trim()),
      }));

    expect(element.querySelector('details.explore')!.hasAttribute('open')).toBe(false);
    expect(sections()).toEqual([
      { level: 'Primary', exercises: ['Hammer Curl'] },
      { level: 'Strong', exercises: ['Preacher Curl'] },
      { level: 'Moderate', exercises: ['My cable curl'] },
      { level: 'Light', exercises: ['Power Clean'] },
    ]);
    expect(element.textContent).toContain('Weightlifting, counted apart');
    expect(element.textContent).toContain('Also: brachioradialis, biceps_brachii');

    const search = element.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'CÂBLE';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(sections()).toEqual([{ level: 'Moderate', exercises: ['My cable curl'] }]);
  });

  it('opens the muscle editor on custom exercises; on built-in ones in advanced mode', async () => {
    const simple = await render('brachialis');
    const edits = (fixture: typeof simple) =>
      fixture.nativeElement.querySelectorAll(
        '.level li .link-button',
      ) as NodeListOf<HTMLButtonElement>;
    expect(edits(simple).length).toBe(1);

    TestBed.inject(AdvancedMode).set(true);
    simple.detectChanges();
    expect(edits(simple).length).toBe(4);
    edits(simple)[0].click();
    await simple.whenStable();
    expect(simple.nativeElement.querySelector('app-muscle-editor legend')!.textContent).toContain(
      'Hammer Curl',
    );
    localStorage.clear();
  });
});

/** Answers the user's muscle list: the standard one. */
function myMuscles(): void {
  TestBed.inject(HttpTestingController)
    .expectOne('api/my-muscles')
    .flush({ base: [], catalog: [], setup: EMPTY_SETUP });
}
