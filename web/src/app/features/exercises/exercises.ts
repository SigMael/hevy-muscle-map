import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';

import { Api } from '../../core/api';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import {
  Correction,
  CustomExercise,
  CustomExercises,
  Library,
  Suggestion,
} from '../../core/models';
import { MyMusclesStore } from '../../core/my-muscles';
import { MuscleEditor } from '../../shared/muscle-editor';
import { LoadProblem } from '../connect/load-problem';
import { MatchCard } from './match-card';
import { MuscleChips } from './muscle-chips';

/** Suggestions accepted in one go: same words, or a close match on every count. */
const SAFE_CONFIDENCES = new Set<string | undefined>(['exact', 'high']);
/** The library covers the year, like the custom exercises. */
const LIBRARY_WEEKS = 52;

type Tab = 'toMatch' | 'matched';

/**
 * The user's custom exercises, from the most sets to the fewest: how far the map is
 * confirmed, every safe match to review and accept in one go, then one card per exercise
 * still to match, most done first, and the matched ones, compact, to change or undo.
 */
@Component({
  selector: 'app-exercises',
  imports: [TranslatePipe, LoadProblem, MatchCard, MuscleChips, MuscleEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (exercises.error(); as error) {
      <app-load-problem [error]="error" (retry)="exercises.reload()" />
    } @else {
      <header class="intro">
        <h1>{{ 'exercises.title' | t }}</h1>
        <p>{{ 'exercises.intro' | t }}</p>
      </header>
      @if (exercises.hasValue()) {
        @let referential = exercises.value().muscles;
        @if (all().length > 0) {
          <section class="card progress" aria-live="polite">
            <p class="headline">
              <strong>{{ 'match.progress' | t: { pct: confirmedPercent() } }}</strong>
            </p>
            <div
              class="meter"
              role="progressbar"
              [attr.aria-valuenow]="confirmedPercent()"
              aria-valuemin="0"
              aria-valuemax="100"
            >
              <span [style.width.%]="confirmedPercent()"></span>
            </div>
            <p class="detail">
              {{
                'match.progressDetail' | t: { matched: matched().length, left: toMatch().length }
              }}
            </p>
          </section>
        }

        @if (safe().length > 0) {
          <section class="card bulk">
            <h2 class="bulk-title">{{ 'exercises.bulkTitle' | t: { n: safe().length } }}</h2>
            <p class="lead">{{ 'exercises.bulkText' | t: { sets: safeSets() } }}</p>
            @if (reviewing()) {
              <ul class="review">
                @for (exercise of safe(); track exercise.template_id) {
                  <li>
                    <label>
                      <input
                        type="checkbox"
                        [checked]="!unticked().has(exercise.template_id)"
                        (change)="toggle(exercise.template_id)"
                      />
                      <span class="mine">{{ exercise.title }}</span>
                      <span class="arrow" aria-hidden="true">→</span>
                      <strong>{{ exercise.suggestions[0].title }}</strong>
                    </label>
                  </li>
                }
              </ul>
              @if (failed() === 'bulk') {
                <p class="failure" role="alert">{{ 'editor.failed' | t }}</p>
              }
              <div class="actions">
                <button
                  type="button"
                  class="primary"
                  [disabled]="demo() || saving() || ticked().length === 0"
                  (click)="matchTicked()"
                >
                  {{ 'exercises.bulkApply' | t: { n: ticked().length } }}
                </button>
                <button type="button" class="link-button" (click)="reviewing.set(false)">
                  {{ 'exercises.bulkClose' | t }}
                </button>
              </div>
            } @else {
              <button type="button" class="primary start" (click)="reviewing.set(true)">
                {{ 'exercises.bulkReview' | t }}
              </button>
            }
          </section>
        }

        @if (all().length > 0) {
          <div class="tabs" role="tablist">
            @for (option of tabs; track option) {
              <button
                type="button"
                role="tab"
                [class.selected]="tab() === option"
                [attr.aria-selected]="tab() === option"
                (click)="tab.set(option)"
              >
                {{
                  tabKey(option)
                    | t: { n: option === 'toMatch' ? toMatch().length : matched().length }
                }}
              </button>
            }
          </div>
        }

        @if (library.error()) {
          <app-load-problem [error]="library.error()" (retry)="library.reload()" />
        }

        @if (tab() === 'toMatch') {
          @for (exercise of toMatch(); track exercise.template_id) {
            <app-match-card
              class="card"
              [exercise]="exercise"
              [referential]="referential"
              [builtIns]="builtIns()"
              [demo]="demo()"
              (changed)="exercises.reload()"
            />
          } @empty {
            @if (all().length > 0) {
              <p class="none">{{ 'match.allDone' | t }}</p>
            }
          }
        } @else {
          <ul class="card matched">
            @for (exercise of matched(); track exercise.template_id) {
              <li>
                <div class="row">
                  <span class="mine">{{ exercise.title }}</span>
                  <span class="arrow" aria-hidden="true">→</span>
                  <strong>{{ matchedTitle(exercise) }}</strong>
                </div>
                @if (editing() === exercise.template_id) {
                  <app-muscle-editor
                    [templateId]="exercise.template_id"
                    [exerciseTitle]="exercise.title"
                    [muscles]="referential"
                    [initial]="exercise.muscles"
                    [readOnly]="demo()"
                    (saved)="edited()"
                    (cancelled)="editing.set(null)"
                  />
                } @else {
                  <app-muscle-chips [weights]="exercise.muscles" [referential]="referential" />
                  <div class="actions">
                    <button
                      type="button"
                      class="link-button"
                      (click)="editing.set(exercise.template_id)"
                    >
                      {{ 'exercises.editMuscles' | t }}
                    </button>
                    <button
                      type="button"
                      class="link-button"
                      [disabled]="demo()"
                      (click)="undo(exercise)"
                    >
                      {{ 'exercises.undo' | t }}
                    </button>
                  </div>
                  @if (failed() === exercise.template_id) {
                    <p class="failure" role="alert">{{ 'exercises.undoFailed' | t }}</p>
                  }
                }
              </li>
            } @empty {
              <li class="none">{{ 'match.noneMatched' | t }}</li>
            }
          </ul>
        }

        @if (all().length === 0) {
          <p class="none">{{ 'exercises.empty' | t }}</p>
        }
        @if (demo()) {
          <p class="none">{{ 'exercises.demoReadOnly' | t }}</p>
        }
      } @else {
        <p class="none" role="status">{{ 'loading' | t }}</p>
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
      max-width: 760px;
      margin: 0 auto;
    }
    .intro h1 {
      margin: 0 0 4px;
      font-size: 24px;
    }
    .intro p,
    .lead,
    .detail {
      margin: 0;
      color: var(--text-secondary);
    }
    .none {
      margin: 0;
      color: var(--text-secondary);
      font-size: 13px;
    }
    .progress {
      display: grid;
      gap: 8px;
    }
    .headline {
      margin: 0;
      font-size: 17px;
    }
    .meter {
      height: 10px;
      overflow: hidden;
      border-radius: 5px;
      background: var(--surface-2);
    }
    .meter span {
      display: block;
      height: 100%;
      border-radius: 5px;
      background: var(--accent);
      transition: width 0.4s ease;
    }
    .detail {
      font-size: 13px;
    }
    .bulk {
      display: grid;
      gap: 10px;
      box-shadow: 0 0 0 1px var(--accent);
    }
    .bulk-title {
      margin: 0;
      font-size: 16px;
    }
    .lead {
      font-size: 14px;
    }
    .start {
      justify-self: start;
    }
    .review {
      display: grid;
      gap: 6px;
      max-height: 420px;
      margin: 0;
      padding: 0;
      overflow-y: auto;
      list-style: none;
    }
    .review label,
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 2px 8px;
      font-size: 14px;
    }
    .review label {
      cursor: pointer;
    }
    .review input {
      align-self: center;
    }
    .mine,
    .arrow {
      color: var(--text-secondary);
    }
    .primary {
      border-color: var(--accent);
      background: var(--accent);
      color: var(--on-accent);
      font-weight: 600;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 16px;
    }
    .tabs {
      display: flex;
      gap: 4px;
      justify-self: start;
      padding: 4px;
      border-radius: 999px;
      background: var(--surface-2);
    }
    .tabs button {
      border: 0;
      border-radius: 999px;
      background: transparent;
      font-size: 14px;
    }
    .tabs .selected {
      background: var(--surface-1);
      box-shadow: 0 1px 3px rgb(0 0 0 / 15%);
      font-weight: 600;
    }
    .matched {
      display: grid;
      gap: 0;
      margin: 0;
      padding: 4px 18px;
      list-style: none;
    }
    .matched li {
      display: grid;
      gap: 8px;
      padding: 12px 0;
    }
    .matched li + li {
      border-top: 1px solid var(--border);
    }
  `,
})
export class ExercisesPage {
  readonly demo = input(false);

  private readonly api = inject(Api);
  private readonly myMuscles = inject(MyMusclesStore);
  private readonly i18n = inject(I18n);
  private readonly useDemo = effect(() => this.myMuscles.use(this.demo()));
  protected readonly exercises = httpResource<CustomExercises>(() =>
    this.api.customExercisesUrl(this.demo(), this.myMuscles.version()),
  );
  /** Every exercise with what one set counts for: previews and search of built-in ones. */
  protected readonly library = httpResource<Library>(() =>
    this.api.libraryUrl(LIBRARY_WEEKS, this.demo(), this.myMuscles.version()),
  );
  protected readonly builtIns = computed(() =>
    this.library.hasValue() ? this.library.value().exercises.filter((e) => !e.custom) : [],
  );
  protected readonly tabs: Tab[] = ['toMatch', 'matched'];
  protected readonly tab = signal<Tab>('toMatch');
  /** The matched exercise whose muscles are being changed. */
  protected readonly editing = signal<string | null>(null);

  protected readonly all = computed(() =>
    this.exercises.hasValue() ? this.exercises.value().exercises : [],
  );
  /** The most done first, as the API lists them: they change the map the most. */
  protected readonly toMatch = computed(() => this.all().filter((e) => !e.correction));
  protected readonly matched = computed(() => this.all().filter((e) => !!e.correction));
  /** Share of the custom exercises' sets that count with muscles the user confirmed. */
  protected readonly confirmedPercent = computed(() => {
    const sets = (list: CustomExercise[]) => list.reduce((sum, e) => sum + e.working_sets, 0);
    const total = sets(this.all());
    return total > 0 ? Math.round((sets(this.matched()) / total) * 100) : 0;
  });

  /** Exercises to match whose first suggestion is safe enough to accept in one go. */
  protected readonly safe = computed(() =>
    this.toMatch().filter((e) => SAFE_CONFIDENCES.has(e.suggestions[0]?.confidence)),
  );
  protected readonly safeSets = computed(() =>
    this.safe().reduce((sum, e) => sum + e.working_sets, 0),
  );
  protected readonly reviewing = signal(false);
  /** Safe matches the user rejected while reviewing them. */
  protected readonly unticked = signal<ReadonlySet<string>>(new Set());
  protected readonly ticked = computed(() =>
    this.safe().filter((e) => !this.unticked().has(e.template_id)),
  );
  protected readonly saving = signal(false);
  /** What could not be saved last: the reviewed matches, or an exercise's undo (its id). */
  protected readonly failed = signal<string | null>(null);

  protected tabKey(tab: Tab): TranslationKey {
    return `match.tab.${tab}`;
  }

  protected toggle(templateId: string): void {
    this.unticked.update((ids) => {
      const next = new Set(ids);
      if (!next.delete(templateId)) next.add(templateId);
      return next;
    });
  }

  protected matchTicked(): void {
    const corrections: Record<string, Correction> = Object.fromEntries(
      this.ticked().map((e) => [e.template_id, { same_as: e.suggestions[0].template_id }]),
    );
    this.saving.set(true);
    this.failed.set(null);
    this.api.saveCorrections(corrections).subscribe({
      next: () => {
        this.reviewing.set(false);
        this.unticked.set(new Set());
        this.exercises.reload();
      },
      complete: () => this.saving.set(false),
      error: () => {
        this.saving.set(false);
        this.failed.set('bulk');
      },
    });
  }

  protected matchedTitle(exercise: CustomExercise): string {
    const correction = exercise.correction;
    if (!correction || !('same_as' in correction)) return this.i18n.t('exercises.ownMuscles');
    const known =
      exercise.suggestions.find((s: Suggestion) => s.template_id === correction.same_as)?.title ??
      this.builtIns().find((e) => e.template_id === correction.same_as)?.title;
    return known ?? correction.same_as;
  }

  protected undo(exercise: CustomExercise): void {
    this.failed.set(null);
    this.api.deleteCorrection(exercise.template_id).subscribe({
      next: () => this.exercises.reload(),
      error: () => this.failed.set(exercise.template_id),
    });
  }

  protected edited(): void {
    this.editing.set(null);
    this.exercises.reload();
  }
}
