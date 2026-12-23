import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Api } from '../../core/api';
import { GoalsStore } from '../../core/goals-store';
import { I18n, TranslatePipe } from '../../core/i18n';
import { ProgramStore } from '../../core/program-store';

/** What is only needed now and then: the custom exercises, and leaving with one's data. */
@Component({
  selector: 'app-account-links',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a [routerLink]="demo() ? '/demo/exercises' : '/exercises'">{{ 'exercises.title' | t }}</a>
    @if (!demo()) {
      <button type="button" class="link-button" (click)="forget()">
        {{ 'settings.forget' | t }}
      </button>
      @if (failed()) {
        <p class="failure" role="alert">{{ 'settings.forgetFailed' | t }}</p>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 12px 24px;
      margin-top: 24px;
    }
    a {
      color: var(--link);
      font-size: 14px;
    }
  `,
})
export class AccountLinks {
  readonly demo = input(false);

  private readonly i18n = inject(I18n);
  private readonly api = inject(Api);
  private readonly goals = inject(GoalsStore);
  private readonly program = inject(ProgramStore);
  protected readonly failed = signal(false);

  protected forget(): void {
    if (!confirm(this.i18n.t('settings.forgetConfirm'))) return;
    this.failed.set(false);
    this.api.forgetMe().subscribe({
      next: () => {
        this.goals.forget();
        this.program.forget();
        // Nothing is left to read: the page offers to connect.
        this.program.open(this.demo());
      },
      error: () => this.failed.set(true),
    });
  }
}
