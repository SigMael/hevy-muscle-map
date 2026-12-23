import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { Api } from '../../core/api';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import {
  Correction,
  CustomExercise,
  CustomExercises,
  Library,
  Suggestion,
} from '../../core/models';
import { confirmedShare } from '../../core/program';
import { ProgramStore } from '../../core/program-store';
import { MuscleEditor } from '../../shared/muscle-editor';
import { LoadProblem } from '../connect/load-problem';
import { MatchCard } from './match-card';
import { MuscleChips } from './muscle-chips';
import { Icon } from '../../shared/icon';

/** Suggestions accepted in one go: same words, or a close match on every count. */
const SAFE_CONFIDENCES = new Set<string | undefined>(['exact', 'high']);
/** The library covers the year, like the custom exercises. */
const LIBRARY_WEEKS = 52;

type Tab = 'toMatch' | 'matched';

/**
 * The user's custom exercises: how much of the program is confirmed, every safe match to
 * review and accept in one go, then one card per exercise still to check, those of the
 * program first, and the confirmed ones, compact, to change or undo.
 */
@Component({
  selector: 'app-exercises',
  imports: [Icon, RouterLink, TranslatePipe, LoadProblem, MatchCard, MuscleChips, MuscleEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (exercises.error(); as error) {
      <app-load-problem [error]="error" (retry)="exercises.reload()" />
    } @else {
      <a class="back" [routerLink]="demo() ? '/demo' : '/'">← {{ 'muscle.back' | t }}</a>
      <header class="intro">
        <h1>{{ 'exercises.title' | t }}</h1>
        <p>{{ 'exercises.intro' | t }}</p>
      </header>
      @if (exercises.hasValue()) {
        @let referential = exercises.value().muscles;
        @if (program.sessions().length > 0) {
          <section class="card progress" aria-live="polite">
            <p class="headline">
              <strong
                ><app-icon class="title-icon" name="shield" />{{
                  'match.progress' | t: { pct: confirmedPercent() }
                }}</strong
              >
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
              {{ 'match.progressDetail' | t }}
            </p>
          </section>
        }

        @if (safe().length > 0) {
          <section class="card bulk">
            <h2 class="bulk-title">{{ 'exercises.bulkTitle' | t: { n: safe().length } }}</h2>
            <p class="lead">{{ 'exercises.bulkText' | t }}</p>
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
          @for (group of groups(); track group.title) {
            @if (group.exercises.length > 0) {
              <h2 class="group">{{ group.title | t }}</h2>
            }
            @for (exercise of group.exercises; track exercise.template_id) {
              <app-match-card
                class="card"
                [exercise]="exercise"
                [plannedSets]="plannedSets().get(exercise.template_id) ?? 0"
                [referential]="referential"
                [builtIns]="builtIns()"
                [demo]="demo()"
                (changed)="reload()"
              />
            }
          }
          @if (all().length > 0 && toMatch().length === 0) {
            <p class="none">{{ 'match.allDone' | t }}</p>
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
    .back {
      display: inline-block;
      margin-bottom: 12px;
      color: var(--link);
      font-size: 14px;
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
    .group {
      margin: 8px 0 0;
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
export class ExercisesPage implements OnInit {
  readonly demo = input(false);
  /** The template id of an exercise to show first, from the address. */
  readonly exercise = input<string>();

  protected readonly program = inject(ProgramStore);
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  /** The ids asked for once: a match changes how they count, not which they are. */
  private readonly plannedIds = computed(() => [...this.plannedSets().keys()].sort(), {
    equal: (a, b) => a.join() === b.join(),
  });
  protected readonly exercises = httpResource<CustomExercises>(() =>
    // Without the program, those done over the year can still be matched.
    this.program.loaded() || this.program.problem()
      ? this.api.customExercisesUrl(this.plannedIds(), this.demo())
      : undefined,
  );
  /** The sets of the program by exercise, those whose muscles are Hevy's own aside. */
  protected readonly plannedSets = computed(() => {
    const sets = new Map<string, number>();
    for (const exercise of this.program.sessions().flatMap((r) => r.exercises)) {
      if (exercise.source === 'curated') continue;
      const id = exercise.template_id;
      sets.set(id, (sets.get(id) ?? 0) + exercise.working_sets);
    }
    return sets;
  });
  /** Every exercise with what one set counts for: previews and search of built-in ones. */
  protected readonly library = httpResource<Library>(() =>
    this.api.libraryUrl(LIBRARY_WEEKS, this.demo()),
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
  /** The one asked for, those of the program by sets, then the others, most done first. */
  protected readonly toMatch = computed(() => {
    const rank = (e: CustomExercise) =>
      e.template_id === this.exercise() ? Infinity : (this.plannedSets().get(e.template_id) ?? 0);
    return this.all()
      .filter((e) => !e.correction)
      .sort((a, b) => (rank(a) === rank(b) ? 0 : rank(b) - rank(a)));
  });
  protected readonly groups = computed<{ title: TranslationKey; exercises: CustomExercise[] }[]>(
    () => {
      const isPlanned = (e: CustomExercise) => this.plannedSets().has(e.template_id);
      return [
        { title: 'exercises.inProgram', exercises: this.toMatch().filter(isPlanned) },
        { title: 'exercises.others', exercises: this.toMatch().filter((e) => !isPlanned(e)) },
      ];
    },
  );
  protected readonly matched = computed(() => this.all().filter((e) => !!e.correction));
  /** Rounded down: 100 % means that none is left. */
  protected readonly confirmedPercent = computed(() =>
    Math.floor(confirmedShare(this.program.sessions()) * 100),
  );

  /** Exercises to match whose first suggestion is safe enough to accept in one go. */
  protected readonly safe = computed(() =>
    this.toMatch().filter((e) => SAFE_CONFIDENCES.has(e.suggestions[0]?.confidence)),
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

  ngOnInit(): void {
    this.program.open(this.demo());
  }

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
        this.reload();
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
      next: () => this.reload(),
      error: () => this.failed.set(exercise.template_id),
    });
  }

  protected edited(): void {
    this.editing.set(null);
    this.reload();
  }

  /** A match changes the program's numbers too. */
  protected reload(): void {
    this.exercises.reload();
    this.program.reload();
  }
}
