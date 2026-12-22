import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { MuscleLine, Routine, Routines } from '../../core/models';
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
  routines_allowed: true,
  recent: [],
};

describe('RoutinesPage', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(I18n).lang.set('en');
  });

  afterEach(() => localStorage.clear());

  async function render(routine?: string, data = ROUTINES) {
    const fixture = TestBed.createComponent(RoutinesPage);
    fixture.componentRef.setInput('routine', routine);
    TestBed.tick();
    TestBed.inject(HttpTestingController).expectOne('api/routines').flush(data);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const text = (selector: string) =>
      [...element.querySelectorAll(selector)].map((e) =>
        // Elements side by side read as separate words.
        e.innerHTML
          .replace(/<[^>]*>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim(),
      );
    const press = async (selector: string) => {
      element.querySelector<HTMLElement>(selector)!.click();
      await fixture.whenStable();
    };
    const pick = async (index: number) => {
      const select = element.querySelector('select')!;
      select.selectedIndex = index;
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    return { fixture, element, text, press, pick };
  }

  it('opens on the folder last changed: each session, then the cycle at the usual pace', async () => {
    const { element, text } = await render();

    expect(text('option')).toEqual(['Old block', 'New block']);
    expect(element.querySelector('select')!.selectedIndex).toBe(1);
    expect(text('.cards strong')).toEqual(['Squats', 'Curls']);
    expect(text('.mainly')).toEqual(['quadriceps', 'hamstrings']);
    expect(text('.stepper output')).toEqual(['7 days']);
    expect(text('app-goals-card h2')).toEqual(['1 muscle out of 2 meets your goals']);
  });

  it('shows which session trains what, and the total against the goal', async () => {
    const { text } = await render();

    expect(text('thead .session')).toEqual(['Squats', 'Curls']);
    expect(text('app-program-table tbody tr')).toEqual([
      'Legs',
      'quadriceps 5 5.0 / 4 ✓',
      'hamstrings 2 2.0 / 4 +2',
    ]);
  });

  it('shows one session on its own, with the exercises behind each number', async () => {
    const { fixture, text } = await render('Curls');

    expect(text('h1')).toEqual(['Curls']);
    expect(text('.sessions a')).toEqual(['← Whole cycle', 'Squats', 'Curls']);
    expect(text('.trained summary')).toEqual(['hamstrings 2']);
    expect(text('.trained .parts li')).toEqual(['Leg Curl 2 × 1 = 2']);
    expect(text('.exercises strong')).toEqual(['Leg Curl']);

    // The way back does not ask Hevy again.
    fixture.componentRef.setInput('routine', undefined);
    await fixture.whenStable();
    expect(text('.cards strong')).toEqual(['Squats', 'Curls']);
    TestBed.inject(HttpTestingController).verify();
  });

  it('shows the program when the routine asked for is gone', async () => {
    const { text } = await render('Deleted');
    expect(text('.cards strong')).toEqual(['Squats', 'Curls']);
  });

  it('follows the sessions kept and the length of the cycle, and remembers them', async () => {
    const { element, text, press, pick } = await render();

    for (let day = 7; day > 3; day--) await press('.stepper button');
    expect(text('app-goals-card h2')).toEqual(['2 muscles out of 2 meet your goals']);

    await press('.cards li:first-child input');
    expect(text('app-goals-card h2')).toEqual(['1 muscle out of 2 meets your goals']);
    await press('.cards li:last-child input');
    expect(element.textContent).toContain('Keep at least one session in the cycle.');
    await press('.cards li:last-child input');

    await pick(0);
    expect(text('.cards strong')).toEqual(['Heavy']);
    await press('.stepper button:last-child');
    expect(text('.stepper output')).toEqual(['4 days']);

    expect(JSON.parse(localStorage.getItem('muscle-map.program')!)).toEqual({
      folder: 1,
      cycles: { 1: 4, 2: 3 },
      left: ['Squats'],
    });
  });

  it('compares opposite sides, and names those that are even', async () => {
    const { text, press } = await render();

    // 5 sets of quads for 2 of hamstrings.
    expect(text('app-balance-card h2')).toEqual(['1 imbalance between opposite sides']);
    expect(text('app-balance-card li')).toEqual([
      'Thighs 2.5× more for the front Front 5.0 Rear 2.0',
    ]);

    await press('.cards li:first-child input');
    expect(text('app-balance-card .verdict')).toEqual(['Nothing for the front']);
  });

  it('says how many exercises of the program are to check', async () => {
    const curls = ROUTINES.routines[2];
    const guessed = {
      ...curls,
      exercises: curls.exercises.map((e) => ({ ...e, source: 'guess' as const })),
    };
    const { element, text } = await render(undefined, {
      ...ROUTINES,
      routines: [ROUTINES.routines[1], guessed],
    });

    expect(text('.to-confirm')).toEqual([
      '1 exercise to check: its muscles are guessed. Check them →',
    ]);
    expect(element.querySelector('.to-confirm a')!.getAttribute('href')).toBe('/exercises');
  });

  describe('without a routine', () => {
    const recent = [
      { ...ROUTINES.routines[1], title: '', folder_id: null, updated_at: '2026-12-14T12:00:00Z' },
      { ...ROUTINES.routines[2], title: '', folder_id: null, updated_at: '2026-12-16T12:00:00Z' },
    ];

    it('shows the last week of training the same way, and why', async () => {
      const { element, text } = await render(undefined, { ...ROUTINES, routines: [], recent });

      expect(text('h1')).toEqual(['What do your last workouts target?']);
      expect(text('.intro .callout')[0]).toContain('no routine saved in Hevy yet');
      expect(text('.cards strong')).toEqual(['Mon, Dec 14', 'Wed, Dec 16']);
      expect(text('app-program-table tbody tr')[1]).toBe('quadriceps 5 5.0 / 4 ✓');
      // Seven days are seven days: there is nothing to set.
      expect(element.querySelector('.stepper, .cards input')).toBeNull();
    });

    it('offers to give the permission to read them', async () => {
      const { element, text } = await render(undefined, {
        ...ROUTINES,
        routines: [],
        routines_allowed: false,
        recent,
      });

      expect(text('.intro .callout')[0]).toContain('one more permission from Hevy');
      expect(element.querySelector('.intro .callout a')!.getAttribute('href')).toBe('auth/login');
      expect(text('.cards strong').length).toBe(2);
    });

    it('sends a new user to the example', async () => {
      const { element, text } = await render(undefined, { ...ROUTINES, routines: [] });

      expect(text('.intro .callout')[0]).toContain('Nothing to analyse yet');
      expect(element.querySelector('.intro .callout a')!.getAttribute('href')).toBe('/demo');
      expect(element.querySelector('.card')).toBeNull();
    });
  });
});
