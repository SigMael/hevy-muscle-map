import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Goals, categoryOf, coverageOf, missingSets } from '../../core/goals';
import { I18n, TranslatePipe } from '../../core/i18n';
import { MuscleLine } from '../../core/models';
import { shortName } from '../../core/muscles';

/**
 * How the program meets the user's goals: how many muscles get what they aim for, and those
 * that fall short, the priorities first.
 */
@Component({
  selector: 'app-goals-card',
  imports: [TranslatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="head">
      <h2>{{ 'goals.covered' | t: { covered: coverage().covered, total: coverage().total } }}</h2>
      <a [routerLink]="demo() ? '/demo/goals' : '/goals'">{{ 'goals.change' | t }}</a>
    </div>
    <div class="meter" aria-hidden="true">
      <span [style.width.%]="(100 * coverage().covered) / (coverage().total || 1)"></span>
    </div>
    @if (short().length > 0) {
      <p>
        {{ 'goals.short' | t }}
        @for (line of short(); track line.muscle.id; let last = $last) {
          <a [routerLink]="[musclesPath(), line.muscle.id]" [class.priority]="line.priority">{{
            line.name
          }}</a>
          +{{ line.missing }}{{ last ? '.' : ', ' }}
        }
      </p>
    }
    @if (!hasPriority()) {
      <p>{{ 'goals.noPriority' | t }}</p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 10px;
    }
    .head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    .head a {
      flex: none;
      font-size: 14px;
    }
    h2 {
      margin: 0;
      font-size: 17px;
    }
    a {
      color: var(--link);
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
    }
    p {
      margin: 0;
      color: var(--text-secondary);
      font-size: 14px;
      line-height: 1.6;
    }
    .priority {
      font-weight: 700;
    }
  `,
})
export class GoalsCard {
  /** Every muscle, with the sets a week of the program. */
  readonly muscles = input.required<MuscleLine[]>();
  readonly goals = input.required<Goals>();
  readonly demo = input(false);

  private readonly i18n = inject(I18n);

  protected readonly coverage = computed(() => coverageOf(this.muscles(), this.goals()));
  protected readonly short = computed(() =>
    this.coverage().short.map((muscle) => ({
      muscle,
      name: shortName(muscle, this.i18n.lang()),
      missing: missingSets(this.goals(), muscle),
      priority: categoryOf(this.goals(), muscle.id) === 'priority',
    })),
  );
  protected readonly hasPriority = computed(() =>
    this.muscles().some((m) => categoryOf(this.goals(), m.id) === 'priority'),
  );
  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));
}
