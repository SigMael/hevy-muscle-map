import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';

import { Api } from '../../core/api';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { Correction, CustomExercise, CustomExercises, Suggestion } from '../../core/models';
import { byWeight, levelOf, muscleName } from '../../core/muscles';
import { MuscleEditor } from '../../shared/muscle-editor';
import { ConnectPanel } from '../connect/connect';

/**
 * The user's custom exercises, with the built-in exercises that move the same way, or an
 * editor to choose their muscles by hand.
 */
@Component({
  selector: 'app-exercises',
  imports: [TranslatePipe, ConnectPanel, MuscleEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (notConnected()) {
      <app-connect />
    } @else {
      <h1>{{ 'exercises.title' | t }}</h1>
      <p class="intro">{{ 'exercises.intro' | t }}</p>
      @if (demo()) {
        <p class="badge">{{ 'exercises.demoReadOnly' | t }}</p>
      }
      @if (exercises.hasValue()) {
        @let referential = exercises.value().muscles;
        @for (exercise of exercises.value().exercises; track exercise.template_id) {
          <article class="card">
            <header>
              <h2>{{ exercise.title }}</h2>
              <span class="sets">{{ 'exercises.sets' | t: { n: exercise.working_sets } }}</span>
            </header>
            <p class="status" [class.done]="exercise.correction">
              {{ statusKey(exercise) | t: { title: matchedTitle(exercise) } }}
            </p>
            @if (countsFor(exercise, referential); as list) {
              <p class="counts">{{ 'exercises.countsFor' | t: { list } }}</p>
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
            } @else if (exercise.correction) {
              <div class="actions">
                @if ('muscles' in exercise.correction) {
                  <button
                    type="button"
                    class="link-button"
                    (click)="editing.set(exercise.template_id)"
                  >
                    {{ 'exercises.editMuscles' | t }}
                  </button>
                }
                <button
                  type="button"
                  class="link-button"
                  [disabled]="demo()"
                  (click)="undo(exercise)"
                >
                  {{ 'exercises.undo' | t }}
                </button>
              </div>
            } @else if (exercise.suggestions.length === 0) {
              <p class="none">{{ 'exercises.none' | t }}</p>
            } @else {
              <ul class="suggestions">
                @for (suggestion of exercise.suggestions; track suggestion.template_id) {
                  <li>
                    <button type="button" [disabled]="demo()" (click)="use(exercise, suggestion)">
                      {{ 'exercises.use' | t: { title: suggestion.title } }}
                    </button>
                    <span class="confidence">{{ confidenceKey(suggestion) | t }}</span>
                  </li>
                }
              </ul>
            }
            @if (!exercise.correction && editing() !== exercise.template_id) {
              <button
                type="button"
                class="link-button choose"
                (click)="editing.set(exercise.template_id)"
              >
                {{ 'exercises.chooseMuscles' | t }}
              </button>
            }
          </article>
        } @empty {
          <p class="none">{{ 'exercises.empty' | t }}</p>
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
    }
    h1 {
      margin: 0;
      font-size: 24px;
    }
    .intro,
    .none,
    .sets,
    .confidence {
      color: var(--text-secondary);
    }
    .intro {
      margin: 0 0 8px;
    }
    .badge {
      justify-self: start;
      margin: 0;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--surface-2);
      color: var(--text-secondary);
      font-size: 12px;
    }
    .card {
      padding: 16px 18px;
      border-radius: 12px;
      background: var(--surface-1);
      box-shadow: 0 0 0 1px var(--border);
    }
    header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: baseline;
      gap: 4px 12px;
    }
    h2 {
      margin: 0;
      font-size: 16px;
    }
    .sets,
    .confidence {
      font-size: 13px;
    }
    .status {
      margin: 6px 0;
      font-size: 14px;
    }
    .counts {
      margin: 0 0 6px;
      color: var(--text-secondary);
      font-size: 13px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
    }
    .choose {
      margin-top: 10px;
    }
    .status.done::before {
      content: '✓ ';
      font-weight: 700;
    }
    .suggestions {
      display: grid;
      gap: 6px;
      margin: 8px 0 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
  `,
})
export class ExercisesPage {
  readonly demo = input(false);

  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  protected readonly exercises = httpResource<CustomExercises>(() =>
    this.api.customExercisesUrl(this.demo()),
  );
  /** The exercise whose muscles are being chosen. */
  protected readonly editing = signal<string | null>(null);
  protected readonly notConnected = computed(() => {
    const error = this.exercises.error();
    return error instanceof HttpErrorResponse && error.status === 401;
  });

  protected statusKey(exercise: CustomExercise): TranslationKey {
    if (!exercise.correction) return 'exercises.estimated';
    return 'same_as' in exercise.correction ? 'exercises.matched' : 'exercises.ownMuscles';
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

  /** "Brachialis (target), Biceps brachii (synergist)…", in the current language. */
  protected countsFor(exercise: CustomExercise, referential: CustomExercises['muscles']): string {
    return byWeight(exercise.muscles, referential)
      .map((muscle) => {
        const level = this.i18n.t(`level.${levelOf(exercise.muscles[muscle.id])}`);
        return `${muscleName(muscle, this.i18n.lang())} (${level.toLocaleLowerCase(this.i18n.lang())})`;
      })
      .join(', ');
  }
}
