import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';

import { AdvancedMode } from '../core/advanced';
import { TranslatePipe } from '../core/i18n';

/** Offers the advanced mode to those who want more, without getting in anyone's way. */
@Component({
  selector: 'app-advanced-invite',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card invite">
      <h2>{{ 'advanced.inviteTitle' | t }}</h2>
      <p>{{ 'advanced.inviteText' | t }}</p>
      <button type="button" class="primary" (click)="turnOn()">
        {{ 'advanced.turnOn' | t }}
      </button>
    </section>
  `,
  styles: `
    .invite {
      display: grid;
      justify-items: start;
      gap: 10px;
    }

    h2,
    p {
      margin: 0;
    }

    h2 {
      font-size: 17px;
    }

    p {
      color: var(--text-secondary);
      font-size: 14px;
      line-height: 1.45;
    }

    .primary {
      padding: 9px 16px;
      border: none;
      border-radius: 10px;
      background: var(--text-primary);
      color: var(--surface-1);
      font-weight: 600;
    }
  `,
})
export class AdvancedInvite {
  private readonly advanced = inject(AdvancedMode);
  private readonly router = inject(Router);

  protected turnOn(): void {
    this.advanced.set(true);
    this.router.navigate(['/customize']);
  }
}
