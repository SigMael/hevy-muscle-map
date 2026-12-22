import { HttpErrorResponse } from '@angular/common/http';

import type { TranslationKey } from './i18n';

/** Why the API could not answer, as far as the user is concerned. */
export type Problem =
  /** No session, or Hevy no longer lets the app in: connect (again). */
  | 'notConnected'
  /** The first import of the workouts is not finished. */
  | 'notSynced'
  /** Connected without the permission to read routines: connect again to give it. */
  | 'routinesNotAllowed'
  | 'offline'
  | 'hevyBusy'
  | 'hevyDown'
  | 'ours';

export function problemOf(error: unknown): Problem {
  if (!(error instanceof HttpErrorResponse)) return 'ours';
  switch (error.status) {
    case 0:
      return 'offline';
    case 401:
      return 'notConnected';
    case 409:
      return 'notSynced';
  }
  switch (error.error?.error) {
    case 'routines_not_allowed':
      return 'routinesNotAllowed';
    case 'hevy_rate_limited':
      return 'hevyBusy';
    case 'hevy_unavailable':
      return 'hevyDown';
    default:
      return 'ours';
  }
}

/** Whether nothing can be shown until the user connects, or their workouts are there. */
export function isAccountProblem(error: unknown): boolean {
  const problem = problemOf(error);
  return problem === 'notConnected' || problem === 'notSynced';
}

export function problemKey(problem: Problem): TranslationKey {
  return `problem.${problem}`;
}
