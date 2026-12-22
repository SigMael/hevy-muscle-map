import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  IsActiveMatchOptions,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter, map } from 'rxjs';

import { I18n, TranslatePipe, TranslationKey } from './core/i18n';
import { Updates } from './core/updates';

interface Tab {
  path: string;
  label: TranslationKey;
  icon: 'figure' | 'list' | 'target' | 'plan' | 'dumbbell';
}

const TABS: Tab[] = [
  { path: '', label: 'nav.routines', icon: 'plan' },
  { path: 'goals', label: 'nav.goals', icon: 'target' },
  { path: 'sessions', label: 'nav.sessions', icon: 'figure' },
  { path: 'muscles', label: 'nav.byMuscle', icon: 'list' },
  { path: 'exercises', label: 'nav.exercises', icon: 'dumbbell' },
];

/**
 * The shell: a top bar, and the sections as tabs (at the bottom on a phone). The demo always
 * shows the way to one's own account.
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header>
      <a class="brand" [routerLink]="link('')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#icon-figure" /></svg>
        {{ 'app.short' | t }}
      </a>
      <button
        type="button"
        class="language"
        [attr.aria-label]="'nav.languageLabel' | t"
        (click)="i18n.toggle()"
      >
        {{ 'nav.language' | t }}
      </button>
    </header>
    <nav [attr.aria-label]="'nav.label' | t">
      @for (tab of tabs; track tab.path) {
        <a
          [routerLink]="link(tab.path)"
          routerLinkActive="active"
          [routerLinkActiveOptions]="tab.path ? under : onlyThis"
          ariaCurrentWhenActive="page"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <use [attr.href]="'#icon-' + tab.icon" />
          </svg>
          <span>{{ tab.label | t }}</span>
        </a>
      }
    </nav>
    @if (demo()) {
      <p class="demo">
        {{ 'nav.demo' | t }}
        <a routerLink="/">{{ 'nav.mine' | t }} →</a>
      </p>
    }
    <main>
      <router-outlet />
    </main>
    <footer>{{ 'app.independent' | t }}</footer>

    <svg class="sprites" aria-hidden="true">
      <symbol id="icon-figure" viewBox="0 0 24 24">
        <circle cx="12" cy="4.5" r="2.5" />
        <path d="M6 8.5h12l-2.5 1.5-1 5.5 1.5 7h-2.5L12 16l-1.5 6.5H8L9.5 15.5l-1-5.5z" />
      </symbol>
      <symbol id="icon-list" viewBox="0 0 24 24">
        <rect x="3" y="5" width="13" height="3" rx="1.5" />
        <rect x="3" y="10.5" width="18" height="3" rx="1.5" />
        <rect x="3" y="16" width="8" height="3" rx="1.5" />
      </symbol>
      <symbol id="icon-target" viewBox="0 0 24 24">
        <path
          fill-rule="evenodd"
          d="M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19zm0 2.2a7.3 7.3 0 1 0 0 14.6 7.3 7.3 0 0 0 0-14.6zm0 2.8a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 2.2a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6z"
        />
      </symbol>
      <symbol id="icon-plan" viewBox="0 0 24 24">
        <path
          fill-rule="evenodd"
          d="M7 3h2v2h6V3h2v2h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2zM5 10v9h14v-9zm5.6 7.6-3-3L9 13.2l1.6 1.6 4.2-4.2 1.4 1.4z"
        />
      </symbol>
      <symbol id="icon-dumbbell" viewBox="0 0 24 24">
        <rect x="2" y="9" width="3" height="6" rx="1" />
        <rect x="5" y="6.5" width="3" height="11" rx="1" />
        <rect x="8" y="11" width="8" height="2" />
        <rect x="16" y="6.5" width="3" height="11" rx="1" />
        <rect x="19" y="9" width="3" height="6" rx="1" />
      </symbol>
    </svg>
  `,
  styleUrl: './app.css',
})
export class App {
  protected readonly i18n = inject(I18n);
  private readonly url = toSignal(
    inject(Router).events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: '/' },
  );
  protected readonly demo = computed(() => this.url().startsWith('/demo'));
  protected readonly tabs = TABS;
  /** A tab stays the current one on the pages under it... */
  protected readonly under = { exact: false };
  /** ...but every page is under the first: only its own address counts, whatever it shows. */
  protected readonly onlyThis: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored',
  };

  constructor() {
    inject(Updates).watch();
  }

  protected link(path: string): string {
    const base = this.demo() ? '/demo' : '';
    return path ? `${base}/${path}` : base || '/';
  }
}
