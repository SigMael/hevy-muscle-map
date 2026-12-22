import { Injectable, inject, signal } from '@angular/core';

import { Api } from './api';
import { DEFAULT_GOALS, Goals } from './goals';

/** Where priorities were kept before goals: in this browser, as a list of muscles. */
const FORMER_KEY = 'muscle-map.focus';
/** What the demo's year of training has been pushing, and what it leaves for later. */
const DEMO_GOALS: Goals = {
  ...DEFAULT_GOALS,
  muscles: {
    delt_side: 'priority',
    chest_clavicular: 'priority',
    hamstrings: 'priority',
    traps_upper: 'low',
    obliques: 'low',
    adductors: 'low',
  },
};

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

/**
 * The user's goals, saved with their account. They come with each page's data; a change made
 * here wins over what a page read before it. The demo has its own, never saved.
 */
@Injectable({ providedIn: 'root' })
export class GoalsStore {
  private readonly api = inject(Api);
  private readonly changed = signal<Goals | null>(null);
  private readonly demo = signal(DEMO_GOALS);
  private readonly former = formerPriorities();
  /** The latest change, to send once the one on its way has arrived. */
  private waiting: Goals | null = null;

  readonly state = signal<SaveState>('idle');

  /** The goals to go by, given those that came with the page's data. */
  of(demo: boolean, read: Goals | null | undefined): Goals {
    if (demo) return this.demo();
    return this.changed() ?? read ?? this.former ?? DEFAULT_GOALS;
  }

  set(goals: Goals, demo: boolean): void {
    if (demo) {
      this.demo.set(goals);
      return;
    }
    this.changed.set(goals);
    this.waiting = goals;
    if (this.state() !== 'saving') this.send();
  }

  /** Once the user's data is deleted. */
  forget(): void {
    this.changed.set(null);
    this.waiting = null;
    this.state.set('idle');
  }

  /** One request at a time: they cannot arrive in another order than they were made. */
  private send(): void {
    const goals = this.waiting;
    if (!goals) return;
    this.waiting = null;
    this.state.set('saving');
    this.api.saveGoals(goals).subscribe({
      next: () => {
        forgetFormerPriorities();
        this.state.set('saved');
        this.send();
      },
      error: () => {
        this.state.set('failed');
        this.send();
      },
    });
  }
}

function formerPriorities(): Goals | null {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(FORMER_KEY) ?? '[]');
    if (!Array.isArray(ids) || ids.length === 0) return null;
    return {
      ...DEFAULT_GOALS,
      muscles: Object.fromEntries(ids.map((id) => [String(id), 'priority'])),
    };
  } catch {
    return null;
  }
}

function forgetFormerPriorities(): void {
  try {
    localStorage.removeItem(FORMER_KEY);
  } catch {
    // Without storage there was nothing to forget.
  }
}
