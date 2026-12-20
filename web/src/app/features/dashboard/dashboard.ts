import { HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { Api } from '../../core/api';
import { I18n, TranslatePipe } from '../../core/i18n';
import { Report } from '../../core/models';
import { ConnectPanel } from '../connect/connect';
import { BodyMap } from './body-map';
import { HevyComparison } from './hevy-comparison';
import { MuscleBars } from './muscle-bars';
import { Weightlifting } from './weightlifting';

@Component({
  selector: 'app-dashboard',
  imports: [
    TranslatePipe,
    RouterLink,
    ConnectPanel,
    BodyMap,
    MuscleBars,
    HevyComparison,
    Weightlifting,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class DashboardPage {
  /** Set by the `/demo` route: synthetic data, no account needed. */
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  private readonly api = inject(Api);

  protected readonly periods = [4, 12, 26, 52];
  protected readonly weeks = signal(12);
  protected readonly report = httpResource<Report>(() =>
    this.api.reportUrl(this.weeks(), this.demo()),
  );
  /** The last report received, kept on screen while the next one loads. */
  protected readonly shown = linkedSignal<Report | undefined, Report | undefined>({
    source: () => (this.report.hasValue() ? this.report.value() : undefined),
    computation: (next, previous) => next ?? previous?.value,
  });
  protected readonly notConnected = computed(() => this.status() === 401);
  protected readonly failed = computed(
    () => this.report.error() !== undefined && !this.notConnected(),
  );

  protected readonly setsPerWeek = computed(() => {
    const report = this.shown();
    return report ? report.working_sets / report.weeks : 0;
  });
  /** Share of the muscle volume that comes from Hevy-group estimates, in percent. */
  protected readonly estimatedPercent = computed(() => {
    const muscles = this.shown()?.muscles ?? [];
    const total = muscles.reduce((sum, m) => sum + m.sets_per_week, 0);
    const estimated = muscles.reduce((sum, m) => sum + m.sets_per_week * m.estimated_share, 0);
    return total > 0 ? Math.round((estimated / total) * 100) : 0;
  });

  protected select(weeks: number): void {
    this.weeks.set(weeks);
  }

  protected forget(): void {
    if (confirm(this.i18n.t('settings.forgetConfirm'))) {
      this.api.forgetMe().subscribe(() => this.report.reload());
    }
  }

  private status(): number | undefined {
    const error = this.report.error();
    return error instanceof HttpErrorResponse ? error.status : undefined;
  }
}
