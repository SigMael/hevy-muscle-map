import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';

import { Api } from '../core/api';
import { I18n, TranslatePipe, TranslationKey } from '../core/i18n';
import { MuscleInfo, MuscleWeights, Region } from '../core/models';
import { LEVELS, Level, REGIONS, byWeight, levelOf, muscleName, weightOf } from '../core/muscles';

interface Row {
  muscle: MuscleInfo;
  level: Level;
}

/** From one dot to four. */
const ASCENDING: Level[] = [...LEVELS].reverse().map((l) => l.level);

/**
 * Lets the user say which muscles one of their custom exercises trains, and how much:
 * saved as their correction, which replaces the estimate from Hevy's groups.
 */
@Component({
  selector: 'app-muscle-editor',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset>
      <legend>{{ 'editor.title' | t: { title: exerciseTitle() } }}</legend>
      <p class="hint">{{ 'editor.hint' | t }}</p>
      <p class="hint">{{ 'editor.scale' | t }}</p>
      <ul>
        @for (row of rows(); track row.muscle.id) {
          <li>
            <span class="name">{{ name(row.muscle) }}</span>
            <span
              class="dots"
              role="group"
              [attr.aria-label]="'editor.weightOf' | t: { name: name(row.muscle) }"
            >
              @for (level of ascending; track level; let i = $index) {
                <button
                  type="button"
                  [class.on]="i <= rank(row.level)"
                  [attr.aria-pressed]="level === row.level"
                  [attr.aria-label]="levelKey(level) | t"
                  [attr.title]="levelKey(level) | t"
                  (click)="setLevel(row.muscle.id, level)"
                >
                  <span></span>
                </button>
              }
              <span class="level">{{ levelKey(row.level) | t }}</span>
            </span>
            <button
              type="button"
              class="remove"
              [attr.aria-label]="'editor.remove' | t: { name: name(row.muscle) }"
              (click)="remove(row.muscle.id)"
            >
              ×
            </button>
          </li>
        } @empty {
          <li class="empty">{{ 'editor.empty' | t }}</li>
        }
      </ul>
      @if (available().length > 0) {
        <label class="add">
          <span>{{ 'editor.add' | t }}</span>
          <select #picker (change)="add(picker.value); picker.value = ''">
            <option value="">{{ 'editor.choose' | t }}</option>
            @for (group of available(); track group.region) {
              <optgroup [label]="regionKey(group.region) | t">
                @for (muscle of group.muscles; track muscle.id) {
                  <option [value]="muscle.id">{{ name(muscle) }}</option>
                }
              </optgroup>
            }
          </select>
        </label>
      }
      <div class="actions">
        <button
          type="button"
          class="primary"
          [disabled]="readOnly() || saving() || rows().length === 0"
          (click)="save()"
        >
          {{ (saving() ? 'editor.saving' : 'editor.save') | t }}
        </button>
        <button type="button" (click)="cancelled.emit()">{{ 'editor.cancel' | t }}</button>
        @if (readOnly()) {
          <span class="message">{{ 'editor.demo' | t }}</span>
        } @else if (failed()) {
          <span class="message error" role="alert">{{ 'editor.failed' | t }}</span>
        }
      </div>
    </fieldset>
  `,
  styles: `
    fieldset {
      /* A fieldset is as wide as its content by default: keep it within the card. */
      min-width: 0;
      margin: 10px 0 0;
      padding: 14px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--surface-2);
    }
    legend {
      padding: 0 4px;
      font-weight: 600;
    }
    .hint,
    .message,
    .empty {
      color: var(--text-secondary);
      font-size: 13px;
    }
    .hint {
      margin: 0 0 6px;
    }
    .hint + ul {
      margin-top: 10px;
    }
    ul {
      display: grid;
      gap: 6px;
      margin: 0 0 12px;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
    }
    /* On a phone a long name takes its own line, the level and × below it. */
    .name {
      flex: 1 1 200px;
    }
    .dots {
      display: inline-flex;
      align-items: center;
    }
    .dots button {
      display: grid;
      place-items: center;
      width: 28px;
      height: 32px;
      padding: 0;
      border: none;
      background: none;
    }
    .dots button:hover:not(:disabled) {
      background: none;
    }
    .dots button span {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--surface-1);
      box-shadow: inset 0 0 0 1.5px var(--text-secondary);
      transition: background 120ms;
    }
    .dots button.on span {
      background: var(--text-primary);
      box-shadow: none;
    }
    .level {
      width: 6.5em;
      margin-left: 6px;
      color: var(--text-secondary);
      font-size: 13px;
    }
    select {
      min-width: 0;
      max-width: 100%;
      padding: 6px 8px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--surface-1);
      color: var(--text-primary);
      font: inherit;
      font-size: 14px;
    }
    .remove {
      width: 32px;
      padding: 4px 0;
      line-height: 1;
    }
    .add {
      display: flex;
      flex-wrap: wrap;
      min-width: 0;
      align-items: center;
      gap: 8px;
      font-size: 14px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-top: 14px;
    }
    .primary {
      border-color: var(--accent);
      background: var(--accent);
      color: var(--on-accent);
    }
    .primary:hover:not(:disabled) {
      background: var(--accent);
      opacity: 0.85;
    }
    .error {
      color: var(--focus);
    }
  `,
})
export class MuscleEditor {
  readonly templateId = input.required<string>();
  readonly exerciseTitle = input.required<string>();
  /** The referential, to name and group the muscles. */
  readonly muscles = input.required<MuscleInfo[]>();
  /** What one set counts for now, as the starting point. */
  readonly initial = input.required<MuscleWeights>();
  /** Demo data: the editor works but nothing can be saved. */
  readonly readOnly = input(false);
  readonly saved = output<void>();
  readonly cancelled = output<void>();

  private readonly i18n = inject(I18n);
  private readonly api = inject(Api);

  protected readonly ascending = ASCENDING;
  protected readonly rows = linkedSignal<Row[]>(() =>
    byWeight(this.initial(), this.muscles()).map((muscle) => ({
      muscle,
      level: levelOf(this.initial()[muscle.id]),
    })),
  );
  protected readonly available = computed(() => {
    const chosen = new Set(this.rows().map((row) => row.muscle.id));
    return REGIONS.map((region) => ({
      region,
      muscles: this.muscles().filter((m) => m.region === region && !chosen.has(m.id)),
    })).filter((group) => group.muscles.length > 0);
  });
  protected readonly saving = signal(false);
  protected readonly failed = signal(false);

  protected name(muscle: MuscleInfo): string {
    return muscleName(muscle, this.i18n.lang());
  }

  protected levelKey(level: Level): TranslationKey {
    return `level.${level}`;
  }

  protected regionKey(region: Region): TranslationKey {
    return `region.${region}`;
  }

  protected rank(level: Level): number {
    return ASCENDING.indexOf(level);
  }

  protected setLevel(muscleId: string, level: Level): void {
    this.rows.update((rows) =>
      rows.map((row) => (row.muscle.id === muscleId ? { ...row, level } : row)),
    );
  }

  protected remove(muscleId: string): void {
    this.rows.update((rows) => rows.filter((row) => row.muscle.id !== muscleId));
  }

  protected add(muscleId: string): void {
    const muscle = this.muscles().find((m) => m.id === muscleId);
    if (muscle) {
      this.rows.update((rows) => [...rows, { muscle, level: 'synergist' }]);
    }
  }

  protected save(): void {
    const muscles = Object.fromEntries(
      this.rows().map((row) => [row.muscle.id, weightOf(row.level)]),
    );
    this.saving.set(true);
    this.failed.set(false);
    this.api.saveCorrection(this.templateId(), { muscles }).subscribe({
      next: () => {
        this.saving.set(false);
        this.saved.emit();
      },
      error: () => {
        this.saving.set(false);
        this.failed.set(true);
      },
    });
  }
}
