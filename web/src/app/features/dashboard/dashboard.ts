import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { Api } from '../../core/api';
import { isIgnored, targetOf } from '../../core/goals';
import { GoalsStore } from '../../core/goals-store';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { comparisons } from '../../core/insights';
import { MuscleLine, Report } from '../../core/models';
import { muscleName, shortName } from '../../core/muscles';
import { Period } from '../../core/period';
import { isAccountProblem } from '../../core/problem';
import { ProgramStore } from '../../core/program-store';
import { prefersDark } from '../../core/theme';
import { ZONES, Zone, muscleColor, zoneColor, zoneOf } from '../../core/zones';
import { PeriodPicker } from '../../shared/period-picker';
import { VolumeBar } from '../../shared/volume-bar';
import { LoadProblem } from '../connect/load-problem';
import { Body3d } from './body-3d';
import { BodyMap } from './body-map';
import { HevyComparison } from './hevy-comparison';
import { MuscleList } from './muscle-list';
import { WeekMap } from './week-map';
import { Icon } from '../../shared/icon';

/** Hevy's paint covers half the figure at first: both can be read at once. */
const HALF = 50;

/**
 * The workouts done: the figure coloured by volume zone, half of it as Hevy would;
 * Hevy's numbers against the muscles they stand for; how it moves week after week; then
 * every muscle as a list. What is enough, and what is even, is said of the program only.
 */
