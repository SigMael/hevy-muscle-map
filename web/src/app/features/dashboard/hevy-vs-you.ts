import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { I18n, TranslatePipe } from '../../core/i18n';
import { HiddenSplit, spreadOf } from '../../core/insights';
import { MuscleLine } from '../../core/models';
import { shortName } from '../../core/muscles';
import { VolumeBar } from '../../shared/volume-bar';

/**
 * The hook of the overview: one of Hevy's groups as Hevy counts it, one number, next to
 * the muscles it lumps together as the user really trains them.
 */
@Component({
  selector: 'app-hevy-vs-you',
  imports: [TranslatePipe, VolumeBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="kicker">{{ 'versus.kicker' | t }}</p>
    <h2>{{ headline() }}</h2>
    <dl>
      <dt>{{ 'versus.hevy' | t }}</dt>
      <dd class="row">
        <span class="name">{{ i18n.hevyGroup(split().group) }}</span>
        <app-volume-bar [value]="split().hevySetsPerWeek" />
        <span class="value">{{ i18n.number(split().hevySetsPerWeek) }}</span>
      </dd>
      <dt>{{ 'versus.you' | t }}</dt>
      @for (muscle of split().muscles; track muscle.id) {
        <dd class="row">
          <span class="name">{{ name(muscle) }}</span>
          <app-volume-bar [value]="muscle.sets_per_week" />
          <span class="value">{{ i18n.number(muscle.sets_per_week) }}</span>
        </dd>
      }
    </dl>
    <p class="note">{{ 'versus.note' | t }}</p>
    <button type="button" class="link-button" (click)="explore.emit(split().muscles[0].id)">
      {{ 'versus.explore' | t }} →
    </button>
  `,
  styles: `
    :host {
      display: grid;
      gap: 10px;
    }
    .kicker {
      margin: 0;
      color: var(--text-secondary);
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    h2 {
      margin: 0;
      font-size: 18px;
      line-height: 1.3;
    }
    dl {
      display: grid;
      gap: 8px;
      margin: 0;
    }
    dt {
      margin-top: 4px;
      color: var(--text-secondary);
      font-size: 12px;
      font-weight: 600;
    }
    dd {
      margin: 0;
    }
    .row {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(60px, 1fr) 2.6em;
      align-items: center;
      gap: 10px;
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
    .note {
      margin: 0;
      color: var(--text-secondary);
      font-size: 13px;
    }
    .link-button {
      justify-self: start;
    }
  `,
})
export class HevyVsYou {
  readonly split = input.required<HiddenSplit>();
  /** The busiest muscle of the group, to show on the figure. */
  readonly explore = output<string>();

  protected readonly i18n = inject(I18n);
  protected readonly headline = computed(() => {
    const spread = spreadOf(this.split());
    return this.i18n.t('versus.headline', {
      group: this.i18n.hevyGroup(this.split().group),
      ratio: Number.isFinite(spread) ? `${this.i18n.number(spread)}×` : '∞',
    });
  });

  protected name(muscle: MuscleLine): string {
    return shortName(muscle, this.i18n.lang());
  }
}
