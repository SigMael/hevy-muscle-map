import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { Goals, coverageOf } from '../core/goals';
import { TranslatePipe } from '../core/i18n';
import { MuscleLine } from '../core/models';
import { Icon } from './icon';

/** How many muscles get what they aim for, out of those not ignored: the app's one score. */
@Component({
  selector: 'app-goals-score',
  imports: [Icon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 aria-live="polite">
      <app-icon name="target" />{{
        'goals.covered' | t: { covered: coverage().covered, total: coverage().total }
      }}
    </h2>
    <div class="meter" aria-hidden="true">
      <span [style.width.%]="(100 * coverage().covered) / (coverage().total || 1)"></span>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    h2 {
      margin: 0 0 8px;
      font-size: 19px;
    }
    .meter {
      height: 8px;
      border-radius: 4px;
      background: var(--surface-2);
      overflow: hidden;
    }
    .meter span {
      display: block;
      height: 100%;
      border-radius: 4px;
      background: var(--accent);
      transition: width 300ms;
    }
  `,
})
export class GoalsScore {
  /** Every muscle, with the sets a week of the program. */
  readonly muscles = input.required<MuscleLine[]>();
  readonly goals = input.required<Goals>();

  protected readonly coverage = computed(() => coverageOf(this.muscles(), this.goals()));
}
