import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { I18n } from '../core/i18n';
import { LEVELS, levelOf } from '../core/muscles';

/** How much an exercise works a muscle: four dots, from light (one) to primary (four). */
@Component({
  selector: 'app-level-dots',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'img', '[attr.aria-label]': 'label()', '[attr.title]': 'label()' },
  template: `
    @for (dot of dots; track dot) {
      <span [class.on]="dot < filled()"></span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      gap: 3px;
      vertical-align: middle;
    }
    span {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--surface-2);
      box-shadow: inset 0 0 0 1px var(--border);
    }
    span.on {
      background: var(--text-primary);
      box-shadow: none;
    }
  `,
})
export class LevelDots {
  /** The muscle's weight in one set: 1, 0.75, 0.5 or 0.25. */
  readonly weight = input.required<number>();

  private readonly i18n = inject(I18n);
  protected readonly dots = [0, 1, 2, 3];
  protected readonly filled = computed(
    () => LEVELS.length - LEVELS.findIndex((l) => l.level === levelOf(this.weight())),
  );
  protected readonly label = computed(() => this.i18n.t(`level.${levelOf(this.weight())}`));
}
