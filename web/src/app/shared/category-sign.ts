import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { Category, categoryColor } from '../core/goals';
import { prefersDark } from '../core/theme';
import { Icon, IconName } from './icon';

const ICONS: Record<Category, IconName> = {
  priority: 'up',
  maintain: 'hold',
  low: 'down',
  ignore: 'hidden',
};

/** What is wanted of a muscle, in one tile: the colour it has on the figure, and a sign. */
@Component({
  selector: 'app-category-sign',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.background]': 'color()', '[style.color]': 'ink()' },
  template: `<app-icon [name]="icon()" />`,
  styles: `
    :host {
      display: inline-grid;
      flex: none;
      place-items: center;
      width: 22px;
      height: 22px;
      border-radius: 6px;
      font-size: 12px;
    }
  `,
})
export class CategorySign {
  readonly category = input.required<Category>();

  private readonly dark = prefersDark();
  protected readonly icon = computed(() => ICONS[this.category()]);
  protected readonly color = computed(() => categoryColor(this.category(), this.dark()));
  /** Only the priorities are dark enough for white. */
  protected readonly ink = computed(() => (this.category() === 'priority' ? '#fff' : '#191919'));
}
