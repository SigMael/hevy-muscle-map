import { TestBed } from '@angular/core/testing';

import { I18n } from './i18n';

describe('I18n', () => {
  it('fills parameters and switches language', () => {
    const i18n = TestBed.inject(I18n);
    i18n.lang.set('en');

    expect(i18n.t('routines.sets', { n: 12 })).toBe('12 sets');
    expect(i18n.hevyGroup('upper_back')).toBe('Upper back');

    i18n.toggle();

    expect(i18n.t('routines.sets', { n: 12 })).toBe('12 séries');
    expect(i18n.hevyGroup('upper_back')).toBe('Haut du dos');
    expect(i18n.number(8.25)).toBe('8,3');
  });

  it('agrees words with the number, as each language counts', () => {
    const i18n = TestBed.inject(I18n);
    i18n.lang.set('en');

    expect(i18n.t('routines.sets', { n: 1 })).toBe('1 set');
    expect(i18n.t('routines.sets', { n: 0 })).toBe('0 sets');

    i18n.lang.set('fr');

    expect(i18n.t('routines.sets', { n: 1 })).toBe('1 série');
    expect(i18n.t('routines.sets', { n: 0 })).toBe('0 série');
    expect(i18n.t('verdict.short', { n: '1,5' })).toContain('1,5 série de plus');
  });

  it('shows whole sets, and says when there is less than one', () => {
    const i18n = TestBed.inject(I18n);

    expect([0, 0.25, 0.5, 8.4, 12.5].map((sets) => i18n.sets(sets))).toEqual([
      '0',
      '<1',
      '1',
      '8',
      '13',
    ]);
  });
});
