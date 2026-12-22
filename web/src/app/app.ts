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
import { Icon, IconName } from './shared/icon';

interface Tab {
  path: string;
  label: TranslationKey;
  icon: IconName;
}

/** The program, what is wanted of it, what its numbers rest on; then the past. */
const TABS: Tab[] = [
  { path: '', label: 'nav.routines', icon: 'plan' },
  { path: 'goals', label: 'nav.goals', icon: 'target' },
  { path: 'exercises', label: 'nav.exercises', icon: 'dumbbell' },
  { path: 'sessions', label: 'nav.sessions', icon: 'history' },
];

/**
 * The shell: a top bar, and the sections as tabs (at the bottom on a phone). The demo always
 * shows the way to one's own account.
 */
@Component({
  selector: 'app-root',
  imports: [Icon, RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header>
      <a class="brand" [routerLink]="link('')">
        <img src="logo.svg" alt="" width="26" height="26" />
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
          <app-icon [name]="tab.icon" />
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
