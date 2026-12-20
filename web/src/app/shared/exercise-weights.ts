import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import { TranslatePipe } from '../core/i18n';
import { LibraryExercise, MuscleWeights } from '../core/models';
import { LevelPicker } from './level-picker';

const RESULTS_SHOWN = 8;
const QUICK_SHOWN = 6;

/**
 * Which exercises work a muscle of the user's, and how much: the chosen ones with their
 * dots, a search to add more, and the user's most done exercises one tap away.
 */
@Component({
  selector: 'app-exercise-weights',
  imports: [TranslatePipe, LevelPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="chosen">
      @for (item of chosen(); track item.exercise.template_id) {
        <li>
          <span class="title">
            {{ item.exercise.title }}
            @if (suggested().has(item.exercise.template_id)) {
              <span class="tag">{{ 'weights.suggested' | t }}</span>
            }
          </span>
          <app-level-picker
            [weight]="item.weight"
            [label]="item.exercise.title"
            (changed)="set(item.exercise.template_id, $event)"
          />
          <button
            type="button"
            class="remove"
            [attr.aria-label]="'editor.remove' | t: { name: item.exercise.title }"
            (click)="remove(item.exercise.template_id)"
          >
            ×
          </button>
        </li>
      } @empty {
        <li class="empty">{{ 'weights.none' | t }}</li>
      }
    </ul>

    <input
      type="search"
      [placeholder]="'weights.search' | t"
      [attr.aria-label]="'weights.search' | t"
      [value]="query()"
      (input)="query.set($any($event.target).value)"
    />
    @if (query().trim()) {
      <ul class="results">
        @for (exercise of results(); track exercise.template_id) {
          <li>
            <button type="button" class="pick" (click)="add(exercise)">
              <span>+ {{ exercise.title }}</span>
              @if (exercise.working_sets > 0) {
                <small>{{ 'muscle.sets' | t: { n: exercise.working_sets } }}</small>
              }
            </button>
          </li>
        } @empty {
          <li class="empty">{{ 'muscle.none' | t }}</li>
        }
      </ul>
    } @else if (quick().length > 0) {
      <p class="hint">{{ 'weights.quick' | t }}</p>
      <div class="quick">
        @for (exercise of quick(); track exercise.template_id) {
          <button type="button" class="chip" (click)="add(exercise)">+ {{ exercise.title }}</button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 8px;
    }
    ul {
      display: grid;
      gap: 6px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .chosen li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 2px 8px;
      padding: 6px 0;
      border-bottom: 1px solid var(--border);
    }
    .title {
      flex: 1 1 180px;
      font-size: 14px;
    }
    .tag {
      margin-left: 6px;
      padding: 1px 7px;
      border-radius: 999px;
      background: var(--surface-2);
      color: var(--text-secondary);
      font-size: 11px;
    }
    .remove {
      width: 32px;
      height: 32px;
      padding: 0;
      border-radius: 50%;
      line-height: 1;
    }
    .empty,
    .hint {
      margin: 0;
      color: var(--text-secondary);
      font-size: 13px;
    }
    input[type='search'] {
      box-sizing: border-box;
      width: 100%;
      padding: 8px 12px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--surface-1);
      color: var(--text-primary);
      font: inherit;
      font-size: 14px;
    }
    .pick {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      text-align: left;
    }
    .pick small {
      color: var(--text-secondary);
    }
    .quick {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .chip {
      padding: 5px 10px;
      border-radius: 999px;
      font-size: 13px;
    }
  `,
})
export class ExerciseWeights {
  /** Every exercise the user could pick, with their sets. */
  readonly exercises = input.required<LibraryExercise[]>();
  readonly weights = input.required<MuscleWeights>();
  /** Template ids put there by a suggestion, to review. */
  readonly suggested = input<ReadonlySet<string>>(new Set());
  readonly weightsChange = output<MuscleWeights>();

  protected readonly query = signal('');
  private readonly byId = computed(() => new Map(this.exercises().map((e) => [e.template_id, e])));
  protected readonly chosen = computed(() =>
    Object.entries(this.weights())
      .map(([id, weight]) => ({ exercise: this.byId().get(id), weight }))
      .filter((item): item is { exercise: LibraryExercise; weight: number } => !!item.exercise),
  );
  protected readonly results = computed(() => {
    const query = fold(this.query().trim());
    const taken = this.weights();
    return this.exercises()
      .filter((e) => !(e.template_id in taken) && fold(e.title).includes(query))
      .sort((a, b) => b.working_sets - a.working_sets || a.title.localeCompare(b.title))
      .slice(0, RESULTS_SHOWN);
  });
  /** The user's most done exercises, for a quick pick. */
  protected readonly quick = computed(() => {
    const taken = this.weights();
    return this.exercises()
      .filter((e) => e.working_sets > 0 && !(e.template_id in taken))
      .sort((a, b) => b.working_sets - a.working_sets)
      .slice(0, QUICK_SHOWN);
  });

  protected add(exercise: LibraryExercise): void {
    this.query.set('');
    this.weightsChange.emit({ ...this.weights(), [exercise.template_id]: 0.5 });
  }

  protected set(templateId: string, weight: number): void {
    this.weightsChange.emit({ ...this.weights(), [templateId]: weight });
  }

  protected remove(templateId: string): void {
    const { [templateId]: _, ...rest } = this.weights();
    this.weightsChange.emit(rest);
  }
}

function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}
