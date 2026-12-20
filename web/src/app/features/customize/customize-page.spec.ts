import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { EMPTY_SETUP, MuscleInfo, MuscleSetup } from '../../core/models';
import { CustomizePage } from './customize-page';

function base(id: string, name: string, region: MuscleInfo['region']): MuscleInfo {
  return { id, name, name_fr: name, region, hevy_group: 'other', origin: 'referential' };
}

const BASE: MuscleInfo[] = [
  base('biceps_brachii', 'Biceps', 'arms'),
  base('brachialis', 'Brachialis', 'arms'),
  base('lats', 'Lats', 'back'),
  base('neck', 'Neck', 'neck'),
];

describe('CustomizePage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(I18n).lang.set('en');
    // The test DOM does not scroll; the panel scrolls into view on a phone.
    Element.prototype.scrollIntoView ??= () => undefined;
  });

  async function render(setup: MuscleSetup = EMPTY_SETUP) {
    const fixture = TestBed.createComponent(CustomizePage);
    TestBed.tick();
    TestBed.inject(HttpTestingController).expectOne('api/my-muscles').flush({ base: BASE, setup });
    await fixture.whenStable();
    return fixture;
  }

  /** The listed muscles, with their badge when they are the user's own. */
  function rows(element: HTMLElement): string[] {
    return [...element.querySelectorAll('.list li:not(.hidden-row) button')].map((b) =>
      [b.querySelector('.label'), b.querySelector('.badge')]
        .filter((e) => e !== null)
        .map((e) => e.textContent!.trim())
        .join(' · '),
    );
  }

  function button(element: HTMLElement, label: string): HTMLButtonElement {
    const found = [...element.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent!.trim() === label,
    );
    if (!found) throw new Error(`no “${label}” button`);
    return found;
  }

  it('lists the user’s muscles by region, saying which are their own', async () => {
    const fixture = await render({
      ...EMPTY_SETUP,
      merges: [{ id: 'front-arm', name: 'Front arm', muscles: ['biceps_brachii', 'brachialis'] }],
      names: { lats: 'Wings' },
      hidden: ['neck'],
    });
    const element: HTMLElement = fixture.nativeElement;

    expect([...element.querySelectorAll('h3')].map((h) => h.textContent!.trim())).toEqual([
      'Arms',
      'Back',
      'Hidden',
    ]);
    expect(rows(element)).toEqual(['Front arm · Merged', 'Wings · Renamed']);
    expect(element.querySelector('.hidden-row .label')!.textContent).toBe('Neck');
  });

  it('hides a muscle at once and lets the change be undone', async () => {
    const fixture = await render();
    const element: HTMLElement = fixture.nativeElement;
    const http = TestBed.inject(HttpTestingController);

    button(element, 'Biceps').click();
    await fixture.whenStable();
    button(element, 'Hide').click();
    const saved = http.expectOne({ method: 'PUT', url: 'api/my-muscles' });
    expect(saved.request.body.hidden).toEqual(['biceps_brachii']);
    saved.flush(null, { status: 204, statusText: 'No Content' });
    await fixture.whenStable();

    expect(rows(element)).toEqual(['Brachialis', 'Lats', 'Neck']);
    expect(element.querySelector('.toast')!.textContent).toContain('Biceps hidden');

    button(element, 'Undo').click();
    const undone = http.expectOne({ method: 'PUT', url: 'api/my-muscles' });
    expect(undone.request.body.hidden).toEqual([]);
    undone.flush(null, { status: 204, statusText: 'No Content' });
    await fixture.whenStable();

    expect(rows(element)).toEqual(['Biceps', 'Brachialis', 'Lats', 'Neck']);
    expect(element.querySelector('.toast')).toBeNull();
  });

  it('puts the list back as it was when saving fails', async () => {
    const fixture = await render();
    const element: HTMLElement = fixture.nativeElement;

    button(element, 'Lats').click();
    await fixture.whenStable();
    button(element, 'Hide').click();
    TestBed.inject(HttpTestingController)
      .expectOne({ method: 'PUT', url: 'api/my-muscles' })
      .flush({ error: 'boom' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(rows(element)).toEqual(['Biceps', 'Brachialis', 'Lats', 'Neck']);
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
  });
});
