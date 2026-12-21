import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { TranslatePipe } from '../../core/i18n';
import { problemKey, problemOf } from '../../core/problem';
import { ConnectPanel } from './connect';
import { FirstImport } from './first-import';

/**
 * What a page shows when its data did not load: the way to connect, the first import on
 * its way, or what went wrong and a button to try again.
 */
@Component({
  selector: 'app-load-problem',
  imports: [TranslatePipe, ConnectPanel, FirstImport],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (problem()) {
      @case ('notConnected') {
        <app-connect />
      }
      @case ('notSynced') {
        <app-first-import (done)="retry.emit()" />
      }
      @default {
        <div class="card message" role="alert">
          <p>{{ message() | t }}</p>
          <button type="button" (click)="retry.emit()">{{ 'error.retry' | t }}</button>
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .message {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
      box-shadow: inset 3px 0 0 var(--focus);
    }
    p {
      flex: 1 1 220px;
      margin: 0;
    }
  `,
})
export class LoadProblem {
  readonly error = input.required<unknown>();
  /** Load the page's data again. */
  readonly retry = output<void>();

  protected readonly problem = computed(() => problemOf(this.error()));
  protected readonly message = computed(() => problemKey(this.problem()));
}
