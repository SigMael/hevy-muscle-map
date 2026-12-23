import { Injectable, WritableSignal, signal } from '@angular/core';

const KEY = 'muscle-map.program';
/** Where the lengths of the cycles were kept on their own. */
const CYCLES_KEY = 'muscle-map.cycles';

interface Choices {
  /** The folder last opened; undefined until the user picks one, null for Hevy's default. */
  folder?: number | null;
  /** How many days one round of a program takes, by folder: a cycle is not always a week. */
  cycles: Record<string, number>;
  /** The ids of the routines left out of their program. */
  left: string[];
  /** The user was asked for priorities, and has none: do not ask again. */
  noPriority?: boolean;
}

/**
 * What the user said of their program: its folder, the length of its cycle, the routines
 * that are not part of it. Remembered in this browser; the demo's is not.
 */
@Injectable({ providedIn: 'root' })
export class ProgramChoices {
  private readonly saved = signal(read());
  private readonly demo = signal<Choices>({ cycles: {}, left: [] });

  folder(demo: boolean): number | null | undefined {
    return this.of(demo)().folder;
  }

  pickFolder(folder: number | null, demo: boolean): void {
    this.change(demo, (choices) => ({ ...choices, folder }));
  }

  daysOf(folder: number | null, demo: boolean): number | undefined {
    return this.of(demo)().cycles[String(folder)];
  }

  setDays(folder: number | null, days: number, demo: boolean): void {
    this.change(demo, (choices) => ({
      ...choices,
      cycles: { ...choices.cycles, [String(folder)]: days },
    }));
  }

  isIn(routine: string, demo: boolean): boolean {
    return !this.of(demo)().left.includes(routine);
  }

  toggle(routine: string, demo: boolean): void {
    this.change(demo, (choices) => ({
      ...choices,
      left: choices.left.includes(routine)
        ? choices.left.filter((id) => id !== routine)
        : [...choices.left, routine],
    }));
  }

  hasNoPriority(demo: boolean): boolean {
    return !!this.of(demo)().noPriority;
  }

  sayNoPriority(demo: boolean): void {
    this.change(demo, (choices) => ({ ...choices, noPriority: true }));
  }

  /** The account's data was deleted: what is kept here goes too. */
  forget(): void {
    this.saved.set({ cycles: {}, left: [] });
    try {
      localStorage.removeItem(KEY);
      localStorage.removeItem(CYCLES_KEY);
    } catch {
      // Nothing was stored either.
    }
  }

  private of(demo: boolean): WritableSignal<Choices> {
    return demo ? this.demo : this.saved;
  }

  private change(demo: boolean, change: (choices: Choices) => Choices): void {
    this.of(demo).update(change);
    if (demo) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.saved()));
    } catch {
      // Private browsing may refuse storage: the choice lasts for this visit.
    }
  }
}

function read(): Choices {
  const { folder, cycles, left, noPriority } = stored(KEY);
  return {
    folder: folder === null || Number.isInteger(folder) ? (folder as number | null) : undefined,
    cycles: Object.fromEntries(
      Object.entries(cycles ?? stored(CYCLES_KEY)).filter(
        (entry): entry is [string, number] => Number.isInteger(entry[1]) && Number(entry[1]) > 0,
      ),
    ),
    left: Array.isArray(left) ? left.filter((id) => typeof id === 'string') : [],
    noPriority: noPriority === true || undefined,
  };
}

function stored(key: string): Record<string, unknown> {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};
  } catch {
    return {};
  }
}
