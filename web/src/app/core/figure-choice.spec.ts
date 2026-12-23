import { TestBed } from '@angular/core/testing';

import { FigureChoice } from './figure-choice';

describe('FigureChoice', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('remembers the body picked', () => {
    const choice = TestBed.inject(FigureChoice);
    expect(choice.figure()).toBe('male');

    choice.figure.set('female');
    TestBed.tick();
    TestBed.resetTestingModule();

    expect(TestBed.inject(FigureChoice).figure()).toBe('female');
  });

  it('ignores what it does not know', () => {
    localStorage.setItem('muscle-map.figure', 'robot');

    expect(TestBed.inject(FigureChoice).figure()).toBe('male');
  });
});
