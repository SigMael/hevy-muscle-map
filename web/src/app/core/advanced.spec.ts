import { TestBed } from '@angular/core/testing';

import { AdvancedMode } from './advanced';

describe('AdvancedMode', () => {
  afterEach(() => localStorage.clear());

  it('is off until turned on, except on demo data', () => {
    const mode = TestBed.inject(AdvancedMode);

    expect(mode.on(false)).toBe(false);
    expect(mode.on(true)).toBe(true);
  });

  it('is remembered in this browser', () => {
    TestBed.inject(AdvancedMode).set(true);
    expect(localStorage.getItem('muscle-map.advanced')).toBe('on');

    TestBed.resetTestingModule();
    expect(TestBed.inject(AdvancedMode).on(false)).toBe(true);
  });
});