@Component({
  selector: 'app-dashboard',
  imports: [
    Icon,
    TranslatePipe,
    LoadProblem,
    Body3d,
    BodyMap,
    HevyComparison,
    WeekMap,
    MuscleList,
    PeriodPicker,
    VolumeBar,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class DashboardPage {
  /** Set by the `/demo/sessions` route: synthetic data, no account needed. */
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  private readonly api = inject(Api);
  protected readonly period = inject(Period);
  private readonly dark = prefersDark();

  private readonly goalsStore = inject(GoalsStore);
  private readonly program = inject(ProgramStore);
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
  /** What the user wants of each muscle: what is enough depends on it. */
  protected readonly goals = computed(() => this.goalsStore.of(this.demo(), this.shown()?.goals));
  protected readonly goalsPath = computed(() => (this.demo() ? '/demo/goals' : '/goals'));
  /** The page cannot show anything: nothing loaded yet, or no account to load from. */
  protected readonly blocked = computed(() => {
    const error = this.report.error();
    return !!error && (!this.shown() || isAccountProblem(error));
  });
  /** WebGL missing: the flat front and back map instead of the 3D figure. */
  protected readonly flat = signal(false);
  /** The muscle picked on the figure, shown in place of the summary. */
  protected readonly selected = signal<string | null>(null);
  /** A zone picked in the legend: only its muscles keep their colour. */
  protected readonly zoneFilter = signal<Zone | null>(null);
  /** How much of the figure is painted as Hevy would, in percent from the left. */
  protected readonly curtain = signal(HALF);
  /** Whether the muscle was picked on Hevy's side: its panel is then the group's. */
  protected readonly inHevy = signal(false);
  private readonly hevyOnly = computed(() => this.curtain() === 100);

  /** Sets per week by muscle, as Muscle Map counts them. */
  private readonly ownValues = computed(
    () => new Map((this.shown()?.muscles ?? []).map((m) => [m.id, m.sets_per_week])),
  );
  private readonly hevyNumbers = computed(
    () => new Map((this.shown()?.hevy_groups ?? []).map((g) => [g.group, g.sets_per_week])),
  );
  /** By muscle too: Hevy's one number for the group it is in. */
  private readonly hevyValues = computed(
    () =>
      new Map(
        (this.shown()?.muscles ?? []).map((m) => [m.id, this.hevyNumbers().get(m.hevy_group) ?? 0]),
      ),
  );
  /** What the zones count: the muscles, or Hevy's groups once they cover the figure. */
  private readonly values = computed(() =>
    this.hevyOnly() ? this.hevyValues() : this.ownValues(),
  );
  protected readonly fills = computed(() => this.fillsOf(this.ownValues()));
  protected readonly highlighted = computed(() => this.inPickedZone(this.ownValues()));
  /** The figure as Hevy sees it: each group one patch of one colour. */
  protected readonly hevyPaint = computed(() => ({
    fills: this.fillsOf(this.hevyValues()),
    groups: new Map((this.shown()?.muscles ?? []).map((m) => [m.id, m.hevy_group])),
    shown: this.inPickedZone(this.hevyValues()),
  }));
  /** What the figure says about a muscle: itself, or its Hevy group on Hevy's side. */
  protected readonly describe = computed(() => {
    const numbers = this.hevyNumbers();
    return (muscle: MuscleLine, hevy: boolean) =>
      hevy
        ? {
            name: this.i18n.hevyGroup(muscle.hevy_group),
            value: numbers.get(muscle.hevy_group) ?? 0,
          }
        : { name: shortName(muscle, this.i18n.lang()), value: muscle.sets_per_week };
  });
  /** The selected muscle's Hevy group: its one number, and what it is made of. */
  protected readonly selectedGroup = computed(() => {
    const muscle = this.selectedLine();
    if (!this.inHevy() || !muscle) return undefined;
    return {
      key: muscle.hevy_group,
      hevy: this.hevyNumbers().get(muscle.hevy_group) ?? 0,
      muscles: this.shown()!.muscles.filter((m) => m.hevy_group === muscle.hevy_group),
    };
  });
  protected readonly forgetFailed = signal(false);
  private readonly hero = viewChild<ElementRef<HTMLElement>>('hero');
  /** Hevy's numbers against the muscles they stand for, the most telling group first. */
  protected readonly comparisons = computed(() => {
    const report = this.shown();
    return report ? comparisons(report.muscles, report.hevy_groups, this.goals()) : [];
  });
  protected readonly selectedLine = computed<MuscleLine | undefined>(() =>
    this.shown()?.muscles.find((m) => m.id === this.selected()),
  );
  protected readonly estimatedPercent = computed(() => {
    const muscles = this.shown()?.muscles ?? [];
    const total = muscles.reduce((sum, m) => sum + m.sets_per_week, 0);
    const estimated = muscles.reduce((sum, m) => sum + m.sets_per_week * m.estimated_share, 0);
    return total > 0 ? Math.round((estimated / total) * 100) : 0;
  });
  /** Sets left out of the map because Hevy's group says nothing about muscles. */
  protected readonly notCountedPercent = computed(() => {
    const report = this.shown();
    if (!report || report.working_sets === 0) return 0;
    const sets = report.not_attributed
      .filter((line) => line.reason === 'no_muscle_group')
      .reduce((sum, line) => sum + line.sets, 0);
    return Math.round((sets / report.working_sets) * 100);
  });
  protected readonly exercisesPath = computed(() =>
    this.demo() ? '/demo/exercises' : '/exercises',
  );
  /** The target of each muscle that has one, by id. */
  protected readonly targets = computed(() => {
    const goals = this.goals();
    return new Map((this.shown()?.muscles ?? []).map((m) => [m.id, targetOf(goals, m.id)]));
  });

  protected readonly setsPerWeek = computed(() => {
    const report = this.shown();
    return report ? report.working_sets / report.averaged_weeks : 0;
  });
  /** Sets of snatches, cleans and jerks, which count for no muscle. */
  protected readonly liftingSets = computed(
    () => this.shown()?.not_attributed.find((l) => l.reason === 'weightlifting')?.sets ?? 0,
  );
  /** How many muscles fall in each zone, most volume first. */
  protected readonly zones = computed(() => {
    const values = [...this.values()];
    return [...ZONES].reverse().map((zone) => ({
      zone,
      count: values.filter(([id, sets]) => this.inZone(id, sets, zone)).length,
      color: zoneColor(zone, this.dark()),
    }));
  });
  /** Ignored muscles left untrained: neutral on the figure, not counted as lacking. */
  protected readonly restingIgnored = computed(
    () =>
      [...this.values()].filter(
        ([id, sets]) => zoneOf(sets) === 'none' && isIgnored(this.goals(), id),
      ).length,
  );

  protected toggleZone(zone: Zone): void {
    this.selected.set(null);
    this.zoneFilter.update((current) => (current === zone ? null : zone));
  }

  /** Without WebGL: the flat map wears one paint at a time. */
  protected showFlat(hevy = false): void {
    this.flat.set(true);
    this.curtain.set(hevy ? 100 : 0);
    this.inHevy.set(hevy);
    this.zoneFilter.set(null);
  }

  /** Both paints, with a muscle of the group picked: its panel shows what the group hides. */
  protected showOnFigure(muscleId: string): void {
    if (this.flat()) this.showFlat(true);
    else this.curtain.set(HALF);
    this.inHevy.set(true);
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
    return this.colorOf(muscle.id, muscle.sets_per_week);
  }

  protected isIgnored(muscle: MuscleLine): boolean {
    return isIgnored(this.goals(), muscle.id);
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
    if (!confirm(this.i18n.t('settings.forgetConfirm'))) return;
    this.forgetFailed.set(false);
    this.api.forgetMe().subscribe({
      next: () => {
        this.goalsStore.forget();
        this.program.forget();
        this.report.reload();
      },
      error: () => this.forgetFailed.set(true),
    });
  }

  private fillsOf(values: ReadonlyMap<string, number>): Map<string, string> {
    return new Map([...values].map(([id, sets]) => [id, this.colorOf(id, sets)]));
  }

  /** The muscles in the zone picked in the legend; null when none is. */
  private inPickedZone(values: ReadonlyMap<string, number>): ReadonlySet<string> | null {
    const zone = this.zoneFilter();
    if (zone === null) return null;
    return new Set(
      [...values].filter(([id, sets]) => this.inZone(id, sets, zone)).map(([id]) => id),
    );
  }

  private colorOf(id: string, sets: number): string {
    return muscleColor(sets, isIgnored(this.goals(), id), this.dark());
  }

  /** Whether a muscle counts in a zone: an ignored one at zero is in none of them. */
  private inZone(id: string, sets: number, zone: Zone): boolean {
    return zoneOf(sets) === zone && !(zone === 'none' && isIgnored(this.goals(), id));
  }
}
