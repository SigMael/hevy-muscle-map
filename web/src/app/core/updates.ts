import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';

/**
 * Keeps a tab left open through a deployment working: its old code may not read the new
 * data, nor find its files any more. Coming back to the tab checks the site's version; if
 * it changed, the next page opened is loaded from the site, with the new code. Not at once:
 * what the user was doing on this page would be lost.
 */
@Injectable({ providedIn: 'root' })
export class Updates {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private outdated = false;

  watch(): void {
    this.document.addEventListener('visibilitychange', () => {
      if (this.document.visibilityState === 'visible') void this.check();
    });
    this.router.events.subscribe((event) => {
      if (this.outdated && event instanceof NavigationStart) this.load(event.url);
    });
  }

  /** The site's page names the code it runs: another name is another version. */
  async check(): Promise<void> {
    const code = this.document.querySelector('script[type="module"][src]')?.getAttribute('src');
    if (!code) return;
    try {
      const page = await fetch('index.html', { cache: 'no-store' });
      if (page.ok) this.outdated = !(await page.text()).includes(code);
    } catch {
      // Offline: the next visit will tell.
    }
  }

  /** Loads the page anew, where following a link only changes what it shows. */
  load(url: string): void {
    this.document.location.assign(url);
  }
}
