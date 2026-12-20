import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { I18n, TranslatePipe } from '../../core/i18n';
import { GroupLine, MuscleLine } from '../../core/models';

/** Hevy groups that the referential splits into several muscles. */
const SPLIT_GROUPS = [
  'shoulders',
  'chest',
  'biceps',
  'triceps',
  'forearms',
  'quadriceps',
  'calves',
  'abdominals',
];

/** For each coarse Hevy group, what it hides: the muscles it is made of. */
@Component({
  selector: 'app-hevy-comparison',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="note">{{ 'compare.note' | t }}</p>
    <div class="groups">
      @for (group of rows(); track group.group) {
        <section>
          <header>
            <span class="group">{{ i18n.hevyGroup(group.group) }}</span>
            <span class="hevy"
              >{{ 'compare.hevy' | t }} · {{ i18n.number(group.hevy) }}
              {{ 'unit.setsPerWeek' | t }}</span
            >
          </header>
          @for (muscle of group.muscles; track muscle.id) {
            <div class="row">
              <span class="name">{{ name(muscle) }}</span>
              <span class="track" aria-hidden="true">
                <span class="bar" [style.width.%]="(muscle.sets_per_week / group.max) * 100"></span>
              </span>
              <span class="value">{{ i18n.number(muscle.sets_per_week) }}</span>
            </div>
          }
        </section>
      }
    </div>
  `,
  styles: `
    .note {
      margin: 0 0 12px;
      color: var(--text-secondary);
      font-size: 13px;
    }
    .groups {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 16px 24px;
    }
    header {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 4px;
      font-size: 13px;
    }
    .group {
      font-weight: 600;
    }
    .hevy {
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }
    .row {
      display: grid;
      grid-template-columns: 1fr 35% auto;
      align-items: center;
      gap: 8px;
      padding: 3px 0;
      font-size: 13px;
    }
    .track {
      display: block;
    }
    .bar {
      display: block;
      height: 8px;
      min-width: 2px;
      border-radius: 0 4px 4px 0;
      background: var(--series-1);
    }
    .value {
      font-variant-numeric: tabular-nums;
      text-align: right;
    }
  `,
})
export class HevyComparison {
  readonly muscles = input.required<MuscleLine[]>();
  readonly hevyGroups = input.required<GroupLine[]>();

  protected readonly i18n = inject(I18n);

  protected readonly rows = computed(() => {
    const hevy = new Map(this.hevyGroups().map((g) => [g.group, g.sets_per_week]));
    return SPLIT_GROUPS.map((group) => {
      const muscles = this.muscles().filter(
        (m) => m.hevy_group === group || this.extraMember(group, m),
      );
      return {
        group,
        hevy: hevy.get(group) ?? 0,
        muscles,
        max: Math.max(...muscles.map((m) => m.sets_per_week), 0.1),
      };
    }).filter(
      (row) =>
        row.muscles.length > 1 && (row.hevy > 0 || row.muscles.some((m) => m.sets_per_week > 0)),
    );
  });

  protected name(muscle: MuscleLine): string {
    return this.i18n.lang() === 'fr' ? muscle.name_fr : muscle.name;
  }

  /** The brachioradialis is filed under forearms but works with the biceps group. */
  private extraMember(group: string, muscle: MuscleLine): boolean {
    return group === 'biceps' && muscle.id === 'brachioradialis';
  }
}
