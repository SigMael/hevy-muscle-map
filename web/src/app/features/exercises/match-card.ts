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

import { Api } from '../../core/api';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { CustomExercise, LibraryExercise, MuscleInfo, Suggestion } from '../../core/models';
import { MuscleEditor } from '../../shared/muscle-editor';
import { MuscleChips } from './muscle-chips';

const SEARCH_RESULTS = 6;

/** One choice for a custom exercise: a built-in exercise and why it is offered. */
interface Option {
  templateId: string;
  title: string;
  confidence?: Suggestion['confidence'];
}

/**
 * One custom exercise to match, read top to bottom: what it counts for today, which Hevy
 * exercise it could be (the suggestions, or any other one found by name), what that choice
 * would count for, then one button to confirm. Or the muscles, chosen by hand.
 */
@Component({
  selector: 'app-match-card',
  imports: [TranslatePipe, MuscleEditor, MuscleChips],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header>
      <h3>{{ exercise().title }}</h3>
      <span class="sets">{{
        plannedSets() > 0
          ? ('match.planned' | t: { n: plannedSets() })
          : ('match.sets' | t: { n: exercise().working_sets })
      }}</span>
    </header>

    <p class="today" [class.not-counted]="exercise().source === 'none'">
      <span class="label">{{ todayLabel() }}</span>
      @if (exercise().source !== 'none') {
        <app-muscle-chips [weights]="exercise().muscles" [referential]="referential()" />
      }
    </p>

    @if (editing()) {
      <app-muscle-editor
        [templateId]="exercise().template_id"
        [exerciseTitle]="exercise().title"
        [muscles]="referential()"
        [initial]="exercise().muscles"
        [readOnly]="demo()"
        (saved)="changed.emit()"
        (cancelled)="editing.set(false)"
      />
    } @else {
      <fieldset>
        <legend>{{ 'match.pick' | t }}</legend>
        @for (option of options(); track option.templateId) {
          <label class="option" [class.chosen]="choice() === option.templateId">
            <input
              type="radio"
              [name]="exercise().template_id"
              [checked]="choice() === option.templateId"
              (change)="choice.set(option.templateId)"
            />
            <span class="title">{{ option.title }}</span>
            @if (option.confidence; as confidence) {
              <span class="confidence" [attr.data-level]="confidence">{{
                confidenceKey(confidence) | t
              }}</span>
            }
          </label>
        }
        <input
          type="search"
          class="search"
          [placeholder]="'match.search' | t"
          [attr.aria-label]="'match.search' | t"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
        />
        @if (query().trim()) {
          <ul class="results">
            @for (result of results(); track result.template_id) {
              <li>
                <button type="button" class="result" (click)="pick(result)">
                  {{ result.title }}
                </button>
              </li>
            } @empty {
              <li class="none">{{ 'match.noResult' | t }}</li>
            }
          </ul>
        }
      </fieldset>

      @if (preview(); as weights) {
        <p class="preview">
          <span class="label">{{ 'match.preview' | t }}</span>
          <app-muscle-chips [weights]="weights" [referential]="referential()" />
        </p>
      }

      @if (failed()) {
        <p class="failure" role="alert">{{ 'editor.failed' | t }}</p>
      }
      <div class="actions">
        <button
          type="button"
          class="primary"
          [disabled]="demo() || !choice() || saving()"
          (click)="confirm()"
        >
          {{ 'match.confirm' | t }}
        </button>
        <button type="button" class="link-button" (click)="editing.set(true)">
          {{ 'match.own' | t }}
        </button>
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
      padding: 16px 18px;
    }
    header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: baseline;
      gap: 4px 12px;
    }
    h3 {
      margin: 0;
      font-size: 16px;
    }
    .sets,
    .label,
    .none {
      color: var(--text-secondary);
      font-size: 13px;
    }
    .today,
    .preview {
      display: grid;
      gap: 6px;
      margin: 0;
    }
    .not-counted {
      padding: 8px 12px;
      border-radius: 10px;
      background: var(--surface-2);
      box-shadow: inset 3px 0 0 #dc3c3d;
    }
    .not-counted .label {
      color: var(--text-primary);
    }
    fieldset {
      display: grid;
      gap: 6px;
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      margin-bottom: 6px;
      padding: 0;
      font-size: 14px;
      font-weight: 600;
    }
    .option {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--surface-2);
      cursor: pointer;
    }
    .option.chosen {
      box-shadow: inset 0 0 0 2px var(--accent);
    }
    .option .title {
      flex: 1;
      font-size: 14px;
    }
    .confidence {
      flex: none;
      padding: 2px 8px;
      border-radius: 999px;
      box-shadow: inset 0 0 0 1px var(--border);
      color: var(--text-secondary);
      font-size: 12px;
    }
    .confidence[data-level='exact'],
    .confidence[data-level='high'] {
      box-shadow: none;
      background: var(--accent);
      color: var(--on-accent);
    }
    .search {
      box-sizing: border-box;
      width: 100%;
      margin-top: 2px;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--surface-1);
      color: inherit;
      font: inherit;
      font-size: 14px;
    }
    .results {
      display: grid;
      gap: 4px;
      margin: 0;
      padding: 0 4px;
      list-style: none;
    }
    .result {
      width: 100%;
      padding: 8px 12px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: inherit;
      font-size: 14px;
      text-align: left;
    }
    .result:hover,
    .result:focus-visible {
      background: var(--surface-2);
    }
    .preview {
      padding: 10px 12px;
      border-radius: 10px;
      box-shadow: inset 0 0 0 1px var(--border);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 16px;
    }
    .primary {
      border-color: var(--accent);
      background: var(--accent);
      color: var(--on-accent);
      font-weight: 600;
    }
  `,
})
export class MatchCard {
  readonly exercise = input.required<CustomExercise>();
  /** Its sets in the program; 0 when it is not part of it. */
  readonly plannedSets = input(0);
  readonly referential = input.required<MuscleInfo[]>();
  /** Hevy's built-in exercises with what one set counts for, to preview and search. */
  readonly builtIns = input.required<LibraryExercise[]>();
  readonly demo = input(false);
  /** The exercise was matched, or its muscles chosen: the list needs reloading. */
  readonly changed = output<void>();

  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly failed = signal(false);
  protected readonly query = signal('');
  /** An exercise found by search, offered next to the suggestions once picked. */
  private readonly found = signal<Option | null>(null);

  protected readonly options = computed<Option[]>(() => {
    const suggested = this.exercise().suggestions.map((s) => ({
      templateId: s.template_id,
      title: s.title,
      confidence: s.confidence,
    }));
    const found = this.found();
    return found && !suggested.some((s) => s.templateId === found.templateId)
      ? [found, ...suggested]
      : suggested;
  });
  /** Ticked from the start when the first suggestion is more than a weak match. */
  protected readonly choice = linkedSignal<string | null>(() => {
    const best = this.exercise().suggestions[0];
    return best && best.confidence !== 'low' ? best.template_id : null;
  });
  private readonly byId = computed(
    () => new Map(this.builtIns().map((exercise) => [exercise.template_id, exercise])),
  );
  /** What the choice would count for, when it differs from how the exercise counts today. */
  protected readonly preview = computed(() => {
    const choice = this.choice();
    const exercise = this.exercise();
    const countsAsChoice =
      exercise.source === 'guess' && exercise.suggestions[0]?.template_id === choice;
    return choice && !countsAsChoice ? this.byId().get(choice)?.muscles : undefined;
  });
  protected readonly results = computed(() => {
    const words = normalize(this.query()).split(' ').filter(Boolean);
    return this.builtIns()
      .filter((exercise) => words.every((word) => normalize(exercise.title).includes(word)))
      .sort((a, b) => Number(!!b.common) - Number(!!a.common) || a.title.length - b.title.length)
      .slice(0, SEARCH_RESULTS);
  });

  protected readonly todayLabel = computed(() => {
    const exercise = this.exercise();
    switch (exercise.source) {
      case 'none':
        return this.i18n.t('match.todayNone');
      case 'guess':
      case 'weightlifting':
        return this.i18n.t('match.todayGuess', { title: exercise.suggestions[0]?.title ?? '' });
      default:
        return this.i18n.t('match.todayGroups');
    }
  });

  protected confidenceKey(confidence: Suggestion['confidence']): TranslationKey {
    return `confidence.${confidence}`;
  }

  protected pick(exercise: LibraryExercise): void {
    this.found.set({ templateId: exercise.template_id, title: exercise.title });
    this.choice.set(exercise.template_id);
    this.query.set('');
  }

  protected confirm(): void {
    const choice = this.choice();
    if (!choice) return;
    this.saving.set(true);
    this.failed.set(false);
    this.api.saveCorrection(this.exercise().template_id, { same_as: choice }).subscribe({
      next: () => this.changed.emit(),
      error: () => {
        this.saving.set(false);
        this.failed.set(true);
      },
    });
  }
}

/** Lower case, without accents or punctuation, for a forgiving search. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
