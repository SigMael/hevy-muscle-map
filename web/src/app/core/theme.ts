import { DestroyRef, Signal, inject, signal } from '@angular/core';

/** Whether the system asks for a dark theme, kept up to date. Call in an injection context. */
export function prefersDark(): Signal<boolean> {
  const query = window.matchMedia('(prefers-color-scheme: dark)');
  const dark = signal(query.matches);
  const update = (event: MediaQueryListEvent) => dark.set(event.matches);
  query.addEventListener('change', update);
  inject(DestroyRef).onDestroy(() => query.removeEventListener('change', update));
  return dark.asReadonly();
}
