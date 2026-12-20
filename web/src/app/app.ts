import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';

import { I18n, TranslatePipe } from './core/i18n';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header>
      <a class="brand" [routerLink]="demo() ? '/demo' : '/'">{{ 'app.name' | t }}</a>
      <nav>
        <a
          [routerLink]="demo() ? '/demo' : '/'"
          routerLinkActive="active"
          [routerLinkActiveOptions]="{ exact: true }"
        >
          {{ 'nav.overview' | t }}
        </a>
        <a [routerLink]="demo() ? '/demo/muscles' : '/muscles'" routerLinkActive="active">
          {{ 'nav.byMuscle' | t }}
        </a>
        <a [routerLink]="demo() ? '/demo/exercises' : '/exercises'" routerLinkActive="active">
          {{ 'nav.exercises' | t }}
        </a>
        <button type="button" class="link-button" (click)="i18n.toggle()">
          {{ 'nav.language' | t }}
        </button>
      </nav>
    </header>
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
}
