import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Goals } from '../../core/goals';
import { I18n, TranslatePipe } from '../../core/i18n';
import { PlannedAndDone, plannedAndDone } from '../../core/insights';
import { MuscleLine } from '../../core/models';
import { shortName } from '../../core/muscles';
import { Icon } from '../../shared/icon';

/**
 * The program against what was really done, in sets a week: only the muscles that got
 * notably less or more are shown, each as a bar with a line where the plan is; the others
 * are folded away.
 */
@Component({
  selector: 'app-planned-done',
  imports: [Icon, NgTemplateOutlet, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>
      <app-icon name="compare" />{{
        'planned.title' | t: { n: lines().same.length, total: total() }
      }}
    </h2>
    <p class="note">
      {{ 'planned.note' | t }}
      @if (cycleDays() > periodDays()) {
        {{ 'planned.partial' | t: { days: cycleDays() } }}
      }
    </p>
    @if (lines().less.length > 0) {
      <h3>{{ 'planned.less' | t }}</h3>
      <ng-container *ngTemplateOutlet="rows; context: { $implicit: lines().less }" />
    }
    @if (lines().more.length > 0) {
      <h3>{{ 'planned.more' | t }}</h3>
      <ng-container *ngTemplateOutlet="rows; context: { $implicit: lines().more }" />
    }
    @if (lines().same.length > 0) {
      <details>
        <summary>{{ 'planned.same' | t: { n: lines().same.length } }}</summary>
        <ng-container *ngTemplateOutlet="rows; context: { $implicit: lines().same }" />
      </details>
    }

    <ng-template #rows let-lines>
      <ul>
        @for (line of lines; track line.id) {
          <li>
            <a [routerLink]="[musclesPath(), line.id]">
              <span class="name">{{ line.name }}</span>
              <span class="track" aria-hidden="true">
                <span class="done" [style.width.%]="line.doneAt"></span>
                <span class="plan" [style.left.%]="line.planAt"></span>
              </span>
              <span class="value">
                {{ 'planned.planned' | t: { n: line.planned } }} ·
                <strong>{{ 'planned.done' | t: { n: line.done } }}</strong>
              </span>
            </a>
          </li>
        }
      </ul>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }
    .note {
      margin-bottom: 14px;
    }
    h3 {
      margin: 16px 0 4px;
      font-size: 14px;
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    a {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.6fr) 9.5em;
      align-items: center;
      gap: 4px 14px;
      min-height: 36px;
      color: inherit;
      font-size: 14px;
      text-decoration: none;
    }
    a:hover .name {
      color: var(--link);
      text-decoration: underline;
    }
    .track {
      position: relative;
      height: 10px;
      border-radius: 5px;
      background: var(--surface-2);
    }
    .done {
      display: block;
      height: 100%;
      border-radius: 5px;
      background: var(--series-1);
    }
    .plan {
      position: absolute;
      top: -3px;
      bottom: -3px;
      width: 3px;
      margin-left: -1px;
      border-radius: 1px;
      background: var(--text-primary);
      box-shadow: 0 0 0 1.5px var(--surface-1);
    }
    .value {
      color: var(--text-secondary);
      font-size: 13px;
      font-variant-numeric: tabular-nums;
      text-align: right;
    }
    .value strong {
      color: var(--text-primary);
    }
    details {
      margin-top: 14px;
    }
    summary {
      color: var(--text-secondary);
      font-size: 14px;
      cursor: pointer;
    }
    /* On a phone the bar has a line of its own. */
    @media (max-width: 720px) {
      a {
        grid-template-columns: minmax(0, 1fr) auto;
        padding: 6px 0;
      }
      .track {
        grid-row: 2;
        grid-column: 1 / -1;
      }
    }
  `,
})
export class PlannedDone {
  /** Every muscle with the sets a week of the program. */
  readonly program = input.required<MuscleLine[]>();
  /** Every muscle with the sets a week of the workouts done. */
  readonly done = input.required<MuscleLine[]>();
  readonly cycleDays = input.required<number>();
  readonly periodDays = input.required<number>();
  readonly goals = input.required<Goals>();
  readonly musclesPath = input.required<string>();

  private readonly i18n = inject(I18n);

  private readonly groups = computed(() =>
    plannedAndDone(this.program(), this.done(), this.goals()),
  );
  protected readonly total = computed(() => Object.values(this.groups()).flat().length);
  /** One scale for every bar. */
  private readonly most = computed(() =>
    Math.max(1, ...Object.values(this.groups()).flatMap((g) => g.map(widest))),
  );
  protected readonly lines = computed(() => {
    const { less, more, same } = this.groups();
    const read = (list: PlannedAndDone[]) => list.map((line) => this.lineOf(line));
    return { less: read(less), more: read(more), same: read(same) };
  });

  private lineOf({ muscle, planned, done }: PlannedAndDone) {
    return {
      id: muscle.id,
      name: shortName(muscle, this.i18n.lang()),
      planned: this.i18n.sets(planned),
      done: this.i18n.sets(done),
      planAt: (100 * planned) / this.most(),
      doneAt: (100 * done) / this.most(),
    };
  }
}

function widest({ planned, done }: PlannedAndDone): number {
  return Math.max(planned, done);
}
