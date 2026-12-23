import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Lines on a 24 by 24 grid, drawn for this app so that they read as one set. */
const PATHS = {
  // The sections.
  plan: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8 3v4M16 3v4M3 10h18M9 15.5l2 2 4-4',
  target:
    'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM12 12h.01',
  dumbbell: 'M7 7v10M3.5 9.5v5M17 7v10M20.5 9.5v5M7 12h10',
  history: 'M4 4v4.5h4.5M4.4 8.5A8.5 8.5 0 1 1 3.5 13M12 8v4.5l3 2',
  // What a card is about.
  body: 'M12 2.5a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM5 13l2.5-3.5h9L19 13M9 9.5V15l-.8 6.5M15 9.5V15l.8 6.5M9 15h6',
  balance:
    'M12 4v16M8 20h8M5 7h14M5 7l-2.8 6a2.9 2.9 0 0 0 5.6 0zM19 7l-2.8 6a2.9 2.9 0 0 0 5.6 0z',
  swap: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4',
  table: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4 10h16M10 4v16',
  compare: 'M12 3v18M8.5 7H4v10h4.5M15.5 7H20v10h-4.5',
  weeks: 'M4 20h16M7 16v-3M12 16V9M17 16V5',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  pencil: 'M4 20l1-4.5L16.3 4.2a2 2 0 0 1 2.9 0l.6.6a2 2 0 0 1 0 2.9L8.5 19zM14 6.5L17.5 10',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  male: 'M10 8.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zM14 10l6-6M15 4h5v5',
  female: 'M12 3a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zM12 14v7.5M8.5 18h7',
  // What wants a look.
  help: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM9.5 9.7a2.5 2.5 0 1 1 3.7 2.1c-.8.5-1.2 1-1.2 1.9M12 16.8h.01',
  info: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 11v5.5M12 7.5h.01',
  // What is wanted of a muscle.
  up: 'M12 19V5M6 11l6-6 6 6',
  hold: 'M5 9h14M5 15h14',
  down: 'M12 5v14M6 13l6 6 6-6',
  hidden:
    'M4 4l16 16M10 5.9a9 9 0 0 1 2-.2c5 0 8.5 4.3 9.5 6.3a15 15 0 0 1-2.6 3.4M6.3 7.7A14.6 14.6 0 0 0 2.5 12c1 2 4.5 6.3 9.5 6.3 1.6 0 3-.4 4.2-1.1',
  // One's data.
  lock: 'M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM8 11V7.5a4 4 0 0 1 8 0V11',
  shield: 'M12 3l8 3v6c0 4.5-3.3 7.7-8 9-4.7-1.3-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-4.5',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11.5v5M14 11.5v5',
};

export type IconName = keyof typeof PATHS;

/** A sign beside a text that says the same: never on its own, so hidden from screen readers. */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `<svg viewBox="0 0 24 24"><path [attr.d]="path()" /></svg>`,
  styles: `
    :host {
      display: inline-block;
      flex: none;
      width: 1.25em;
      height: 1.25em;
      vertical-align: -0.25em;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class Icon {
  readonly name = input.required<IconName>();

  protected readonly path = computed(() => PATHS[this.name()]);
}
