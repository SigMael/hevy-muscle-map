import { Injectable, effect, signal } from '@angular/core';

const KEY = 'muscle-map.weeks';
const OPTIONS = [4, 12, 26, 52] as const;
/** Long enough for a few cycles, short enough to be those of the current program. */
const DEFAULT_WEEKS = 4;

/**
 * The period every page looks at, kept when moving between pages and for the rest of the
 * visit, so a reload or a muscle page opened from its address shows the same period.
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
