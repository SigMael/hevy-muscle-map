import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { I18n, TranslatePipe, TranslationKey } from '../core/i18n';
import { LEVELS, Level, levelOf, weightOf } from '../core/muscles';

/** From one dot to four. */
const ASCENDING: Level[] = [...LEVELS].reverse().map((l) => l.level);

/** Four dots to tap: how much an exercise works a muscle, from light to primary. */
@Component({
  selector: 'app-level-picker',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="dots" role="group" [attr.aria-label]="label()">
      @for (level of ascending; track level; let i = $index) {
        <button
          type="button"
          [class.on]="i <= rank()"
          [attr.aria-pressed]="level === current()"
          [attr.aria-label]="levelKey(level) | t"
          [attr.title]="levelKey(level) | t"
          (click)="changed.emit(weightOf(level))"
        >
          <span></span>
        </button>
      }
      <span class="level">{{ levelKey(current()) | t }}</span>
    </span>
  `,
  styles: `
    .dots {
      display: inline-flex;
      align-items: center;
    }
    button {
      display: grid;
      place-items: center;
      width: 28px;
      height: 32px;
      padding: 0;
      border: none;
      background: none;
    }
    button:hover:not(:disabled) {
      background: none;
    }
    button span {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--surface-1);
      box-shadow: inset 0 0 0 1.5px var(--text-secondary);
      transition: background 120ms;
    }
    button.on span {
      background: var(--text-primary);
      box-shadow: none;
    }
    .level {
      width: 5.5em;
      margin-left: 6px;
      color: var(--text-secondary);
      font-size: 13px;
    }
  `,
})
export class LevelPicker {
  /** The current weight: 1, 0.75, 0.5 or 0.25. */
  readonly weight = input.required<number>();
  /** What is being weighed, for screen readers. */
  readonly label = input('');
  readonly changed = output<number>();

  private readonly i18n = inject(I18n);
  protected readonly ascending = ASCENDING;
  protected readonly weightOf = weightOf;
  protected readonly current = computed(() => levelOf(this.weight()));
  protected readonly rank = computed(() => ASCENDING.indexOf(this.current()));

  protected levelKey(level: Level): TranslationKey {
    return `level.${level}`;
  }
}
