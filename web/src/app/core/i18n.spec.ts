import { TestBed } from '@angular/core/testing';

import { I18n } from './i18n';

describe('I18n', () => {
  it('fills parameters and switches language', () => {
    const i18n = TestBed.inject(I18n);
    i18n.lang.set('en');

    expect(i18n.t('reco.sets', { n: 12 })).toBe('12 sets/week');
    expect(i18n.hevyGroup('upper_back')).toBe('Upper back');

    i18n.toggle();

    expect(i18n.t('reco.sets', { n: 12 })).toBe('12 séries/sem.');
    expect(i18n.hevyGroup('upper_back')).toBe('Haut du dos');
    expect(i18n.number(8.25)).toBe('8,3');
  });
});
