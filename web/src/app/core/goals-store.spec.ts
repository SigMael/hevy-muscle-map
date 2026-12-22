import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { DEFAULT_GOALS, withTarget } from './goals';
import { GoalsStore } from './goals-store';

const goals = (priority: number) => withTarget(DEFAULT_GOALS, 'priority', priority);

describe('GoalsStore', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.clear();
  });

  it('goes by what came with the page until the user changes it', () => {
    const store = TestBed.inject(GoalsStore);
    expect(store.of(false, null)).toEqual(DEFAULT_GOALS);
    expect(store.of(false, goals(12))).toEqual(goals(12));

    store.set(goals(14), false);

    expect(store.of(false, goals(12))).toEqual(goals(14));
    TestBed.inject(HttpTestingController).expectOne('api/goals').flush(null);
    expect(store.state()).toBe('saved');
  });

  it('saves one change at a time, then only the last of those made meanwhile', () => {
    const store = TestBed.inject(GoalsStore);
    const http = TestBed.inject(HttpTestingController);

    for (const sets of [11, 12, 13]) store.set(goals(sets), false);

    const first = http.expectOne('api/goals');
    expect(first.request.body).toEqual(goals(11));
    first.flush(null);
    const last = http.expectOne('api/goals');
    expect(last.request.body).toEqual(goals(13));
    last.flush(null, { status: 500, statusText: 'down' });
    expect(store.state()).toBe('failed');
    expect(store.of(false, null)).toEqual(goals(13));
  });

  it('starts from the priorities this browser kept before, until goals are saved', () => {
    localStorage.setItem('muscle-map.focus', '["lats"]');
    const store = TestBed.inject(GoalsStore);
    expect(store.of(false, null).muscles).toEqual({ lats: 'priority' });
    expect(store.of(false, goals(12)).muscles).toEqual({});

    store.set(store.of(false, null), false);
    TestBed.inject(HttpTestingController).expectOne('api/goals').flush(null);

    expect(localStorage.getItem('muscle-map.focus')).toBeNull();
  });

  it('never saves the demo’s', () => {
    const store = TestBed.inject(GoalsStore);
    store.set(goals(15), true);

    expect(store.of(true, null)).toEqual(goals(15));
    expect(store.of(false, null)).toEqual(DEFAULT_GOALS);
  });
});
