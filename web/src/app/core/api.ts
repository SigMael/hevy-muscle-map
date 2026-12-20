import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { Correction } from './models';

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

  customExercisesUrl(demo: boolean): string {
    return demo ? 'demo/custom-exercises.json' : 'api/custom-exercises?weeks=52';
  }

  saveCorrection(templateId: string, correction: Correction): Observable<void> {
    return this.http.put<void>(`api/corrections/${encodeURIComponent(templateId)}`, correction);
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
