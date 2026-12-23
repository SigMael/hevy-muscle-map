import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';

import { Api } from '../../core/api';
import { isIgnored } from '../../core/goals';
import { GoalsStore } from '../../core/goals-store';
import { I18n, TranslatePipe } from '../../core/i18n';
import { comparisons } from '../../core/insights';
import { MuscleLine, Report } from '../../core/models';
import { shortName } from '../../core/muscles';
import { Period } from '../../core/period';
import { isAccountProblem } from '../../core/problem';
import { ProgramStore } from '../../core/program-store';
import { prefersDark } from '../../core/theme';
import { muscleColor } from '../../core/zones';
import { PeriodPicker } from '../../shared/period-picker';
import { LoadProblem } from '../connect/load-problem';
import { Body3d } from './body-3d';
import { BodyMap } from './body-map';
import { HevyComparison } from './hevy-comparison';
import { PlannedDone } from './planned-done';

/** Hevy's paint covers half the figure: both can be read at once. */
const HALF = 50;

/**
 * The workouts done: whether they follow the program, then what Hevy's one number a group
 * hides, on the figure and group by group.
 */
@Component({
  selector: 'app-dashboard',
  imports: [TranslatePipe, LoadProblem, Body3d, BodyMap, HevyComparison, PeriodPicker, PlannedDone],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class DashboardPage implements OnInit {
  /** Set by the `/demo/sessions` route: synthetic data, no account needed. */
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  private readonly api = inject(Api);
  private readonly period = inject(Period);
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
  /** What the user wants of each muscle: those they ignore are left aside. */
  protected readonly goals = computed(() => this.goalsStore.of(this.demo(), this.shown()?.goals));
  /** The page cannot show anything: nothing loaded yet, or no account to load from. */
  protected readonly blocked = computed(() => {
    const error = this.report.error();
    return !!error && (!this.shown() || isAccountProblem(error));
  });
  /** What the program plans; nothing without a saved routine: past workouts stand in for it. */
  protected readonly planned = computed(() =>
    this.program.loaded() && !this.program.recent() && this.program.sessions().length > 0
      ? this.program.muscles()
      : undefined,
  );

  protected readonly cycleDays = this.program.cycleDays;

  /** WebGL missing: the flat front and back map instead of the 3D figure. */
  protected readonly flat = signal(false);
  protected readonly selected = signal<string | null>(null);
  /** How much of the figure is painted as Hevy would, in percent from the left. */
  protected readonly curtain = signal(HALF);
  /** Whether the muscle was picked on Hevy's side: what is said is then of the group. */
  protected readonly inHevy = signal(false);
  private readonly figure = viewChild<ElementRef<HTMLElement>>('figure');

  private readonly hevyNumbers = computed(
    () => new Map((this.shown()?.hevy_groups ?? []).map((g) => [g.group, g.sets_per_week])),
  );
  protected readonly fills = computed(() => this.fillsOf((m) => m.sets_per_week));
  /** The figure as Hevy sees it: each group one patch of one colour. */
  protected readonly hevyPaint = computed(() => ({
    fills: this.fillsOf((m) => this.hevyNumbers().get(m.hevy_group) ?? 0),
    groups: new Map((this.shown()?.muscles ?? []).map((m) => [m.id, m.hevy_group])),
    shown: null,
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
  /** Hevy's numbers against the muscles they stand for, the most telling group first. */
  protected readonly comparisons = computed(() => {
    const report = this.shown();
    return report ? comparisons(report.muscles, report.hevy_groups, this.goals()) : [];
  });
  /** Sets of snatches, cleans and jerks, which count for no muscle. */
  protected readonly liftingSets = computed(
    () => this.shown()?.not_attributed.find((l) => l.reason === 'weightlifting')?.sets ?? 0,
  );

  ngOnInit(): void {
    this.program.open(this.demo());
  }

  /** Both paints, with a muscle of the group picked. */
  protected showOnFigure(muscleId: string): void {
    this.curtain.set(HALF);
    this.inHevy.set(true);
    this.selected.set(muscleId);
    this.figure()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private fillsOf(setsOf: (muscle: MuscleLine) => number): Map<string, string> {
    return new Map(
      (this.shown()?.muscles ?? []).map((m) => [
        m.id,
        muscleColor(setsOf(m), isIgnored(this.goals(), m.id), this.dark()),
      ]),
    );
  }
}
