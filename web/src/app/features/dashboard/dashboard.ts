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
import { Router } from '@angular/router';

import { Api } from '../../core/api';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { Report } from '../../core/models';
import { Period } from '../../core/period';
import { prefersDark } from '../../core/theme';
import { ZONES, Zone, zoneColor, zoneOf } from '../../core/zones';
import { PeriodPicker } from '../../shared/period-picker';
import { ConnectPanel } from '../connect/connect';
import { Body3d } from './body-3d';
import { BodyMap } from './body-map';
import { InsightCards } from './insight-cards';
import { MuscleList } from './muscle-list';
import { Weightlifting } from './weightlifting';

/**
 * The overview: the figure coloured by volume zone, what it means in a few cards, then
 * every muscle as a list.
 */
@Component({
  selector: 'app-dashboard',
  imports: [
    TranslatePipe,
    ConnectPanel,
    Body3d,
    BodyMap,
    InsightCards,
    MuscleList,
    Weightlifting,
    PeriodPicker,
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
  private readonly router = inject(Router);
  protected readonly period = inject(Period);
  private readonly dark = prefersDark();

  protected readonly report = httpResource<Report>(() =>
    this.api.reportUrl(this.period.weeks(), this.demo()),
  );
  /** Where a muscle's own page is. */
  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));
  /** The last report received, kept on screen while the next one loads. */
  protected readonly shown = linkedSignal<Report | undefined, Report | undefined>({
    source: () => (this.report.hasValue() ? this.report.value() : undefined),
    computation: (next, previous) => next ?? previous?.value,
  });
  protected readonly notConnected = computed(() => this.status() === 401);
  protected readonly failed = computed(
    () => this.report.error() !== undefined && !this.notConnected(),
  );
  /** WebGL missing: the flat front and back map instead of the 3D figure. */
  protected readonly flat = signal(false);

  protected readonly setsPerWeek = computed(() => {
    const report = this.shown();
    return report ? report.working_sets / report.weeks : 0;
  });
  /** How many muscles fall in each zone, most volume first. */
  protected readonly zones = computed(() => {
    const muscles = this.shown()?.muscles ?? [];
    return [...ZONES].reverse().map((zone) => ({
      zone,
      count: muscles.filter((m) => zoneOf(m.sets_per_week) === zone).length,
      color: zoneColor(zone, this.dark()),
    }));
  });

  protected zoneKey(zone: Zone): TranslationKey {
    return `zone.${zone}`;
  }

  protected zoneRangeKey(zone: Zone): TranslationKey {
    return `zoneRange.${zone}`;
  }

  protected periodKey(): TranslationKey {
    return `period.long.${this.period.weeks()}` as TranslationKey;
  }

  protected open(muscleId: string): void {
    this.router.navigate([this.musclesPath(), muscleId]);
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
