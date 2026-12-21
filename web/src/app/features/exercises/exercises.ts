import { HttpErrorResponse, httpResource } from '@angular/common/http';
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
  MuscleInfo,
  Suggestion,
} from '../../core/models';
import { byWeight, shortName } from '../../core/muscles';
import { MyMusclesStore } from '../../core/my-muscles';
import { LevelDots } from '../../shared/level-dots';
import { MuscleEditor } from '../../shared/muscle-editor';
import { ConnectPanel } from '../connect/connect';

/** Suggestions accepted in one go: same words, or a close match on every count. */
const SAFE_CONFIDENCES = new Set<string | undefined>(['exact', 'high']);

/**
 * The user's custom exercises: those still estimated first, each with the closest built-in
 * exercise one tap away, or an editor to choose its muscles, and every safe match to
 * review and accept in one go; then those already matched.
 */
@Component({
  selector: 'app-exercises',
  imports: [TranslatePipe, ConnectPanel, MuscleEditor, LevelDots],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (notConnected()) {
      <app-connect />
    } @else {
      <header class="intro">
        <h1>{{ 'exercises.title' | t }}</h1>
        <p>{{ 'exercises.intro' | t }}</p>
      </header>
      @if (exercises.hasValue()) {
        @let referential = exercises.value().muscles;
        @if (safe().length > 0) {
          <section class="card bulk">
            <h3>{{ 'exercises.bulkTitle' | t: { n: safe().length } }}</h3>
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
                      <span class="confidence">{{
                        confidenceKey(exercise.suggestions[0]) | t
                      }}</span>
                    </label>
                  </li>
                }
              </ul>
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
        @if (toMatch().length > 0) {
          <h2>{{ 'exercises.toMatch' | t: { n: toMatch().length } }}</h2>
          @for (exercise of toMatch(); track exercise.template_id) {
            <article class="card">
              <header>
                <h3>{{ exercise.title }}</h3>
                <span class="sets">{{ 'exercises.sets' | t: { n: exercise.working_sets } }}</span>
              </header>
              @if (exercise.suggestions[0]; as best) {
                <div class="best">
                  <div>
                    <span class="label">{{ 'exercises.looksLike' | t }}</span>
                    <strong>{{ best.title }}</strong>
                    <span class="confidence">{{ confidenceKey(best) | t }}</span>
                  </div>
                  <button
                    type="button"
                    class="primary"
                    [disabled]="demo()"
                    (click)="use(exercise, best)"
                  >
                    {{ 'exercises.useIt' | t }}
                  </button>
                </div>
                @if (exercise.suggestions.length > 1) {
                  <p class="others">
                    {{ 'exercises.or' | t }}
                    @for (
                      other of exercise.suggestions.slice(1);
                      track other.template_id;
                      let last = $last
                    ) {
                      <button
                        type="button"
                        class="link-button"
                        [disabled]="demo()"
                        (click)="use(exercise, other)"
                      >
                        {{ other.title }}
                      </button>
                      @if (!last) {
                        <span> · </span>
                      }
                    }
                  </p>
                }
              } @else {
                <p class="none">{{ 'exercises.none' | t }}</p>
              }
              @if (exercise.source === 'none') {
                <p class="not-counted">{{ 'exercises.notCounted' | t }}</p>
              } @else {
                <p class="counts">
                  <span class="label">{{ countsLabel(exercise) }}</span>
                  @for (muscle of countsFor(exercise, referential); track muscle.id) {
                    <span class="chip"
                      >{{ name(muscle) }} <app-level-dots [weight]="exercise.muscles[muscle.id]"
                    /></span>
                  }
                </p>
              }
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
                <button
                  type="button"
                  class="link-button"
                  (click)="editing.set(exercise.template_id)"
                >
                  {{ 'exercises.chooseMuscles' | t }}
                </button>
              }
            </article>
          }
        }
        @if (matched().length > 0) {
          <h2>{{ 'exercises.matchedTitle' | t: { n: matched().length } }}</h2>
          @for (exercise of matched(); track exercise.template_id) {
            <article class="card matched">
              <header>
                <h3>{{ exercise.title }}</h3>
                <span class="sets">{{ 'exercises.sets' | t: { n: exercise.working_sets } }}</span>
              </header>
              <p class="status">
                ✓ {{ statusKey(exercise) | t: { title: matchedTitle(exercise) } }}
              </p>
              <p class="counts">
                @for (muscle of countsFor(exercise, referential); track muscle.id) {
                  <span class="chip"
                    >{{ name(muscle) }} <app-level-dots [weight]="exercise.muscles[muscle.id]"
                  /></span>
                }
              </p>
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
              }
            </article>
          }
        }
        @if (exercises.value().exercises.length === 0) {
          <p class="none">{{ 'exercises.empty' | t }}</p>
        }
        @if (demo()) {
          <p class="none">{{ 'exercises.demoReadOnly' | t }}</p>
        }
      } @else if (!exercises.error()) {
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
    .intro p {
      margin: 0;
      color: var(--text-secondary);
    }
    h2 {
      margin: 12px 0 0;
      color: var(--text-secondary);
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .card {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
      padding: 16px 18px;
    }
    .card > header {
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
    .confidence,
    .label,
    .none {
      color: var(--text-secondary);
      font-size: 13px;
    }
    .none {
      margin: 0;
    }
    .best {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--surface-2);
    }
    .best > div {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 2px 8px;
    }
    .primary {
      border-color: var(--accent);
      background: var(--accent);
      color: var(--on-accent);
      font-weight: 600;
    }
    .primary:hover:not(:disabled) {
      background: var(--accent);
      opacity: 0.85;
    }
    .others,
    .status {
      margin: 0;
      font-size: 13px;
    }
    .others {
      color: var(--text-secondary);
    }
    .others .link-button {
      font-size: 13px;
    }
    .counts {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin: 0;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 9px;
      border-radius: 999px;
      box-shadow: 0 0 0 1px var(--border);
      font-size: 13px;
    }
    .card > .link-button {
      justify-self: start;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
    }
    .matched {
      gap: 8px;
    }
    .not-counted {
      margin: 0;
      padding: 8px 12px;
      border-radius: 10px;
      background: var(--surface-2);
      box-shadow: inset 3px 0 0 #dc3c3d;
      font-size: 13px;
    }
    .bulk {
      box-shadow: 0 0 0 1px var(--accent);
    }
    .bulk .lead {
      margin: 0;
      color: var(--text-secondary);
      font-size: 14px;
    }
    .bulk .start {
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
    .review label {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 2px 8px;
      font-size: 14px;
      cursor: pointer;
    }
    .review input {
      align-self: center;
    }
    .review .mine,
    .review .arrow {
      color: var(--text-secondary);
    }
  `,
})
export class ExercisesPage {
  readonly demo = input(false);

  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  private readonly myMuscles = inject(MyMusclesStore);
  private readonly useDemo = effect(() => this.myMuscles.use(this.demo()));
  protected readonly exercises = httpResource<CustomExercises>(() =>
    this.api.customExercisesUrl(this.demo(), this.myMuscles.version()),
  );
  protected readonly notConnected = computed(() => {
    const error = this.exercises.error();
    return error instanceof HttpErrorResponse && error.status === 401;
  });
  /** The exercise whose muscles are being chosen. */
  protected readonly editing = signal<string | null>(null);

  private readonly all = computed(() =>
    this.exercises.hasValue() ? this.exercises.value().exercises : [],
  );
  protected readonly toMatch = computed(() => this.all().filter((e) => !e.correction));
  protected readonly matched = computed(() => this.all().filter((e) => !!e.correction));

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

  protected name(muscle: MuscleInfo): string {
    return shortName(muscle, this.i18n.lang());
  }

  protected countsFor(exercise: CustomExercise, referential: MuscleInfo[]): MuscleInfo[] {
    return byWeight(exercise.muscles, referential);
  }

  protected countsLabel(exercise: CustomExercise): string {
    const guess = exercise.suggestions[0];
    return exercise.source === 'guess' && guess
      ? this.i18n.t('exercises.countedAs', { title: guess.title })
      : this.i18n.t('exercises.fromGroups');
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
    this.api.saveCorrections(corrections).subscribe({
      next: () => {
        this.reviewing.set(false);
        this.unticked.set(new Set());
        this.exercises.reload();
      },
      complete: () => this.saving.set(false),
      error: () => this.saving.set(false),
    });
  }

  protected statusKey(exercise: CustomExercise): TranslationKey {
    return exercise.correction && 'same_as' in exercise.correction
      ? 'exercises.matched'
      : 'exercises.ownMuscles';
  }

  protected matchedTitle(exercise: CustomExercise): string {
    const correction = exercise.correction;
    if (!correction || !('same_as' in correction)) return '';
    const suggested = exercise.suggestions.find((s) => s.template_id === correction.same_as);
    return suggested?.title ?? correction.same_as;
  }

  protected confidenceKey(suggestion: Suggestion): TranslationKey {
    return `confidence.${suggestion.confidence}`;
  }

  protected use(exercise: CustomExercise, suggestion: Suggestion): void {
    const correction: Correction = { same_as: suggestion.template_id };
    this.api
      .saveCorrection(exercise.template_id, correction)
      .subscribe(() => this.exercises.reload());
  }

  protected undo(exercise: CustomExercise): void {
    this.api.deleteCorrection(exercise.template_id).subscribe(() => this.exercises.reload());
  }

  protected edited(): void {
    this.editing.set(null);
    this.exercises.reload();
  }
}
