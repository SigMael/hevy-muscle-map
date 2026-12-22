import { DestroyRef, Signal, inject, signal } from '@angular/core';

/** Whether the system asks for a dark theme, kept up to date. Call in an injection context. */
export function prefersDark(): Signal<boolean> {
  return matching('(prefers-color-scheme: dark)');
}

/** Whether the page is laid out for a phone, as in the stylesheets. */
export function onPhone(): Signal<boolean> {
  return matching('(max-width: 720px)');
}

function matching(media: string): Signal<boolean> {
  const query = window.matchMedia(media);
  const matches = signal(query.matches);
  const update = (event: MediaQueryListEvent) => matches.set(event.matches);
  query.addEventListener('change', update);
  inject(DestroyRef).onDestroy(() => query.removeEventListener('change', update));
  return matches.asReadonly();
}
