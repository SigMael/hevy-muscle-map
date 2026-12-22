import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Goals, categoryOf, coverageOf, goalShare, targetOf } from '../../core/goals';
import { I18n, TranslatePipe } from '../../core/i18n';
import { MuscleLine } from '../../core/models';
import { shortName } from '../../core/muscles';
import { Icon } from '../../shared/icon';

/** The most muscles named: the page of the goals has them all. */
const MOST_NAMED = 6;

/**
 * How the program meets the user's goals: how many muscles get what they aim for, and those
 * that fall short, the priorities first.
 */
@Component({
  selector: 'app-goals-card',
  imports: [Icon, TranslatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="head">
      <h2>
        <app-icon name="target" />{{
          'goals.covered' | t: { covered: coverage().covered, total: coverage().total }
        }}
      </h2>
      <a [routerLink]="goalsPath()" [attr.aria-label]="'goals.change' | t">{{
        'goals.edit' | t
      }}</a>
    </div>
    <div class="meter" aria-hidden="true">
      <span [style.width.%]="(100 * coverage().covered) / (coverage().total || 1)"></span>
    </div>
    @if (short().length > 0) {
      <p>{{ 'goals.short' | t }}</p>
      <ul>
        @for (line of short(); track line.muscle.id) {
          <li>
            <a
              class="below-goal"
              [class.priority]="line.priority"
              [style.--share.%]="line.share"
              [routerLink]="[musclesPath(), line.muscle.id]"
            >
              {{ line.name }}
              <small>{{ i18n.number(line.muscle.sets_per_week) }} / {{ line.target }}</small>
            </a>
          </li>
        }
        @if (unnamed(); as n) {
          <li>
            <a class="others" [routerLink]="goalsPath()">{{ 'match.others' | t: { n } }}</a>
          </li>
        }
      </ul>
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
      gap: 8px;
    }
    .head a {
      flex: none;
      font-size: 13px;
    }
    h2 {
      margin: 0;
      font-size: 17px;
    }
    @media (max-width: 720px) {
      h2 {
        font-size: 16px;
      }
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
    ul {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li a {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 34px;
      padding: 0 12px;
      border-radius: 999px;
      color: var(--text-primary);
      font-size: 13px;
      text-decoration: none;
      box-sizing: border-box;
    }
    .others {
      border: 1px solid var(--border);
    }
    small {
      font-size: 12px;
      font-variant-numeric: tabular-nums;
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

  protected readonly i18n = inject(I18n);

  protected readonly coverage = computed(() => coverageOf(this.muscles(), this.goals()));
  protected readonly short = computed(() =>
    this.coverage()
      .short.slice(0, MOST_NAMED)
      .map((muscle) => ({
        muscle,
        name: shortName(muscle, this.i18n.lang()),
        share: goalShare(this.goals(), muscle),
        target: targetOf(this.goals(), muscle.id),
        priority: categoryOf(this.goals(), muscle.id) === 'priority',
      })),
  );
  /** How many more there are. */
  protected readonly unnamed = computed(() => this.coverage().short.length - this.short().length);
  protected readonly hasPriority = computed(() =>
    this.muscles().some((m) => categoryOf(this.goals(), m.id) === 'priority'),
  );
  protected readonly goalsPath = computed(() => (this.demo() ? '/demo/goals' : '/goals'));
  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));
}
