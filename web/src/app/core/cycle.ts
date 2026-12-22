import { Injectable, signal } from '@angular/core';

const KEY = 'muscle-map.cycles';

/**
 * How many days one round of a program takes, by folder of routines, once the user said so:
 * a training cycle is not always a week. Remembered in this browser; the demo's is not.
 */
@Injectable({ providedIn: 'root' })
export class Cycles {
  private readonly saved = signal(read());
  private readonly demo = signal<Record<string, number>>({});

  daysOf(folder: number | null, demo: boolean): number | undefined {
    return (demo ? this.demo() : this.saved())[String(folder)];
  }

  set(folder: number | null, days: number, demo: boolean): void {
    const cycles = demo ? this.demo : this.saved;
    cycles.update((all) => ({ ...all, [String(folder)]: days }));
    if (demo) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.saved()));
    } catch {
      // Private browsing may refuse storage: the choice lasts for this visit.
    }
  }
}

function read(): Record<string, number> {
  try {
    const cycles: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return Object.fromEntries(
      Object.entries(cycles ?? {}).filter(([, days]) => Number.isInteger(days) && days > 0),
    );
  } catch {
    return {};
  }
}
