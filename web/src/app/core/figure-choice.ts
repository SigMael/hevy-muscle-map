import { Injectable, effect, signal } from '@angular/core';

const KEY = 'muscle-map.figure';

export const FIGURES = ['male', 'female'] as const;
export type Figure = (typeof FIGURES)[number];

/** The body the muscles are shown on, everywhere in the app. Remembered in this browser. */
@Injectable({ providedIn: 'root' })
export class FigureChoice {
  readonly figure = signal<Figure>(read());

  private readonly remember = effect(() => {
    const figure = this.figure();
    try {
      localStorage.setItem(KEY, figure);
    } catch {
      // Private browsing may refuse storage: the choice lasts until the page reloads.
    }
  });
}

function read(): Figure {
  try {
    return FIGURES.find((figure) => figure === localStorage.getItem(KEY)) ?? 'male';
  } catch {
    return 'male';
  }
}
