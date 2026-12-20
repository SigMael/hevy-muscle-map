import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { RouterLink } from '@angular/router';

import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { MuscleLine, Region } from '../../core/models';
import { REGIONS } from '../../core/muscles';

/** Every muscle as a row with a bar, grouped by region: the map's table view. */
@Component({
  selector: 'app-muscle-bars',
  imports: [TranslatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (group of groups(); track group.region) {
      <section>
        <h3>{{ regionKey(group.region) | t }}</h3>
        <table>
          <caption class="visually-hidden">
            {{
              regionKey(group.region) | t
            }}
            —
            {{
              'unit.setsPerWeek' | t
            }}
          </caption>
          @for (muscle of group.muscles; track muscle.id) {
            <tr>
              <th scope="row">
                <a [routerLink]="[linkBase(), muscle.id]">{{ name(muscle) }}</a>
                @if (muscle.estimated_share >= 0.25) {
                  <small>{{ 'map.estimated' | t: { pct: percent(muscle.estimated_share) } }}</small>
                }
              </th>
              <td class="bar-cell" aria-hidden="true">
                <span class="bar" [style.width.%]="width(muscle)"></span>
              </td>
              <td class="value">{{ i18n.number(muscle.sets_per_week) }}</td>
            </tr>
          }
        </table>
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
      columns: 3 280px;
      column-gap: 32px;
    }
    section {
      break-inside: avoid;
    }
    h3 {
      margin: 12px 0 4px;
      font-size: 13px;
      font-weight: 600;
      color: var(--text-secondary);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th {
      width: 48%;
      padding: 5px 8px 5px 0;
      font-weight: 400;
      text-align: left;
      vertical-align: middle;
    }
    th a,
    th small {
      display: block;
    }
    th a {
      color: inherit;
      text-decoration: none;
    }
    th a:hover {
      color: var(--link);
      text-decoration: underline;
    }
    small {
      color: var(--text-secondary);
      font-size: 11px;
    }
    .bar-cell {
      width: 40%;
      padding: 0;
    }
    .bar {
      display: block;
      height: 10px;
      min-width: 2px;
      border-radius: 0 4px 4px 0;
      background: var(--series-1);
    }
    .value {
      padding-left: 8px;
      text-align: right;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
  `,
})
export class MuscleBars {
  readonly muscles = input.required<MuscleLine[]>();
  /** Each muscle links to `linkBase/<muscle id>`. */
  readonly linkBase = input.required<string>();

  protected readonly i18n = inject(I18n);
  private readonly max = computed(() =>
    Math.max(...this.muscles().map((m) => m.sets_per_week), 0.1),
  );
  protected readonly groups = computed(() =>
    REGIONS.map((region) => ({
      region,
      muscles: this.muscles().filter((m) => m.region === region),
    })).filter((group) => group.muscles.length > 0),
  );

  protected regionKey(region: Region): TranslationKey {
    return `region.${region}`;
  }

  protected name(muscle: MuscleLine): string {
    return this.i18n.lang() === 'fr' ? muscle.name_fr : muscle.name;
  }

  protected width(muscle: MuscleLine): number {
    return (muscle.sets_per_week / this.max()) * 100;
  }

  protected percent(share: number): number {
    return Math.round(share * 100);
  }
}
