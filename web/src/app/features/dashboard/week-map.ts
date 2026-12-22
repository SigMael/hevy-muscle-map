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

import { Goals, categoryOf } from '../../core/goals';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { movers, trendOf } from '../../core/insights';
import { MuscleLine, Report } from '../../core/models';
import { shortName } from '../../core/muscles';
import { prefersDark } from '../../core/theme';
import { ZONES, zoneColor, zoneOf } from '../../core/zones';
import { Icon } from '../../shared/icon';

/** Below this many sets a week, a muscle's volume did not really move. */
const STEADY = 0.5;

/** The week read out, and the muscle when a cell of the map was picked. */
interface Cell {
  week: number;
  muscle?: string;
}

/**
 * Muscles by weeks: each cell a week of a muscle in its zone's colour, all sets of the week
 * as bars above, and on the right whether the volume went up or down.
 */
@Component({
  selector: 'app-week-map',
  imports: [Icon, TranslatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './week-map.html',
  styleUrl: './week-map.css',
})
export class WeekMap {
  readonly report = input.required<Report>();
  readonly goals = input.required<Goals>();
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  private readonly dark = prefersDark();

  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));
  /** Every muscle rather than those worth looking at first. */
  protected readonly all = signal(false);
  protected readonly half = computed(() => Math.floor(this.report().by_week.length / 2));

  protected readonly rows = computed(() => {
    const { muscles } = this.report();
    const goals = this.goals();
    return (this.all() ? muscles : movers(muscles, goals)).map((muscle) => ({
      muscle,
      priority: categoryOf(goals, muscle.id) === 'priority',
      colors: (muscle.by_week ?? []).map((sets) => this.color(sets)),
      trend: trendOf(muscle.by_week ?? []),
    }));
  });
  protected readonly bars = computed(() => {
    const weeks = this.report().by_week;
    const most = Math.max(1, ...weeks.map((week) => week.working_sets));
    return weeks.map((week) => (week.working_sets / most) * 100);
  });

  protected readonly legend = computed(() =>
    ZONES.filter((zone) => zone !== 'none').map((zone) => ({
      key: `zoneRange.${zone}` as TranslationKey,
      color: zoneColor(zone, this.dark()),
    })),
  );

  /** What is read out; nothing until a cell is touched, and again on another period. */
  protected readonly active = linkedSignal<Report, Cell | null>({
    source: this.report,
    computation: () => null,
  });
  protected readonly readout = computed(() => {
    const cell = this.active();
    const week = cell && this.report().by_week[cell.week];
    if (!week) return this.i18n.t('weeks.hint');
    const start = new Date(week.start);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 6);
    const total = this.i18n.t('weeks.total', {
      dates: this.dates().formatRange(start, end),
      sets: week.working_sets,
      n: week.workouts,
    });
    const muscle = this.report().muscles.find((m) => m.id === cell.muscle);
    if (!muscle) return total;
    const sets = this.i18n.number(muscle.by_week?.[cell.week] ?? 0);
    return `${this.i18n.t('weeks.cell', { name: this.name(muscle), sets })} ${total}`;
  });
  /** The first and last weeks, under the map. */
  protected readonly ends = computed(() => {
    const weeks = this.report().by_week;
    return [weeks[0], weeks[weeks.length - 1]].map((week) =>
      this.dates().format(new Date(week.start)),
    );
  });
  private readonly dates = computed(
    () =>
      new Intl.DateTimeFormat(this.i18n.lang(), {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      }),
  );

  /** Reads out the cell under the pointer: one listener for the whole map. */
  protected point(event: Event): void {
    const { week, muscle } = (event.target as HTMLElement).dataset;
    if (week !== undefined) this.active.set({ week: Number(week), muscle });
  }

  /** The arrows move from week to week and from muscle to muscle. */
  protected move(event: KeyboardEvent): void {
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    const rows = this.rows().map((row) => row.muscle.id);
    const last = this.report().by_week.length - 1;
    const from = this.active() ?? { week: last, muscle: rows[0] };
    const row = Math.max(0, rows.indexOf(from.muscle ?? rows[0]));
    this.active.set({
      week: clamp(from.week + (this.active() ? step[0] : 0), last),
      muscle: rows[clamp(row + (this.active() ? step[1] : 0), rows.length - 1)],
    });
  }

  protected name(muscle: MuscleLine): string {
    return shortName(muscle, this.i18n.lang());
  }

  protected direction(trend: number): 'up' | 'down' | 'steady' {
    if (Math.abs(trend) < STEADY) return 'steady';
    return trend > 0 ? 'up' : 'down';
  }

  protected amount(trend: number): string {
    return this.i18n.number(Math.abs(trend));
  }

  /** A week off is nothing to be alarmed about: left empty rather than red. */
  private color(sets: number): string {
    const zone = zoneOf(sets);
    return zone === 'none' ? '' : zoneColor(zone, this.dark());
  }
}

function clamp(value: number, max: number): number {
  return Math.min(max, Math.max(0, value));
}
