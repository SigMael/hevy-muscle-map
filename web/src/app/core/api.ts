import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { Correction, ImportProgress } from './models';

/** Writes to the muscle-api. Reads go through `httpResource` in the pages. */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  /** The demo files exist for each of `Period.options`. */
  /** `version`: the user's muscle list version, so a new list reloads the data. */
  reportUrl(weeks: number, demo: boolean, version = 0): string {
    return demo ? `demo/report-${weeks}.json` : `api/report?weeks=${weeks}${v(version)}`;
  }

  libraryUrl(weeks: number, demo: boolean, version = 0): string {
    return demo ? `demo/exercises-${weeks}.json` : `api/exercises?weeks=${weeks}${v(version)}`;
  }

  customExercisesUrl(demo: boolean, version = 0): string {
    return demo ? 'demo/custom-exercises.json' : `api/custom-exercises?weeks=52${v(version)}`;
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

  forgetMe(): Observable<void> {
    return this.http.delete<void>('api/me');
  }

  logout(): Observable<void> {
    return this.http.post<void>('auth/logout', null);
  }
}

function v(version: number): string {
  return version ? `&v=${version}` : '';
}
