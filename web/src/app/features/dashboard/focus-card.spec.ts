import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18n } from '../../core/i18n';
import { MuscleLine } from '../../core/models';
import { FocusCard } from './focus-card';

function muscle(id: string, setsPerWeek: number): MuscleLine {
  return {
    id,
    name: id,
    name_fr: id,
    region: 'shoulders',
    hevy_group: 'shoulders',
    sets_per_week: setsPerWeek,
    estimated_share: 0,
  };
}

describe('FocusCard', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.inject(I18n).lang.set('en');
  });
  afterEach(() => localStorage.clear());

  async function render(muscles: MuscleLine[]) {
    const fixture = TestBed.createComponent(FocusCard);
    fixture.componentRef.setInput('muscles', muscles);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const press = async (label: string) => {
      const button = [...element.querySelectorAll('button')].find(
        (b) => b.textContent!.trim() === label,
      )!;
      button.click();
      await fixture.whenStable();
      return button;
    };
    return { element, press };
  }

  it('lets the user pick up to three muscles, and remembers them', async () => {
    const { element, press } = await render([
      muscle('a', 6.4),
      muscle('b', 12),
      muscle('c', 1),
      muscle('d', 2),
    ]);

    await press('Choose my muscles');
    for (const id of ['a', 'b', 'c']) await press(id);
    const fourth = [...element.querySelectorAll<HTMLButtonElement>('.segment')][3];
    expect(fourth.disabled).toBe(true);
    await press('Done');

    expect(
      [...element.querySelectorAll('.detail')].map((d) =>
        d.textContent!.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual([
      'About 4 more sets a week to reach 10',
      'Target of 10 sets a week reached',
      'About 9 more sets a week to reach 10',
    ]);
    expect(element.querySelector('.rest')!.textContent).toContain('under 4 sets a week');
    expect([...element.querySelectorAll('.rest a')].map((a) => a.textContent!.trim())).toEqual([
      'd',
    ]);
    expect(JSON.parse(localStorage.getItem('muscle-map.focus')!)).toEqual(['a', 'b', 'c']);
  });

  it('forgets a muscle that left the list, so it does not take a place', async () => {
    localStorage.setItem('muscle-map.focus', '["gone","a","b"]');
    const { press } = await render([muscle('a', 5), muscle('b', 5), muscle('c', 5)]);

    await press('Change');
    await press('c');

    expect(JSON.parse(localStorage.getItem('muscle-map.focus')!)).toEqual(['a', 'b', 'c']);
  });
});
