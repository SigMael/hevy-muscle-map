import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AdvancedMode } from '../../core/advanced';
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
  base('mid_back', 'Mid back', 'back'),
  base('neck', 'Neck', 'neck'),
];

const CATALOG: MuscleInfo[] = [
  {
    ...base('teres_major', 'Teres major', 'back'),
    origin: 'added',
    why: 'Width at the top of the back.',
  },
  { ...base('mid_traps_rhomboids', 'Mid traps', 'back'), origin: 'part', part_of: 'mid_back' },
  { ...base('lower_traps', 'Lower traps', 'back'), origin: 'part', part_of: 'mid_back' },
];

describe('CustomizePage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
      ],
    });
    TestBed.inject(I18n).lang.set('en');
    // The test DOM does not scroll; the panel scrolls into view on a phone.
    Element.prototype.scrollIntoView ??= () => undefined;
    TestBed.inject(AdvancedMode).set(true);
  });

  afterEach(() => localStorage.clear());

  async function render(setup: MuscleSetup = EMPTY_SETUP) {
    const fixture = TestBed.createComponent(CustomizePage);
    TestBed.tick();
    TestBed.inject(HttpTestingController)
      .expectOne('api/my-muscles')
      .flush({ base: BASE, catalog: CATALOG, setup });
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
    expect(rows(element)).toEqual(['Front arm · Merged', 'Wings · Renamed', 'Mid back']);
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

    expect(rows(element)).toEqual(['Brachialis', 'Lats', 'Mid back', 'Neck']);
    expect(element.querySelector('.toast')!.textContent).toContain('Biceps hidden');

    button(element, 'Undo').click();
    const undone = http.expectOne({ method: 'PUT', url: 'api/my-muscles' });
    expect(undone.request.body.hidden).toEqual([]);
    undone.flush(null, { status: 204, statusText: 'No Content' });
    await fixture.whenStable();

    expect(rows(element)).toEqual(['Biceps', 'Brachialis', 'Lats', 'Mid back', 'Neck']);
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

    expect(rows(element)).toEqual(['Biceps', 'Brachialis', 'Lats', 'Mid back', 'Neck']);
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('adds a muscle chosen from the anatomy, after showing it', async () => {
    const fixture = await render();
    const element: HTMLElement = fixture.nativeElement;
    const http = TestBed.inject(HttpTestingController);

    button(element, 'Add or detail muscles').click();
    await fixture.whenStable();
    const options = [...element.querySelectorAll('.options strong')].map((o) => o.textContent);
    expect(options).toEqual(['Teres major', 'Mid back']);
    (element.querySelector('.options button') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(element.querySelector('.choice-name')!.textContent).toContain('Teres major');
    button(element, 'Add to my list').click();
    const saved = http.expectOne({ method: 'PUT', url: 'api/my-muscles' });
    expect(saved.request.body.added).toEqual(['teres_major']);
    saved.flush(null, { status: 204, statusText: 'No Content' });
    await fixture.whenStable();

    expect(rows(element)).toContain('Teres major · Added');
    // The new muscle is shown, with why it is worth following.
    expect(element.querySelector('.panel h2')!.textContent).toBe('Teres major');
    expect(element.querySelector('.why')!.textContent).toContain('Width');
  });

  it('details a muscle into its anatomical parts', async () => {
    const fixture = await render();
    const element: HTMLElement = fixture.nativeElement;

    button(element, 'Mid back').click();
    await fixture.whenStable();
    button(element, 'Detail').click();
    await fixture.whenStable();
    expect(element.querySelector('.choice-parts')!.textContent).toContain('Lower traps');
    button(element, 'Detail it').click();
    const saved = TestBed.inject(HttpTestingController).expectOne({
      method: 'PUT',
      url: 'api/my-muscles',
    });
    expect(saved.request.body.splits).toEqual(['mid_back']);
    saved.flush(null, { status: 204, statusText: 'No Content' });
    await fixture.whenStable();

    expect(rows(element)).toEqual([
      'Biceps',
      'Brachialis',
      'Lats',
      'Mid traps · Part',
      'Lower traps · Part',
      'Neck',
    ]);
  });

  it('offers the advanced mode when it is off, and leaves it', async () => {
    TestBed.inject(AdvancedMode).set(false);
    const fixture = await render();
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('app-advanced-invite')).not.toBeNull();
    expect(element.querySelector('.work')).toBeNull();
    button(element, 'Turn on advanced mode').click();
    await fixture.whenStable();

    expect(TestBed.inject(AdvancedMode).on(false)).toBe(true);
    expect(element.querySelector('.work')).not.toBeNull();
    expect(element.querySelector('.mode')!.textContent).toContain('Advanced mode on');
  });
});
