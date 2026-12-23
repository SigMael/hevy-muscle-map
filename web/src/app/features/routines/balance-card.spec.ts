import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { DEFAULT_GOALS } from '../../core/goals';
import { I18n } from '../../core/i18n';
import { MuscleLine } from '../../core/models';
import { BalanceCard } from './balance-card';

const line = (id: string, setsPerWeek: number): MuscleLine => ({
  id,
  name: id,
  name_fr: id,
  region: 'arms',
  hevy_group: id,
  sets_per_week: setsPerWeek,
  estimated_share: 0,
});

describe('BalanceCard', () => {
  async function render(sets: Record<string, number>) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.inject(I18n).lang.set('en');
    const fixture = TestBed.createComponent(BalanceCard);
    fixture.componentRef.setInput(
      'muscles',
      Object.entries(sets).map(([id, n]) => line(id, n)),
    );
    fixture.componentRef.setInput('goals', DEFAULT_GOALS);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    return (selector: string) =>
      [...element.querySelectorAll(selector)].map((e) =>
        e.textContent!.replace(/\s+/g, ' ').trim(),
      );
  }

  it('shows what is uneven, and only names what is even', async () => {
    const text = await render({
      delt_front: 16,
      delt_rear: 8,
      biceps_brachii: 6,
      triceps_long: 8,
      quadriceps: 10,
      hamstrings: 9,
    });

    expect(text('h2')).toEqual(['Antagonists: 1 gap to fix']);
    expect(text(':scope > ul .verdict')).toEqual(['2.0× more for the front']);
    expect(text('summary')).toEqual(['Balanced: Biceps / triceps · Front / rear thighs']);
  });

  it('does not call balanced what leans to one side', async () => {
    const text = await render({ delt_front: 6, delt_rear: 10 });

    expect(text('h2')).toEqual(['Antagonists: nothing to fix']);
    expect(text('.verdict')).toEqual(['1.7× more for the rear']);
    expect(text('summary')).toEqual(['How it is judged']);
  });

  it('says so when everything is even', async () => {
    const text = await render({ delt_front: 8, delt_rear: 7 });
    expect(text('h2')).toEqual(['Antagonists: balanced']);
  });
});
