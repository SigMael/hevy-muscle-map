import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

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
  imports: [TranslatePipe, RouterLink, ConnectPanel, FirstImport],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (problem()) {
      @case ('notConnected') {
        <app-connect />
      }
      @case ('notSynced') {
        <app-first-import (done)="retry.emit()" />
      }
      @case ('routinesNotAllowed') {
        <div class="card message">
          <p>{{ message() | t }}</p>
          <a class="allow" href="auth/login">{{ 'connect.button' | t }}</a>
          <a class="instead" routerLink="/sessions">{{ 'routines.sessionsInstead' | t }}</a>
        </div>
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
    .allow {
      padding: 9px 16px;
      border-radius: 8px;
      background: var(--accent);
      color: var(--on-accent);
      font-weight: 600;
      text-decoration: none;
    }
    .instead {
      color: var(--link);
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
