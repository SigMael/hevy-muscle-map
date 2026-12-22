import { Injectable, signal } from '@angular/core';

const KEY = 'muscle-map.focus';
/** Nobody brings up everything at once. */
export const FOCUS_LIMIT = 3;
/** What the demo's year of training has been pushing. */
const DEMO_FOCUS = ['delt_side', 'chest_clavicular', 'hamstrings'];

/**
 * The few muscles the user wants to bring up: they aim for more sets than the others.
 * Remembered in this browser; the demo has its own, never saved.
 */
@Injectable({ providedIn: 'root' })
export class Focus {
  private readonly chosen = signal<string[]>(read());
  private readonly demoChosen = signal<string[]>(DEMO_FOCUS);

  /** The muscles chosen, by id, in the order they were. */
  of(demo: boolean): string[] {
    return demo ? this.demoChosen() : this.chosen();
  }

  /**
   * Adds or removes a muscle; past the limit, adding does nothing. Those no longer in the
   * user's list (`listed`) are dropped, so that they do not fill the limit unseen.
   */
  toggle(muscleId: string, listed: { id: string }[], demo: boolean): void {
    const current = this.of(demo).filter((id) => listed.some((m) => m.id === id));
    const next = current.includes(muscleId)
      ? current.filter((id) => id !== muscleId)
      : [...current, muscleId].slice(0, FOCUS_LIMIT);
    this.set(next, demo);
  }

  private set(ids: string[], demo: boolean): void {
    if (demo) {
      this.demoChosen.set(ids);
      return;
    }
    this.chosen.set(ids);
    try {
      localStorage.setItem(KEY, JSON.stringify(ids));
    } catch {
      // Private browsing may refuse storage: the choice lasts for this visit.
    }
  }
}

function read(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(ids)
      ? ids.filter((id): id is string => typeof id === 'string').slice(0, FOCUS_LIMIT)
      : [];
  } catch {
    return [];
  }
}
