import { Injectable, effect, signal } from '@angular/core';

const KEY = 'muscle-map.weeks';
const OPTIONS = [1, 2, 4] as const;
/** Long enough for a few cycles, short enough to be those of the current program. */
const DEFAULT_WEEKS = 4;

/**
 * The period the workouts done are looked at over: the current training, a month at most. Kept
 * for the rest of the visit, so coming back to the page or reloading it shows the same one.
 */
@Injectable({ providedIn: 'root' })
export class Period {
  readonly options = OPTIONS;
  readonly weeks = signal<number>(read());

  private readonly remember = effect(() => {
    const weeks = String(this.weeks());
    try {
      sessionStorage.setItem(KEY, weeks);
    } catch {
      // Private browsing may refuse storage: the period lasts until the page reloads.
    }
  });
}

function read(): number {
  try {
    const weeks = Number(sessionStorage.getItem(KEY));
    return (OPTIONS as readonly number[]).includes(weeks) ? weeks : DEFAULT_WEEKS;
  } catch {
    return DEFAULT_WEEKS;
  }
}
