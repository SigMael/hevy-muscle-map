import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { CustomExercise, RoutineExercise, Routines } from '../../core/models';
import { ExercisesPage } from './exercises';

const planned = (id: string, sets: number, source: RoutineExercise['source']): RoutineExercise => ({
  template_id: id,
  title: id,
  working_sets: sets,
  source,
  muscles: {},
});

const ROUTINES: Routines = {
  averaged_weeks: 12,
  workouts_per_week: 1,
  muscles: [],
  folders: [],
  routines: [
    {
      id: 'a',
      title: 'Day A',
      folder_id: null,
      updated_at: null,
      exercises: [
        planned('Squat', 5, 'curated'),
        planned('My press', 2, 'guess'),
        planned('My row', 3, 'none'),
      ],
    },
  ],
  routines_allowed: true,
  recent: [],
};

const custom = (id: string, sets: number): CustomExercise => ({
  template_id: id,
  title: id,
  working_sets: sets,
  correction: null,
  source: 'groups',
  muscles: {},
  suggestions: [],
});

describe('ExercisesPage', () => {
  async function render(refused = false, exercise?: string) {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(I18n).lang.set('en');
    const fixture = TestBed.createComponent(ExercisesPage);
    fixture.componentRef.setInput('exercise', exercise);
    TestBed.tick();
    const http = TestBed.inject(HttpTestingController);
    const routines = http.expectOne('api/routines');
    if (refused) routines.flush(null, { status: 502, statusText: 'Bad Gateway' });
    else routines.flush(ROUTINES);
    await Promise.resolve();
    TestBed.tick();
    http
      .expectOne((request) => request.url.startsWith('api/custom-exercises'))
      .flush({
        muscles: [],
        exercises: [custom('My curl', 90), custom('My press', 40), custom('My row', 0)],
      });
    http.expectOne('api/exercises?weeks=52').flush({ muscles: [], exercises: [] });
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    return (selector: string) =>
      [...element.querySelectorAll(selector)].map((e) =>
        e.textContent!.replace(/\s+/g, ' ').trim(),
      );
  }

  it('starts with the exercises of the program, even never done', async () => {
    const text = await render();

    expect(text('.headline')).toEqual(['50% of your program is confirmed']);
    expect(text('h2')).toEqual(['In your program', 'Done this year, outside the program']);
    expect(text('h3')).toEqual(['My row', 'My press', 'My curl']);
    expect(text('.sets')).toEqual([
      '3 sets in your program',
      '2 sets in your program',
      '90 sets a year',
    ]);
  });

  it('puts first the exercise it was opened for', async () => {
    const text = await render(false, 'My press');
    expect(text('h3')).toEqual(['My press', 'My row', 'My curl']);
  });

  it('works without the program', async () => {
    const text = await render(true);
    expect(text('h3')).toEqual(['My curl', 'My press', 'My row']);
    expect(text('.headline')).toEqual([]);
  });
});
