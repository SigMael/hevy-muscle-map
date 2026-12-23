import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { I18n, TranslatePipe, TranslationKey } from '../core/i18n';
import { Period } from '../core/period';

/** How far back the workouts done go, as one segmented control: a week to a month. */
@Component({
  selector: 'app-period-picker',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="segmented" role="group" [attr.aria-label]="label()">
      @for (option of period.options; track option) {
        <button
          type="button"
          [class.selected]="period.weeks() === option"
          [attr.aria-pressed]="period.weeks() === option"
          (click)="period.weeks.set(option)"
        >
          {{ key(option) | t }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      justify-content: center;
      margin-bottom: 16px;
    }
    .segmented {
      display: inline-flex;
      padding: 3px;
      border-radius: 999px;
      background: var(--surface-2);
    }
    button {
      padding: 6px 14px;
      border: none;
      border-radius: 999px;
      background: none;
      color: var(--text-secondary);
      font-size: 13px;
      white-space: nowrap;
    }
    button:hover:not(:disabled) {
      background: none;
      color: var(--text-primary);
    }
    button.selected,
    button.selected:hover:not(:disabled) {
      background: var(--surface-1);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
      color: var(--text-primary);
      font-weight: 600;
    }
  `,
})
export class PeriodPicker {
  protected readonly period = inject(Period);
  private readonly i18n = inject(I18n);
  protected readonly label = computed(() => this.i18n.t('period.label'));

  protected key(weeks: number): TranslationKey {
    return `period.short.${weeks}` as TranslationKey;
  }
}
