import { Injectable, signal } from '@angular/core';

/** The period every page looks at, kept when moving between pages. */
@Injectable({ providedIn: 'root' })
export class Period {
  readonly options = [4, 12, 26, 52] as const;
  readonly weeks = signal<number>(12);
}
