import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { Library, LibraryExercise, MuscleLine, RoutineExercise, Routines } from '../../core/models';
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

/** Hammer and cable curls were done, more than is planned; never a preacher curl. */
const LIBRARY: Library = {
  weeks: 52,
  averaged_weeks: 52,
  muscles: [muscle('biceps_brachii', 5), muscle('brachialis', 3), muscle('brachioradialis', 2)],
  exercises: [
    exercise('Hammer Curl', { brachialis: 1, brachioradialis: 0.75, biceps_brachii: 0.5 }, 8),
    exercise('Preacher Curl', { biceps_brachii: 1, brachialis: 0.75 }, 0),
    exercise('My cable curl', { biceps_brachii: 1, brachialis: 0.5 }, 8, {
      custom: true,
      source: 'estimate',
    }),
    exercise('Power Clean', {}, 10),
  ],
};

const planned = (
  title: string,
  sets: number,
  muscles: Record<string, number>,
): RoutineExercise => ({
  template_id: title,
  title,
  working_sets: sets,
  source: 'curated',
  muscles,
});
/** A week with two sets of hammer curls, then two of cable curls. */
const ROUTINES: Routines = {
  averaged_weeks: 12,
  workouts_per_week: 2,
  muscles: LIBRARY.muscles,
  folders: [],
  routines: [
    {
      id: 'a',
      title: 'Day A',
      folder_id: null,
      updated_at: null,
      exercises: [planned('Hammer Curl', 2, { brachialis: 1 })],
    },
    {
      id: 'b',
      title: 'Day B',
      folder_id: null,
      updated_at: null,
      exercises: [planned('My cable curl', 2, { brachialis: 0.5, biceps_brachii: 1 })],
    },
  ],
  routines_allowed: true,
  recent: [],
};

describe('MusclePage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(I18n).lang.set('en');
  });

  async function render(muscleId: string) {
    const fixture = TestBed.createComponent(MusclePage);
    fixture.componentRef.setInput('muscle', muscleId);
    // Starts the request; waiting for stability would wait for its response.
    TestBed.tick();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('api/routines').flush(ROUTINES);
    http.expectOne('api/exercises?weeks=52').flush(LIBRARY);
    await fixture.whenStable();
    return fixture;
  }

  it('says where the muscle stands and what would bring it to its target', async () => {
    const fixture = await render('brachialis');
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('.hero-value')!.textContent!.trim()).toBe('3.0');
    expect(element.querySelector('.pill')!.textContent!.trim()).toBe('Light');
    expect(element.querySelector('.verdict')!.textContent).toContain('About 1 more set per week');
    const recos = () =>
      [...element.querySelectorAll('.recos li')].map((li) => [
        li.querySelector('strong')!.textContent!.trim(),
        li.querySelector('.plus')!.textContent!.trim(),
      ]);
    // More of what is planned first; the competition lift is never suggested.
    expect(recos()).toEqual([
      ['Hammer Curl', '+1 set/week'],
      ['Preacher Curl', '2 sets/week'],
    ]);

    // A priority aims higher.
    element.querySelector<HTMLButtonElement>('[data-category="priority"]')!.click();
    TestBed.inject(HttpTestingController).expectOne('api/goals').flush(null);
    await fixture.whenStable();
    expect(element.querySelector('.verdict')!.textContent).toContain(
      'About 7 more sets per week to reach your goal of 10',
    );
    expect(recos()).toEqual([
      ['Hammer Curl', '+7 sets/week'],
      ['Preacher Curl', '10 sets/week'],
    ]);
  });

  it('shows where the muscle’s sets come from', async () => {
    const fixture = await render('brachialis');
    const element: HTMLElement = fixture.nativeElement;

    const sources = [...element.querySelectorAll('.sources li')].map((li) => [
      [...li.querySelectorAll('.title span:first-child, .title a')]
        .map((e) => e.textContent!.trim())
        .filter(Boolean)
        .join(' · '),
      li.querySelector('.value')!.textContent!.trim(),
    ]);
    expect(sources).toEqual([
      ['Hammer Curl · Day A', '2.0'],
      ['My cable curl · Day B', '1.0'],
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
    ]);
    expect(element.textContent).toContain('Also: brachioradialis, biceps_brachii');

    const search = element.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'CÂBLE';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(sections()).toEqual([{ level: 'Moderate', exercises: ['My cable curl'] }]);
  });

  it('opens the muscle editor on custom exercises only', async () => {
    const fixture = await render('brachialis');
    const element: HTMLElement = fixture.nativeElement;

    const edits = element.querySelectorAll<HTMLButtonElement>('.level li .link-button');
    expect(edits.length).toBe(1);
    edits[0].click();
    await fixture.whenStable();
    expect(element.querySelector('app-muscle-editor legend')!.textContent).toContain(
      'My cable curl',
    );
  });
});
