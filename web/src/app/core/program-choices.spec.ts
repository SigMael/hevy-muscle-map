import { TestBed } from '@angular/core/testing';

import { ProgramChoices } from './program-choices';

describe('ProgramChoices', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  const choices = () => {
    TestBed.resetTestingModule();
    return TestBed.inject(ProgramChoices);
  };

  it('are found again on the next visit, but not those of the demo', () => {
    const first = choices();
    first.pickFolder(null, false);
    first.setDays(null, 9, false);
    first.toggle('Arms', false);
    first.pickFolder(3, true);

    const next = choices();
    expect(next.folder(false)).toBeNull();
    expect(next.daysOf(null, false)).toBe(9);
    expect(next.isIn('Arms', false)).toBe(false);
    expect(next.folder(true)).toBeUndefined();
  });

  it('keep the cycles saved before the rest was', () => {
    localStorage.setItem('muscle-map.cycles', '{"2":8,"3":"x"}');
    expect(choices().daysOf(2, false)).toBe(8);
    expect(choices().daysOf(3, false)).toBeUndefined();
  });

  it('survive a damaged storage, and go with the account', () => {
    localStorage.setItem('muscle-map.program', 'null');
    const kept = choices();
    kept.setDays(1, 5, false);
    kept.forget();
    expect(kept.daysOf(1, false)).toBeUndefined();
    expect(localStorage.length).toBe(0);
  });
});
