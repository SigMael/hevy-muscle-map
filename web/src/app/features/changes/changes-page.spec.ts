import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { MuscleLine, MuscleWeights, Routines } from '../../core/models';
import { ChangesPage } from './changes-page';

const muscle = (id: string): MuscleLine => ({
  id,
  name: id,
  name_fr: id,
  region: 'legs',
  hevy_group: id,
  sets_per_week: 0,
  estimated_share: 0,
});
const exercise = (title: string, working_sets: number, muscles: MuscleWeights) => ({
  template_id: title,
  title,
  working_sets,
  source: 'curated' as const,
  muscles,
});
/** Plenty for the quads, not enough for the hamstrings, nothing for the glute medius. */
const ROUTINES: Routines = {
  averaged_weeks: 12,
  workouts_per_week: 1,
  muscles: [muscle('quadriceps'), muscle('hamstrings'), muscle('glute_med')],
  folders: [],
  routines: [
    {
      id: 'legs',
      title: 'Legs',
      folder_id: null,
      updated_at: null,
      exercises: [
        exercise('Squat', 5, { quadriceps: 1 }),
        exercise('Leg Extension', 4, { quadriceps: 1 }),
        exercise('Leg Curl', 2, { hamstrings: 1 }),
      ],
    },
  ],
  routines_allowed: true,
  recent: [],
};
const LIBRARY = {
  weeks: 52,
  averaged_weeks: 52,
  muscles: ROUTINES.muscles,
  exercises: [{ ...exercise('Hip Abduction', 0, { glute_med: 1 }), custom: false, common: true }],
};

describe('ChangesPage', () => {
  async function render(routines = ROUTINES) {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(I18n).lang.set('en');
    const fixture = TestBed.createComponent(ChangesPage);
    TestBed.tick();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('api/routines').flush(routines);
    http.expectOne('api/exercises?weeks=52').flush(LIBRARY);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const text = (selector: string) =>
      [...element.querySelectorAll(selector)].map((e) =>
        e.textContent!.replace(/\s+/g, ' ').trim(),
      );
    const tick = async (index: number) => {
      element.querySelectorAll<HTMLInputElement>('.change input')[index].click();
      await fixture.whenStable();
    };
    return { element, text, tick };
  }

  it('shows what each change does, and what they do together', async () => {
    const { text } = await render();

    // A new exercise is proposed, not taken for granted.
    expect(text('.change label strong')).toEqual(['hamstrings', 'glute_med']);
    expect(text('.cost')).toEqual(['same length', '+4 sets in all']);
    expect(text('.change.left-out label strong')).toEqual(['glute_med']);
    expect(text('.change:first-child .moves li')).toEqual([
      '+2 Leg Curl',
      '−1 Squat',
      '−1 Leg Extension',
    ]);
    expect(text('.spared')).toEqual([
      'The sets removed come from a muscle that has plenty: quadriceps goes from 9 to 7 sets per week, for a goal of 4.',
    ]);
    // The thighs were 4.5 times more trained in front.
    expect(text('.summary dd')).toEqual(['1 → 2', '11 → 11', '4.5 → 1.8×']);
    expect(text('.pills li')).toEqual(['glute_med 0 / 4']);
  });

  it('works everything out again when a change is kept or left', async () => {
    const { text, tick } = await render();

    await tick(1);
    expect(text('.summary dd').slice(0, 2)).toEqual(['1 → 3', '11 → 15']);
    expect(text('.edits li')).toContain('Hip Abduction new → 4');

    await tick(1);
    await tick(0);
    expect(text('.summary dd').slice(0, 2)).toEqual(['1 → 1', '11 → 11']);
    expect(text('.edits')[0]).toContain('Keep at least one change');
  });

  it('has nothing to change in workouts already done', async () => {
    const { element, text } = await render({
      ...ROUTINES,
      routines: [],
      recent: ROUTINES.routines,
    });

    expect(text('.intro p')[0]).toContain('Save your program as routines in Hevy first');
    expect(element.querySelector('.change')).toBeNull();
  });
});
