import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';

import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { LiftFamily, LiftLine } from '../../core/models';

/** One stat tile per weightlifting family: sets, reps and tonnage over the period. */
@Component({
  selector: 'app-weightlifting',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="note">{{ 'lifting.note' | t }}</p>
    <div class="tiles">
      @for (lift of lifts(); track lift.family) {
        <div class="tile">
          <span class="label">{{ familyKey(lift.family) | t }}</span>
          <span class="value"
            >{{ lift.sets }} <small>{{ 'lifting.sets' | t }}</small></span
          >
          <span class="detail">
            {{ lift.reps }} {{ 'lifting.reps' | t }} · {{ tonnage(lift.tonnage_kg) }}
            {{ 'lifting.tonnage' | t }}
          </span>
        </div>
      }
    </div>
  `,
  styles: `
    .note {
      margin: 0 0 12px;
      color: var(--text-secondary);
      font-size: 13px;
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 12px;
    }
    .tile {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 12px;
      border-radius: 10px;
      background: var(--surface-2);
    }
    .label {
      color: var(--text-secondary);
      font-size: 13px;
    }
    .value {
      font-size: 24px;
      font-weight: 600;
    }
    .value small {
      font-size: 13px;
      font-weight: 400;
      color: var(--text-secondary);
    }
    .detail {
      color: var(--text-secondary);
      font-size: 12px;
    }
  `,
})
export class Weightlifting {
  readonly lifts = input.required<LiftLine[]>();

  private readonly i18n = inject(I18n);

  protected familyKey(family: LiftFamily): TranslationKey {
    return `lifting.${family}`;
  }

  protected tonnage(kg: number): string {
    return kg >= 1000 ? `${this.i18n.number(kg / 1000)} t` : `${this.i18n.number(kg, 0)} kg`;
  }
}
