import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { I18n, TranslatePipe } from '../../core/i18n';
import { prefersDark } from '../../core/theme';
import { SESSION_FROM, ZONES, sessionColor, zoneColor } from '../../core/zones';

/** The legend of what is coloured by sets: those of one session, or of a week. */
@Component({
  selector: 'app-sets-scale',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span>{{ (per() === 'week' ? 'scale.week' : 'scale.session') | t }}</span>
    @for (step of steps(); track step.label) {
      <span class="step">
        <span class="swatch" [style.background]="step.color"></span>{{ step.label }}
      </span>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      color: var(--text-secondary);
      font-size: 12px;
    }
    .step {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .swatch {
      width: 10px;
      height: 10px;
      border-radius: 3px;
    }
  `,
})
export class SetsScale {
  readonly per = input.required<'session' | 'week'>();

  private readonly i18n = inject(I18n);
  private readonly dark = prefersDark();

  protected readonly steps = computed(() =>
    this.per() === 'week'
      ? ZONES.map((zone) => ({
          color: zoneColor(zone, this.dark()),
          label: this.i18n.t(`zoneRange.${zone}`),
        }))
      : SESSION_FROM.map((from, index) => ({
          // Any number of sets above the start of the step.
          color: sessionColor(from + 1, this.dark()),
          label: this.rangeOf(from, SESSION_FROM[index + 1]),
        })),
  );

  private rangeOf(from: number, to: number | undefined): string {
    if (to === undefined) return this.i18n.t('scale.from', { from });
    return from === 0
      ? this.i18n.t('scale.under', { to })
      : this.i18n.t('scale.between', { from, to });
  }
}
