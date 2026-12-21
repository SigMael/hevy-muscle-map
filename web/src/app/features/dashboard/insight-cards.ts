import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { hiddenSplits, imbalances, priorities } from '../../core/insights';
import { MuscleInfo, MuscleLine, Report } from '../../core/models';
import { shortName } from '../../core/muscles';
import { VolumeBar } from '../../shared/volume-bar';

/** Above this estimated share, a card's conclusion may change once exercises are matched. */
const MOSTLY_ESTIMATED = 0.5;

/**
 * What the report means, in a few cards: the muscles to work on first, the biggest
 * imbalance, what one of Hevy's groups hides, and how much is only estimated.
 */
@Component({
  selector: 'app-insight-cards',
  imports: [TranslatePipe, RouterLink, VolumeBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="card">
      <h2>{{ 'insight.priorities' | t }}</h2>
      @if (focus().length > 0) {
        <ul class="rows">
          @for (item of focus(); track item.muscle.id) {
            <li>
              <a [routerLink]="[musclesPath(), item.muscle.id]">
                <span class="name">{{ name(item.muscle) }}</span>
                <app-volume-bar [value]="item.muscle.sets_per_week" />
                <span class="value">{{ i18n.number(item.muscle.sets_per_week) }}</span>
              </a>
              <span class="detail"
                >{{ 'insight.missing' | t: { n: i18n.number(item.missing, 0) } }}
                @if (mostlyEstimated([item.muscle])) {
                  · <span class="caveat">{{ 'badge.estimate' | t }}</span>
                }
              </span>
            </li>
          }
        </ul>
      } @else {
        <p class="good">{{ 'insight.allGood' | t }}</p>
      }
    </article>

    @if (imbalance(); as pair) {
      <article class="card">
        <h2>{{ pairKey(pair.pair) | t }}</h2>
        <p class="lead">
          {{ 'insight.ratio' | t: { ratio: ratioText(pair.ratio) } }}
        </p>
        <ul class="rows">
          @for (side of [pair.strong, pair.weak]; track side.muscle.id) {
            <li>
              <a [routerLink]="[musclesPath(), side.muscle.id]">
                <span class="name">{{ name(side.muscle) }}</span>
                <app-volume-bar [value]="side.setsPerWeek" />
                <span class="value">{{ i18n.number(side.setsPerWeek) }}</span>
              </a>
            </li>
          }
        </ul>
        @if (mostlyEstimated([pair.strong.muscle, pair.weak.muscle])) {
          <p class="caveat">{{ 'insight.mostlyEstimated' | t }}</p>
        }
      </article>
    }

    @if (hidden(); as split) {
      <article class="card">
        <h2>{{ 'insight.hidden' | t }}</h2>
        <p class="lead">
          {{ 'insight.hevySays' | t: { group: i18n.hevyGroup(split.group) } }}
        </p>
        <ul class="rows">
          @for (muscle of split.muscles; track muscle.id) {
            <li>
              <a [routerLink]="[musclesPath(), muscle.id]">
                <span class="name">{{ name(muscle) }}</span>
                <app-volume-bar [value]="muscle.sets_per_week" />
                <span class="value">{{ i18n.number(muscle.sets_per_week) }}</span>
              </a>
            </li>
          }
        </ul>
        @if (mostlyEstimated(split.muscles)) {
          <p class="caveat">{{ 'insight.mostlyEstimated' | t }}</p>
        }
      </article>
    }

    @if (estimatedPercent() >= 10 || notCountedPercent() >= 2) {
      <article class="card">
        <h2>{{ 'insight.estimated' | t: { pct: estimatedPercent() } }}</h2>
        <p class="lead">{{ 'insight.estimatedText' | t }}</p>
        @if (notCountedPercent() >= 2) {
          <p class="lead">{{ 'insight.notCounted' | t: { pct: notCountedPercent() } }}</p>
        }
        <a class="action" [routerLink]="exercisesPath()">{{ 'insight.estimatedLink' | t }} →</a>
      </article>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 16px;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    h2 {
      margin: 0;
      font-size: 16px;
    }
    .lead,
    .good {
      margin: 0;
      color: var(--text-secondary);
      font-size: 14px;
    }
    .rows {
      display: grid;
      gap: 10px;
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
    .caveat {
      margin: 0;
      color: var(--text-secondary);
      font-size: 12px;
      font-style: italic;
    }
    .action {
      margin-top: auto;
      color: var(--link);
      font-size: 14px;
      font-weight: 600;
    }
  `,
})
export class InsightCards {
  readonly report = input.required<Report>();
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  protected readonly focus = computed(() => priorities(this.report().muscles));
  protected readonly imbalance = computed(() => imbalances(this.report().muscles)[0]);
  /** The runner-up: the clearest split already leads the overview, as Hevy vs you. */
  protected readonly hidden = computed(
    () => hiddenSplits(this.report().muscles, this.report().hevy_groups)[1],
  );
  protected readonly estimatedPercent = computed(() => {
    const muscles = this.report().muscles;
    const total = muscles.reduce((sum, m) => sum + m.sets_per_week, 0);
    const estimated = muscles.reduce((sum, m) => sum + m.sets_per_week * m.estimated_share, 0);
    return total > 0 ? Math.round((estimated / total) * 100) : 0;
  });
  /** Sets left out of the map because Hevy's group says nothing about muscles. */
  protected readonly notCountedPercent = computed(() => {
    const report = this.report();
    const sets = report.not_attributed
      .filter((line) => line.reason === 'no_muscle_group')
      .reduce((sum, line) => sum + line.sets, 0);
    return report.working_sets > 0 ? Math.round((sets / report.working_sets) * 100) : 0;
  });
  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));
  protected readonly exercisesPath = computed(() =>
    this.demo() ? '/demo/exercises' : '/exercises',
  );

  /** Whether a card's numbers rest mostly on estimates, so it should say so. */
  protected mostlyEstimated(muscles: MuscleLine[]): boolean {
    return muscles.some((m) => m.estimated_share > MOSTLY_ESTIMATED);
  }

  protected name(muscle: MuscleInfo): string {
    return shortName(muscle, this.i18n.lang());
  }

  protected pairKey(pair: string): TranslationKey {
    return `pair.${pair}` as TranslationKey;
  }

  protected ratioText(ratio: number): string {
    return Number.isFinite(ratio) ? `${this.i18n.number(ratio)}×` : '∞';
  }
}
