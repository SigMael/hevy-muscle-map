import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Goals, categoryOf, coverageOf, inCategory, missingSets, targetOf } from '../../core/goals';
import { I18n, TranslatePipe } from '../../core/i18n';
import { MuscleInfo, MuscleLine } from '../../core/models';
import { shortName } from '../../core/muscles';
import { VolumeBar } from '../../shared/volume-bar';

/**
 * How the volume meets the user's goals: how many muscles get what they aim for, the
 * priorities one by one, then the others that fall short.
 */
@Component({
  selector: 'app-goals-card',
  imports: [TranslatePipe, RouterLink, VolumeBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="head">
      <h2>{{ 'goals.covered' | t: { covered: coverage().covered, total: coverage().total } }}</h2>
      <a [routerLink]="goalsPath()">{{ 'goals.change' | t }}</a>
    </div>
    <div class="meter" aria-hidden="true">
      <span [style.width.%]="(100 * coverage().covered) / (coverage().total || 1)"></span>
    </div>

    @if (priorities().length > 0) {
      <h3>{{ 'goals.section.priority' | t }}</h3>
      <ul class="rows">
        @for (line of priorities(); track line.muscle.id) {
          <li>
            <a [routerLink]="[musclesPath(), line.muscle.id]">
              <span class="name">{{ name(line.muscle) }}</span>
              <app-volume-bar [value]="line.muscle.sets_per_week" [mark]="line.target" />
              <span class="value">{{ i18n.number(line.muscle.sets_per_week) }}</span>
            </a>
            <span class="detail">
              @if (line.missing > 0) {
                {{ 'goals.missing' | t: { n: line.missing, target: line.target } }}
              } @else {
                {{ 'goals.reachedTarget' | t: { target: line.target } }}
              }
              @if (line.muscle.estimated_share > 0.5) {
                · <em>{{ 'badge.estimate' | t }}</em>
              }
            </span>
          </li>
        }
      </ul>
    } @else {
      <p class="lead">{{ 'goals.noPriority' | t }}</p>
    }

    @if (others().length > 0) {
      <p class="rest">
        {{ 'goals.others' | t }}
        @for (line of others(); track line.muscle.id; let last = $last) {
          <a [routerLink]="[musclesPath(), line.muscle.id]">{{ name(line.muscle) }}</a>
          (+{{ line.missing }}){{ last ? '.' : ', ' }}
        }
      </p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    .head a {
      flex: none;
      color: var(--link);
      font-size: 14px;
    }
    h2 {
      margin: 0;
      font-size: 16px;
    }
    h3 {
      margin: 0;
      color: var(--text-secondary);
      font-size: 13px;
      font-weight: 600;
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
    .lead {
      margin: 0;
      color: var(--text-secondary);
      font-size: 14px;
    }
    .rows {
      display: grid;
      gap: 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li a {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(60px, 1fr) 2.6em;
      align-items: center;
      gap: 10px;
      color: inherit;
      text-decoration: none;
    }
    li a:hover .name {
      color: var(--link);
      text-decoration: underline;
    }
    .name {
      overflow: hidden;
      font-size: 14px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .value {
      font-size: 14px;
      font-variant-numeric: tabular-nums;
      text-align: right;
    }
    .detail {
      color: var(--text-secondary);
      font-size: 12px;
    }
    .rest {
      margin: 0;
      padding-top: 10px;
      border-top: 1px solid var(--border);
      color: var(--text-secondary);
      font-size: 13px;
    }
    .rest a {
      color: var(--text-primary);
    }
  `,
})
export class GoalsCard {
  readonly muscles = input.required<MuscleLine[]>();
  readonly goals = input.required<Goals>();
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  protected readonly coverage = computed(() => coverageOf(this.muscles(), this.goals()));
  protected readonly priorities = computed(() =>
    inCategory(this.goals(), this.muscles(), 'priority').map((m) => this.line(m)),
  );
  /** The other muscles under their target. */
  protected readonly others = computed(() =>
    this.coverage()
      .short.filter((m) => categoryOf(this.goals(), m.id) !== 'priority')
      .map((m) => this.line(m)),
  );
  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));
  protected readonly goalsPath = computed(() => (this.demo() ? '/demo/goals' : '/goals'));

  protected name(muscle: MuscleInfo): string {
    return shortName(muscle, this.i18n.lang());
  }

  private line(muscle: MuscleLine) {
    const goals = this.goals();
    return { muscle, target: targetOf(goals, muscle.id), missing: missingSets(goals, muscle) };
  }
}
