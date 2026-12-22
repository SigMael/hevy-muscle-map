import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { Library, MuscleLine, Routine, Routines } from '../../core/models';
import { RoutinesPage } from './routines-page';

function muscle(id: string, setsPerWeek: number): MuscleLine {
  return {
    id,
    name: id,
    name_fr: id,
    region: 'legs',
    hevy_group: id,
    sets_per_week: setsPerWeek,
    estimated_share: 0,
  };
}

function routine(
  id: string,
  folder: number | null,
  updated: string,
  exercise: string,
  sets: number,
  muscles: Record<string, number>,
): Routine {
  return {
    id,
    title: id,
    folder_id: folder,
    updated_at: updated,
    exercises: [
      { template_id: exercise, title: exercise, working_sets: sets, source: 'curated', muscles },
    ],
  };
}

const MUSCLES = [muscle('quadriceps', 12), muscle('hamstrings', 6)];
const ROUTINES: Routines = {
  averaged_weeks: 12,
  workouts_per_week: 2.1,
  muscles: MUSCLES,
  folders: [
    { id: 1, title: 'Old block' },
    { id: 2, title: 'New block' },
    { id: 3, title: 'Empty' },
  ],
  routines: [
    routine('Heavy', 1, '2026-01-01T00:00:00Z', 'Squat', 5, { quadriceps: 1 }),
    routine('Squats', 2, '2026-12-01T00:00:00Z', 'Squat', 5, { quadriceps: 1 }),
    routine('Curls', 2, '2026-12-02T00:00:00Z', 'Leg Curl', 2, { hamstrings: 1 }),
  ],
};
const LIBRARY: Library = { weeks: 12, averaged_weeks: 12, muscles: MUSCLES, exercises: [] };

describe('RoutinesPage', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(I18n).lang.set('en');
  });

  afterEach(() => localStorage.clear());

  async function render() {
    const fixture = TestBed.createComponent(RoutinesPage);
    TestBed.tick();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('api/routines').flush(ROUTINES);
    await Promise.resolve();
    TestBed.tick();
    http.expectOne('api/exercises?weeks=12').flush(LIBRARY);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const text = (selector: string) =>
      [...element.querySelectorAll(selector)].map((e) =>
        e.textContent!.replace(/\s+/g, ' ').trim(),
      );
    const press = async (selector: string) => {
      element.querySelector<HTMLElement>(selector)!.click();
      await fixture.whenStable();
    };
    return { fixture, element, text, press };
  }

  it('opens on the folder last changed, at the pace the user trains', async () => {
    const { element, text } = await render();

    expect(text('option')).toEqual(['Old block', 'New block']);
    expect(element.querySelector('select')!.selectedIndex).toBe(1);
    expect(text('.routines strong')).toEqual(['Squats', 'Curls']);
    expect(text('.stepper output')).toEqual(['7 days']);
    expect(text('.verdict')).toEqual(['1 muscle out of 2 gets enough']);
  });

  it('says what to add, lets the user try it, and take it back', async () => {
    const { text, press } = await render();
    expect(text('.fixes p')).toEqual(['+2 sets of Leg Curl in “Curls”']);

    await press('.try');
    expect(text('.verdict')).toEqual(['Every muscle gets enough']);
    expect(text('.tried li span')).toEqual(['+2 sets of Leg Curl in “Curls”']);

    await press('.tried button');
    expect(text('.verdict')).toEqual(['1 muscle out of 2 gets enough']);
  });

  it('follows the routines kept and the length of the cycle, remembered by folder', async () => {
    const { fixture, element, text, press } = await render();
    const pick = async (index: number) => {
      const select = element.querySelector('select')!;
      select.selectedIndex = index;
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };

    for (let day = 7; day > 3; day--) await press('.stepper button');
    expect(text('.stepper output')).toEqual(['3 days']);
    expect(text('.verdict')).toEqual(['Every muscle gets enough']);

    await press('.routines input');
    expect(text('.verdict')).toEqual(['1 muscle out of 2 gets enough']);
    await press('.routines li:last-child input');
    expect(element.textContent).toContain('Tick at least one routine.');

    await pick(0);
    expect(text('.routines strong')).toEqual(['Heavy']);
    await press('.stepper button:last-child');
    expect(text('.stepper output')).toEqual(['4 days']);
    await pick(1);
    expect(text('.stepper output')).toEqual(['3 days']);
    expect(JSON.parse(localStorage.getItem('muscle-map.cycles')!)).toEqual({ 1: 4, 2: 3 });
  });
});
