import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { I18n } from '../core/i18n';
import { MuscleInfo } from '../core/models';
import { MuscleEditor } from './muscle-editor';

const MUSCLES: MuscleInfo[] = [
  {
    id: 'biceps_brachii',
    name: 'Biceps brachii',
    name_fr: 'Biceps',
    region: 'arms',
    hevy_group: 'biceps',
  },
  {
    id: 'brachialis',
    name: 'Brachialis',
    name_fr: 'Brachial',
    region: 'arms',
    hevy_group: 'biceps',
  },
  { id: 'lats', name: 'Lats', name_fr: 'Grand dorsal', region: 'back', hevy_group: 'lats' },
];

describe('MuscleEditor', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(I18n).lang.set('en');
  });

  async function render(initial: Record<string, number>, readOnly = false) {
    const fixture = TestBed.createComponent(MuscleEditor);
    fixture.componentRef.setInput('templateId', 'custom-1');
    fixture.componentRef.setInput('exerciseTitle', 'My curl');
    fixture.componentRef.setInput('muscles', MUSCLES);
    fixture.componentRef.setInput('initial', initial);
    fixture.componentRef.setInput('readOnly', readOnly);
    await fixture.whenStable();
    return fixture;
  }

  const rows = (element: HTMLElement) =>
    [...element.querySelectorAll('li:not(.empty)')].map((li) => [
      li.querySelector('.name')!.textContent!.trim(),
      li.querySelectorAll('.dots button.on').length,
    ]);

  it('starts from the current muscles, heaviest first, snapped to the nearest level', async () => {
    const fixture = await render({ brachialis: 0.375, biceps_brachii: 1 });

    expect(rows(fixture.nativeElement)).toEqual([
      ['Biceps brachii', 4],
      ['Brachialis', 2],
    ]);
  });

  it('saves the chosen muscles and weights as the exercise’s correction', async () => {
    const fixture = await render({ biceps_brachii: 1 });
    const element: HTMLElement = fixture.nativeElement;
    const saved: unknown[] = [];
    fixture.componentInstance.saved.subscribe(() => saved.push(true));

    const picker = element.querySelector<HTMLSelectElement>('.add select')!;
    picker.value = 'brachialis';
    picker.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    // Four dots: the added muscle does most of the work.
    element
      .querySelectorAll('li')[1]
      .querySelectorAll<HTMLButtonElement>('.dots button')[3]
      .click();
    await fixture.whenStable();
    element.querySelector<HTMLButtonElement>('.remove')!.click();
    await fixture.whenStable();
    element.querySelector<HTMLButtonElement>('.primary')!.click();

    const request = TestBed.inject(HttpTestingController).expectOne('api/corrections/custom-1');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ muscles: { brachialis: 1 } });
    request.flush(null, { status: 204, statusText: 'No Content' });
    expect(saved).toEqual([true]);
  });

  it('cannot save without a muscle, nor on demo data', async () => {
    const empty = await render({});
    expect(empty.nativeElement.querySelector('.primary').disabled).toBe(true);
    expect(empty.nativeElement.textContent).toContain('Add at least one muscle.');

    const demo = await render({ lats: 1 }, true);
    expect(demo.nativeElement.querySelector('.primary').disabled).toBe(true);
    expect(demo.nativeElement.textContent).toContain('Demo data: nothing is saved.');
  });
});
