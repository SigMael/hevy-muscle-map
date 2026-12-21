import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Api } from '../../core/api';
import { TranslatePipe } from '../../core/i18n';
import { ImportProgress } from '../../core/models';
import { problemKey, problemOf } from '../../core/problem';

const WORKOUTS_PER_PAGE = 10;

/**
 * The first import of a user's workouts: asks the API to carry on, step after step, until
 * everything is there. What was read is kept: after a failure, it resumes from there.
 */
@Component({
  selector: 'app-first-import',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card">
      <h1>{{ 'import.title' | t }}</h1>
      <p>{{ 'import.text' | t }}</p>
      <div
        class="meter"
        role="progressbar"
        [attr.aria-label]="'import.title' | t"
        [attr.aria-valuenow]="percent()"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <span [style.width.%]="percent()"></span>
      </div>
      @if (error(); as reason) {
        <div class="failed" role="alert">
          <p>{{ problemKey(problemOf(reason)) | t }} {{ 'import.kept' | t }}</p>
          <button type="button" (click)="carryOn()">{{ 'import.resume' | t }}</button>
        </div>
      } @else {
        <p class="count">
          @if (total() > 0) {
            {{ 'import.progress' | t: { read: read(), total: total() } }}
          } @else {
            {{ 'import.starting' | t }}
          }
        </p>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
      max-width: 560px;
      margin: 24px auto;
    }
    .card {
      display: grid;
      gap: 12px;
    }
    h1,
    p {
      margin: 0;
    }
    h1 {
      font-size: 22px;
    }
    p {
      color: var(--text-secondary);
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
      background: var(--series-1);
      transition: width 600ms ease;
    }
    .count {
      font-size: 13px;
      font-variant-numeric: tabular-nums;
    }
    .failed {
      display: grid;
      justify-items: start;
      gap: 10px;
    }
    .failed p {
      color: var(--text-primary);
    }
  `,
})
export class FirstImport {
  /** Everything is there, or the user has to connect again: load the page. */
  readonly done = output<void>();

  private readonly api = inject(Api);
  private readonly destroyed = inject(DestroyRef);
  private readonly progress = signal<ImportProgress | null>(null);
  protected readonly error = signal<unknown>(null);
  protected readonly problemOf = problemOf;
  protected readonly problemKey = problemKey;

  protected readonly percent = computed(() => {
    const progress = this.progress();
    if (!progress?.page_count) return 0;
    return Math.round((progress.pages_read / progress.page_count) * 100);
  });
  /** Rounded up to the page: Hevy counts pages, not workouts. */
  protected readonly read = computed(() => (this.progress()?.pages_read ?? 0) * WORKOUTS_PER_PAGE);
  protected readonly total = computed(() => (this.progress()?.page_count ?? 0) * WORKOUTS_PER_PAGE);

  constructor() {
    this.carryOn();
  }

  protected carryOn(): void {
    this.error.set(null);
    this.api
      .carryOnImport()
      .pipe(takeUntilDestroyed(this.destroyed))
      .subscribe({
        next: (progress) => {
          if (progress.done) {
            this.done.emit();
          } else {
            this.progress.set(progress);
            this.carryOn();
          }
        },
        error: (error) => {
          if (problemOf(error) === 'notConnected') this.done.emit();
          else this.error.set(error);
        },
      });
  }
}
