import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { Api } from '../../core/api';
import { TranslatePipe, TranslationKey } from '../../core/i18n';
import { Correction, CustomExercise, Suggestion } from '../../core/models';
import { ConnectPanel } from '../connect/connect';

/** The user's custom exercises, with the built-in exercises that move the same way. */
@Component({
  selector: 'app-exercises',
  imports: [TranslatePipe, ConnectPanel],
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
        @for (exercise of exercises.value(); track exercise.template_id) {
          <article class="card">
            <header>
              <h2>{{ exercise.title }}</h2>
              <span class="sets">{{ 'exercises.sets' | t: { n: exercise.working_sets } }}</span>
            </header>
            <p class="status" [class.done]="exercise.correction">
              {{ statusKey(exercise) | t: { title: matchedTitle(exercise) } }}
            </p>
            @if (exercise.correction) {
              <button
                type="button"
                class="link-button"
                [disabled]="demo()"
                (click)="undo(exercise)"
              >
                {{ 'exercises.undo' | t }}
              </button>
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
  protected readonly exercises = httpResource<CustomExercise[]>(() =>
    this.api.customExercisesUrl(this.demo()),
  );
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
}
