import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { I18n, TranslatePipe } from '../core/i18n';
import { Period } from '../core/period';

/** The period buttons above a page: 4, 12, 26 or 52 weeks. */
@Component({
  selector: 'app-period-picker',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'filters', role: 'group', '[attr.aria-label]': 'label()' },
  template: `
    <span class="filter-label">{{ 'period.label' | t }}</span>
    @for (option of period.options; track option) {
      <button
        type="button"
        class="segment"
        [class.selected]="period.weeks() === option"
        [attr.aria-pressed]="period.weeks() === option"
        (click)="period.weeks.set(option)"
      >
        {{ 'period.weeks' | t: { n: option } }}
      </button>
    }
    <ng-content />
  `,
})
export class PeriodPicker {
  protected readonly period = inject(Period);
  private readonly i18n = inject(I18n);
  protected readonly label = computed(() => this.i18n.t('period.label'));
}
