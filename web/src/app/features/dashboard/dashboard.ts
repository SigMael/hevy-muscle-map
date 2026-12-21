import { HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { AdvancedMode } from '../../core/advanced';
import { Api } from '../../core/api';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { hiddenSplits } from '../../core/insights';
import { MuscleLine, Report } from '../../core/models';
import { muscleName, shortName } from '../../core/muscles';
import { MyMusclesStore } from '../../core/my-muscles';
import { Period } from '../../core/period';
import { prefersDark } from '../../core/theme';
import {
  ACCESSORY_MUSCLES,
  GROWTH_FROM,
  ZONES,
  Zone,
  muscleColor,
  zoneColor,
  zoneOf,
} from '../../core/zones';
import { AdvancedInvite } from '../../shared/advanced-invite';
import { PeriodPicker } from '../../shared/period-picker';
import { VolumeBar } from '../../shared/volume-bar';
import { ConnectPanel } from '../connect/connect';
import { Body3d } from './body-3d';
import { BodyMap } from './body-map';
import { HevyVsYou } from './hevy-vs-you';
import { InsightCards } from './insight-cards';
import { MuscleList } from './muscle-list';
import { Weightlifting } from './weightlifting';

/**
 * The overview: Hevy vs you on the group that hides the most, the figure coloured by
 * volume zone, what it means in a few cards, then every muscle as a list.
 */
@Component({
  selector: 'app-dashboard',
  imports: [
    TranslatePipe,
    ConnectPanel,
    Body3d,
    BodyMap,
    InsightCards,
    HevyVsYou,
    MuscleList,
    Weightlifting,
    PeriodPicker,
    VolumeBar,
    RouterLink,
    AdvancedInvite,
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
  protected readonly period = inject(Period);
  private readonly dark = prefersDark();

  protected readonly myMuscles = inject(MyMusclesStore);
  protected readonly advanced = inject(AdvancedMode);
  protected readonly report = httpResource<Report>(() =>
    this.api.reportUrl(this.period.weeks(), this.demo(), this.myMuscles.version()),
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
  /** The muscle picked on the figure, shown in place of the summary. */
  protected readonly selected = signal<string | null>(null);
  /** A zone picked in the legend: only its muscles keep their colour. */
  protected readonly zoneFilter = signal<Zone | null>(null);
  /** Colour by muscle, or as Hevy would: one value for each of its groups. */
  protected readonly view = signal<'muscles' | 'hevy'>('muscles');

  /** Sets per week by muscle in the current view. */
  private readonly values = computed(() => {
    const report = this.shown();
    if (!report) return new Map<string, number>();
    if (this.view() === 'muscles') {
      return new Map(report.muscles.map((m) => [m.id, m.sets_per_week]));
    }
    const groups = new Map(report.hevy_groups.map((g) => [g.group, g.sets_per_week]));
    return new Map(report.muscles.map((m) => [m.id, groups.get(m.hevy_group) ?? 0]));
  });
  protected readonly fills = computed(
    () => new Map([...this.values()].map(([id, sets]) => [id, muscleColor(id, sets, this.dark())])),
  );
  protected readonly highlighted = computed<ReadonlySet<string> | null>(() => {
    const zone = this.zoneFilter();
    if (zone === null) return null;
    return new Set(
      [...this.values()].filter(([id, sets]) => inZone(id, sets, zone)).map(([id]) => id),
    );
  });
  /** In Hevy's view each muscle merges into the Hevy group it is counted in. */
  protected readonly groups = computed<ReadonlyMap<string, string> | null>(() =>
    this.view() === 'hevy'
      ? new Map((this.shown()?.muscles ?? []).map((m) => [m.id, m.hevy_group]))
      : null,
  );
  /** What the figure says about a muscle: itself, or its Hevy group in Hevy's view. */
  protected readonly describe = computed(() => {
    const report = this.shown();
    if (this.view() === 'hevy' && report) {
      const groups = new Map(report.hevy_groups.map((g) => [g.group, g.sets_per_week]));
      return (muscle: MuscleLine) => ({
        name: this.i18n.hevyGroup(muscle.hevy_group),
        value: groups.get(muscle.hevy_group) ?? 0,
      });
    }
    return (muscle: MuscleLine) => ({
      name: shortName(muscle, this.i18n.lang()),
      value: muscle.sets_per_week,
    });
  });
  /** Hevy's view of the selected muscle: its group's one number, and what it is made of. */
  protected readonly selectedGroup = computed(() => {
    const report = this.shown();
    const muscle = this.selectedLine();
    if (this.view() !== 'hevy' || !report || !muscle) return undefined;
    return {
      key: muscle.hevy_group,
      hevy: report.hevy_groups.find((g) => g.group === muscle.hevy_group)?.sets_per_week ?? 0,
      muscles: report.muscles.filter((m) => m.hevy_group === muscle.hevy_group),
    };
  });
  private readonly hero = viewChild<ElementRef<HTMLElement>>('hero');
  /** The Hevy group that hides the most, told up front. */
  protected readonly versus = computed(() => {
    const report = this.shown();
    return report ? hiddenSplits(report.muscles, report.hevy_groups)[0] : undefined;
  });
  protected readonly selectedLine = computed<MuscleLine | undefined>(() =>
    this.shown()?.muscles.find((m) => m.id === this.selected()),
  );
  protected readonly selectedMissing = computed(() =>
    Math.max(0, Math.ceil(GROWTH_FROM - (this.selectedLine()?.sets_per_week ?? 0))),
  );

  protected readonly setsPerWeek = computed(() => {
    const report = this.shown();
    return report ? report.working_sets / report.weeks : 0;
  });
  /** How many muscles fall in each zone, most volume first. */
  protected readonly zones = computed(() => {
    const values = [...this.values()];
    return [...ZONES].reverse().map((zone) => ({
      zone,
      count: values.filter(([id, sets]) => inZone(id, sets, zone)).length,
      color: zoneColor(zone, this.dark()),
    }));
  });
  /** Small accessory muscles left untrained: neutral on the figure, not counted as lacking. */
  protected readonly restingAccessories = computed(
    () =>
      [...this.values()].filter(
        ([id, sets]) => zoneOf(sets) === 'none' && ACCESSORY_MUSCLES.has(id),
      ).length,
  );

  protected toggleZone(zone: Zone): void {
    this.selected.set(null);
    this.zoneFilter.update((current) => (current === zone ? null : zone));
  }

  protected setView(view: 'muscles' | 'hevy'): void {
    this.view.set(view);
    this.zoneFilter.set(null);
  }

  /** Hevy's view, with a muscle of the group picked: its panel shows what the group hides. */
  protected showInHevyView(muscleId: string): void {
    this.setView('hevy');
    this.selected.set(muscleId);
    this.hero()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected name(muscle: MuscleLine): string {
    return muscleName(muscle, this.i18n.lang());
  }

  protected short(muscle: MuscleLine): string {
    return shortName(muscle, this.i18n.lang());
  }

  protected zoneOf(muscle: MuscleLine): Zone {
    return zoneOf(muscle.sets_per_week);
  }

  protected zoneColorOf(muscle: MuscleLine): string {
    return muscleColor(muscle.id, muscle.sets_per_week, this.dark());
  }

  protected verdictKey(zone: Zone): TranslationKey {
    return `verdict.${zone}`;
  }

  constructor() {
    effect(() => this.myMuscles.use(this.demo()));
  }

  protected zoneKey(zone: Zone): TranslationKey {
    return `zone.${zone}`;
  }

  protected zoneRangeKey(zone: Zone): TranslationKey {
    return `zoneRange.${zone}`;
  }

  protected periodKey(): TranslationKey {
    return `period.long.${this.period.weeks()}` as TranslationKey;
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

/** Whether a muscle counts in a zone: an accessory muscle at zero is in none of them. */
function inZone(id: string, sets: number, zone: Zone): boolean {
  return zoneOf(sets) === zone && !(zone === 'none' && ACCESSORY_MUSCLES.has(id));
}
