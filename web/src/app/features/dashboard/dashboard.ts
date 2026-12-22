import { httpResource } from '@angular/common/http';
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
import { Focus } from '../../core/focus';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { Verdict, comparisons, missingSets, verdictOf } from '../../core/insights';
import { MuscleLine, Report } from '../../core/models';
import { muscleName, shortName } from '../../core/muscles';
import { MyMusclesStore } from '../../core/my-muscles';
import { Period } from '../../core/period';
import { isAccountProblem } from '../../core/problem';
import { prefersDark } from '../../core/theme';
import { ACCESSORY_MUSCLES, ZONES, Zone, muscleColor, zoneColor, zoneOf } from '../../core/zones';
import { AdvancedInvite } from '../../shared/advanced-invite';
import { PeriodPicker } from '../../shared/period-picker';
import { VolumeBar } from '../../shared/volume-bar';
import { LoadProblem } from '../connect/load-problem';
import { Body3d } from './body-3d';
import { BodyMap } from './body-map';
import { HevyComparison } from './hevy-comparison';
import { InsightCards } from './insight-cards';
import { MuscleList } from './muscle-list';
import { WeekMap } from './week-map';
import { Weightlifting } from './weightlifting';

/** Which numbers colour the figure: one per muscle, one per Hevy group, or half and half. */
type View = 'muscles' | 'compare' | 'hevy';

/** How much of the figure each view paints as Hevy would, in percent from the left. */
const CURTAINS: Record<View, number> = { muscles: 0, compare: 50, hevy: 100 };

/**
 * The overview: the figure coloured by volume zone, next to Hevy's view of it on demand;
 * Hevy's numbers against the muscles they stand for; what it means in a few cards; how it
 * moves week after week; then every muscle as a list.
 */
@Component({
  selector: 'app-dashboard',
  imports: [
    TranslatePipe,
    LoadProblem,
    Body3d,
    BodyMap,
    InsightCards,
    HevyComparison,
    WeekMap,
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
  private readonly focus = inject(Focus);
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
  protected readonly view = signal<View>('muscles');
  /** The flat map has one paint: no half and half. */
  protected readonly views = computed<View[]>(() =>
    this.flat() ? ['muscles', 'hevy'] : ['muscles', 'compare', 'hevy'],
  );
  /** Follows the view, then the handle while comparing. */
  protected readonly curtain = linkedSignal(() => CURTAINS[this.view()]);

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
  /** What the zones count: the muscles, or Hevy's groups in its own view. */
  private readonly values = computed(() =>
    this.view() === 'hevy' ? this.hevyValues() : this.ownValues(),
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
    if (this.view() === 'muscles' || !muscle) return undefined;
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
    return report ? comparisons(report.muscles, report.hevy_groups) : [];
  });
  protected readonly selectedLine = computed<MuscleLine | undefined>(() =>
    this.shown()?.muscles.find((m) => m.id === this.selected()),
  );
  /** What to say of the selected muscle, and the sets a week it lacks to reach its target. */
  protected readonly selectedVerdict = computed(() => {
    const sets = this.selectedLine()?.sets_per_week ?? 0;
    const focused = this.focus.of(this.demo()).includes(this.selected() ?? '');
    return { key: verdictOf(sets, focused), missing: missingSets(sets, focused) };
  });

  protected readonly setsPerWeek = computed(() => {
    const report = this.shown();
    return report ? report.working_sets / report.averaged_weeks : 0;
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

  protected setView(view: View): void {
    this.view.set(view);
    this.curtain.set(CURTAINS[view]);
    this.zoneFilter.set(null);
  }

  protected viewKey(view: View): TranslationKey {
    return `view.${view}`;
  }

  /** Both paints, with a muscle of the group picked: its panel shows what the group hides. */
  protected showOnFigure(muscleId: string): void {
    this.setView(this.flat() ? 'hevy' : 'compare');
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

  protected verdictKey(verdict: Verdict): TranslationKey {
    return `verdict.${verdict}`;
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
    if (!confirm(this.i18n.t('settings.forgetConfirm'))) return;
    this.forgetFailed.set(false);
    this.api.forgetMe().subscribe({
      next: () => this.report.reload(),
      error: () => this.forgetFailed.set(true),
    });
  }

  private fillsOf(values: ReadonlyMap<string, number>): Map<string, string> {
    return new Map([...values].map(([id, sets]) => [id, muscleColor(id, sets, this.dark())]));
  }

  /** The muscles in the zone picked in the legend; null when none is. */
  private inPickedZone(values: ReadonlyMap<string, number>): ReadonlySet<string> | null {
    const zone = this.zoneFilter();
    if (zone === null) return null;
    return new Set([...values].filter(([id, sets]) => inZone(id, sets, zone)).map(([id]) => id));
  }
}

/** Whether a muscle counts in a zone: an accessory muscle at zero is in none of them. */
function inZone(id: string, sets: number, zone: Zone): boolean {
  return zoneOf(sets) === zone && !(zone === 'none' && ACCESSORY_MUSCLES.has(id));
}
