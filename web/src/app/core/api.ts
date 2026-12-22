import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { Goals } from './goals';
import { Correction, ImportProgress } from './models';

/** Writes to the muscle-api. Reads go through `httpResource` in the pages. */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  /** The demo files exist for each of `Period.options`. */
  reportUrl(weeks: number, demo: boolean): string {
    return demo ? `demo/report-${weeks}.json` : `api/report?weeks=${weeks}`;
  }

  libraryUrl(weeks: number, demo: boolean): string {
    return demo ? `demo/exercises-${weeks}.json` : `api/exercises?weeks=${weeks}`;
  }

  /** Those done over the year, and those of `planned` (template ids) even if never done. */
  customExercisesUrl(planned: string[], demo: boolean): string {
    if (demo) return 'demo/custom-exercises.json';
    const url = 'api/custom-exercises?weeks=52';
    return planned.length > 0 ? `${url}&planned=${planned.map(encodeURIComponent).join()}` : url;
  }

  routinesUrl(demo: boolean): string {
    return demo ? 'demo/routines.json' : 'api/routines';
  }

  /** Reads some more of the user's workouts from Hevy, during the first import. */
  carryOnImport(): Observable<ImportProgress> {
    return this.http.post<ImportProgress>('api/sync', null);
  }

  saveCorrection(templateId: string, correction: Correction): Observable<void> {
    return this.http.put<void>(`api/corrections/${encodeURIComponent(templateId)}`, correction);
  }

  /** Several corrections at once, by template id: all are saved, or none. */
  saveCorrections(corrections: Record<string, Correction>): Observable<void> {
    return this.http.put<void>('api/corrections', corrections);
  }

  deleteCorrection(templateId: string): Observable<void> {
    return this.http.delete<void>(`api/corrections/${encodeURIComponent(templateId)}`);
  }

  saveGoals(goals: Goals): Observable<void> {
    return this.http.put<void>('api/goals', goals);
  }

  forgetMe(): Observable<void> {
    return this.http.delete<void>('api/me');
  }

  logout(): Observable<void> {
    return this.http.post<void>('auth/logout', null);
  }
}
