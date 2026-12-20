import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { TranslatePipe } from '../../core/i18n';

/** Shown to visitors without a connected Hevy account. */
@Component({
  selector: 'app-connect',
  imports: [TranslatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="intro">
      <h1>{{ 'connect.title' | t }}</h1>
      <p class="pitch">{{ 'connect.pitch' | t }}</p>
      <div class="actions">
        <a class="primary" href="auth/login">{{ 'connect.button' | t }}</a>
        <a routerLink="/demo">{{ 'connect.demo' | t }}</a>
      </div>
    </section>
    <section class="privacy">
      <h2>{{ 'connect.privacy.title' | t }}</h2>
      <ul>
        <li>{{ 'connect.privacy.read' | t }}</li>
        <li>{{ 'connect.privacy.keep' | t }}</li>
        <li>{{ 'connect.privacy.delete' | t }}</li>
      </ul>
    </section>
  `,
  styles: `
    :host {
      display: grid;
      gap: 32px;
      max-width: 680px;
      margin: 24px auto;
    }
    h1 {
      margin: 0 0 12px;
      font-size: 32px;
      line-height: 1.2;
    }
    .pitch {
      color: var(--text-secondary);
      font-size: 17px;
      line-height: 1.5;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 20px;
      margin-top: 20px;
    }
    .actions a {
      color: var(--link);
      font-weight: 600;
    }
    .actions .primary {
      padding: 12px 20px;
      border-radius: 10px;
      background: var(--accent);
      color: var(--on-accent);
      text-decoration: none;
    }
    h2 {
      margin: 0 0 8px;
      font-size: 15px;
    }
    ul {
      margin: 0;
      padding-left: 18px;
      color: var(--text-secondary);
      line-height: 1.6;
    }
  `,
})
export class ConnectPanel {}
