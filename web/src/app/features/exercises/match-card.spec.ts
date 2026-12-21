import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { I18n } from '../../core/i18n';
import { CustomExercise, LibraryExercise, MuscleInfo } from '../../core/models';
import { MatchCard } from './match-card';

const muscle = (id: string): MuscleInfo => ({
  id,
  name: id,
  name_fr: id,
  region: 'arms',
  hevy_group: 'biceps',
});

const builtIn = (id: string, title: string, muscles: Record<string, number>): LibraryExercise => ({
  template_id: id,
  title,
  custom: false,
  source: 'curated',
  muscles,
  working_sets: 0,
});

describe('MatchCard', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(I18n).lang.set('en');
  });

  function render(exercise: Partial<CustomExercise>) {
    const fixture = TestBed.createComponent(MatchCard);
    fixture.componentRef.setInput('exercise', {
      template_id: 'custom-1',
      title: 'Cable curl with cuff',
      working_sets: 40,
      correction: null,
      source: 'guess',
      muscles: { biceps_brachii: 1 },
      suggestions: [
        { template_id: 'CABLE_CURL', title: 'Bicep Curl (Cable)', confidence: 'medium' },
        { template_id: 'HAMMER', title: 'Hammer Curl (Cable)', confidence: 'low' },
      ],
      ...exercise,
    });
    fixture.componentRef.setInput('referential', [muscle('biceps_brachii'), muscle('brachialis')]);
    fixture.componentRef.setInput('builtIns', [
      builtIn('CABLE_CURL', 'Bicep Curl (Cable)', { biceps_brachii: 1, brachialis: 0.75 }),
      builtIn('HAMMER', 'Hammer Curl (Cable)', { brachialis: 1, biceps_brachii: 0.5 }),
      builtIn('REVERSE', 'Reverse Curl (Cable)', { brachialis: 1 }),
    ]);
    fixture.detectChanges();
    return fixture;
  }

  const chips = (element: HTMLElement, selector: string) =>
    [...element.querySelectorAll(`${selector} .chip`)].map((c) => c.textContent!.trim());

  it('ticks a likely suggestion and shows what it would count for', () => {
    const element: HTMLElement = render({ source: 'groups' }).nativeElement;

    const checked = element.querySelector<HTMLInputElement>('input[type=radio]:checked');
    expect(checked?.closest('label')?.textContent).toContain('Bicep Curl (Cable)');
    expect(chips(element, '.preview')).toEqual(['biceps_brachii', 'brachialis']);
  });

  it('waits for a choice when the best suggestion is weak', () => {
    const element: HTMLElement = render({
      suggestions: [{ template_id: 'HAMMER', title: 'Hammer Curl (Cable)', confidence: 'low' }],
    }).nativeElement;

    expect(element.querySelector('input[type=radio]:checked')).toBeNull();
    expect(element.querySelector<HTMLButtonElement>('.primary')!.disabled).toBe(true);
  });

  it('previews only a choice that changes the count, and saves the one confirmed', () => {
    const fixture = render({});
    const element: HTMLElement = fixture.nativeElement;
    const search = element.querySelector<HTMLInputElement>('input[type=search]')!;
    search.value = 'reverse';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(element.querySelector('.preview')).toBeNull();
    element.querySelector<HTMLButtonElement>('.results button')!.click();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('.primary')!.click();

    const request = TestBed.inject(HttpTestingController).expectOne('api/corrections/custom-1');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ same_as: 'REVERSE' });
    expect(chips(element, '.preview')).toEqual(['brachialis']);
  });

  it('says when the match could not be saved, and lets the user try again', () => {
    const fixture = render({});
    const element: HTMLElement = fixture.nativeElement;
    const confirm = element.querySelector<HTMLButtonElement>('.primary')!;

    confirm.click();
    TestBed.inject(HttpTestingController)
      .expectOne('api/corrections/custom-1')
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    fixture.detectChanges();

    expect(element.querySelector('[role=alert]')!.textContent).toBe('Could not save. Try again.');
    expect(confirm.disabled).toBe(false);
  });
});
