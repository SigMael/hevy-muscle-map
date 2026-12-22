import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Goals, isIgnored, missingSets, targetOf } from '../../core/goals';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { MuscleLine, Region, Routine } from '../../core/models';
import { REGIONS, shortName } from '../../core/muscles';
import { sessionVolume } from '../../core/program';
import { prefersDark } from '../../core/theme';
import { sessionColor, sessionInk } from '../../core/zones';
import { SetsScale } from './sets-scale';

/**
 * Which session trains what: every muscle by region, the sets each session brings it, then
 * what they add up to in a week against the user's goal.
 */
@Component({
  selector: 'app-program-table',
  imports: [TranslatePipe, RouterLink, SetsScale],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './program-table.html',
  styleUrl: './program-table.css',
})
export class ProgramTable {
  readonly routines = input.required<Routine[]>();
  /** Every muscle, with the sets a week of the whole program. */
  readonly muscles = input.required<MuscleLine[]>();
  readonly goals = input.required<Goals>();
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  private readonly dark = prefersDark();

  protected readonly regions = computed(() => {
    const volumes = this.routines().map(sessionVolume);
    return REGIONS.map((region) => ({
      region,
      rows: this.muscles()
        .filter((m) => m.region === region)
        .map((muscle) => ({
          muscle,
          cells: volumes.map((volume) => this.cell(volume.get(muscle.id) ?? 0)),
          ignored: isIgnored(this.goals(), muscle.id),
          target: targetOf(this.goals(), muscle.id),
          missing: missingSets(this.goals(), muscle),
        })),
    })).filter((group) => group.rows.length > 0);
  });
  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));

  protected name(muscle: MuscleLine): string {
    return shortName(muscle, this.i18n.lang());
  }

  protected regionKey(region: Region): TranslationKey {
    return `region.${region}`;
  }

  private cell(sets: number) {
    return {
      sets,
      color: sets > 0 ? sessionColor(sets, this.dark()) : null,
      ink: sets > 0 ? sessionInk(sets, this.dark()) : null,
    };
  }
}
