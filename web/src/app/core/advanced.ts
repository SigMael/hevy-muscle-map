import { Injectable, signal } from '@angular/core';

const KEY = 'muscle-map.advanced';

/**
 * The advanced mode: the user's own muscle list ("My muscles") and changes to Hevy's
 * built-in exercises. Most lifters do not need it, so it is off until they turn it on, and
 * remembered in this browser. The demo shows everything. Turning it off only hides the
 * tools: the user's list keeps counting.
 */
@Injectable({ providedIn: 'root' })
export class AdvancedMode {
  private readonly chosen = signal(read());

  /** Whether the advanced tools show on a page: chosen by the user, or on demo data. */
  on(demo: boolean): boolean {
    return demo || this.chosen();
  }

  set(on: boolean): void {
    this.chosen.set(on);
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off');
    } catch {
      // Private browsing may refuse storage: the choice lasts for this visit.
    }
  }
}

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}
