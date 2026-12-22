import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Goals, isIgnored } from '../../core/goals';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { MuscleLine, Region } from '../../core/models';
import { REGIONS, shortName } from '../../core/muscles';
import { VolumeBar } from '../../shared/volume-bar';

/** Every muscle by region, with its weekly sets against the useful range: the map as a list. */
@Component({
  selector: 'app-muscle-list',
  imports: [TranslatePipe, RouterLink, VolumeBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (group of groups(); track group.region) {
      <section>
        <h3>{{ regionKey(group.region) | t }}</h3>
        <ul>
          @for (muscle of group.muscles; track muscle.id) {
            <li>
              <a [routerLink]="[linkBase(), muscle.id]">
                <span class="name">{{ name(muscle) }}</span>
                <app-volume-bar
                  [value]="muscle.sets_per_week"
                  [mark]="marks()?.get(muscle.id)"
                  [ignored]="ignored(muscle)"
                />
                <span class="value">{{ i18n.number(muscle.sets_per_week) }}</span>
              </a>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
      columns: 2 320px;
      column-gap: 40px;
    }
    section {
      break-inside: avoid;
      margin-bottom: 14px;
    }
    h3 {
      margin: 0 0 6px;
      color: var(--text-secondary);
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    ul {
      display: grid;
      gap: 2px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    a {
      display: grid;
      grid-template-columns: minmax(0, 1.3fr) minmax(60px, 1fr) 2.6em;
      align-items: center;
      gap: 10px;
      padding: 5px 0;
      color: inherit;
      text-decoration: none;
    }
    a:hover .name {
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
  `,
})
export class MuscleList {
  readonly muscles = input.required<MuscleLine[]>();
  readonly goals = input.required<Goals>();
  /** Another number to set each muscle against, by id: a line across its bar. */
  readonly marks = input<ReadonlyMap<string, number>>();
  /** Each muscle links to `linkBase/<muscle id>`. */
  readonly linkBase = input.required<string>();

  protected readonly i18n = inject(I18n);
  protected readonly groups = computed(() =>
    REGIONS.map((region) => ({
      region,
      muscles: this.muscles().filter((m) => m.region === region),
    })).filter((group) => group.muscles.length > 0),
  );

  protected ignored(muscle: MuscleLine): boolean {
    return isIgnored(this.goals(), muscle.id);
  }

  protected name(muscle: MuscleLine): string {
    return shortName(muscle, this.i18n.lang());
  }

  protected regionKey(region: Region): TranslationKey {
    return `region.${region}`;
  }
}
