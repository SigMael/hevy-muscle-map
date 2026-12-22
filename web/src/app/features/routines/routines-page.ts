import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Api } from '../../core/api';
import { Cycles } from '../../core/cycle';
import { categoryOf, coverageOf, inCategory, isIgnored, targetOf } from '../../core/goals';
import { GoalsStore } from '../../core/goals-store';
import { I18n, TranslatePipe } from '../../core/i18n';
import { Library, MuscleInfo, MuscleLine, Routine, Routines } from '../../core/models';
import { shortName } from '../../core/muscles';
import {
  DAYS_PER_WEEK,
  Fix,
  LONGEST_CYCLE,
  addFix,
  currentFolder,
  fixFor,
  mainMuscles,
  planned,
  routinesIn,
  sameFix,
  setsOf,
  usualCycle,
  withFixes,
} from '../../core/program';
import { prefersDark } from '../../core/theme';
import { HIGH_ABOVE, muscleColor } from '../../core/zones';
import { VolumeBar } from '../../shared/volume-bar';
import { LoadProblem } from '../connect/load-problem';
import { Body3d } from '../dashboard/body-3d';
import { BodyMap } from '../dashboard/body-map';
import { MuscleList } from '../dashboard/muscle-list';

/** The library is read for what the user knows: the same weeks as today's volume. */
const LIBRARY_WEEKS = 12;
const SHORT_SHOWN = 5;
/** Below this, estimated sets hardly change the picture. */
const ESTIMATED_WORTH_SAYING = 0.1;
/** Today and the program share the figure at first. */
const HALF = 50;

/**
 * A folder of saved routines taken as a program: the sets a week it would bring each
 * muscle, on the figure next to today's, whether that meets the user's need, and what to
 * add where it does not. Changes can be tried here; nothing is written to Hevy.
 */
@Component({
  selector: 'app-routines-page',
  imports: [TranslatePipe, RouterLink, LoadProblem, Body3d, BodyMap, MuscleList, VolumeBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './routines-page.html',
  styleUrl: './routines-page.css',
})
export class RoutinesPage {
  /** Set by the `/demo/routines` route: synthetic data, no account needed. */
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  private readonly api = inject(Api);
  private readonly dark = prefersDark();
  private readonly goalsStore = inject(GoalsStore);
  private readonly cycles = inject(Cycles);

  protected readonly data = httpResource<Routines>(() => this.api.routinesUrl(this.demo()));
  /** For the exercises to suggest; the page works without. */
  private readonly library = httpResource<Library>(() =>
    this.data.hasValue() ? this.api.libraryUrl(LIBRARY_WEEKS, this.demo()) : undefined,
  );

  protected readonly highAbove = HIGH_ABOVE;
  protected readonly longestCycle = LONGEST_CYCLE;
  protected readonly shortShown = SHORT_SHOWN;

  /** The routines with sets in them: the others say nothing. */
  private readonly routines = computed(() =>
    this.data.hasValue() ? this.data.value().routines.filter((r) => setsOf(r) > 0) : [],
  );
  private readonly today = computed(() => (this.data.hasValue() ? this.data.value().muscles : []));

  /** Folders with something in them, in the user's order; Hevy's default one last. */
  protected readonly folders = computed(() => {
    const folders = this.data.hasValue() ? this.data.value().folders : [];
    const named: { id: number | null; title: string }[] = folders.filter(
      (f) => routinesIn(this.routines(), f.id).length > 0,
    );
    const known = new Set(named.map((f) => f.id));
    // Those of a folder Hevy did not list are not lost.
    const others = [...new Set(this.routines().map((r) => r.folder_id))]
      .filter((id) => !known.has(id))
      .map((id) => ({ id, title: this.i18n.t('routines.noFolder') }));
    return [...named, ...others];
  });
  private readonly pickedFolder = signal<number | null | undefined>(undefined);
  protected readonly folder = computed(() => {
    const picked = this.pickedFolder();
    return picked === undefined ? currentFolder(this.routines()) : picked;
  });
  protected readonly inFolder = computed(() => routinesIn(this.routines(), this.folder()));

  /** Routines of the folder left out of the program, by id. */
  private readonly left = signal<ReadonlySet<string>>(new Set());
  private readonly saved = computed(() => this.inFolder().filter((r) => !this.left().has(r.id)));

  /** The days a cycle, each routine once, takes at the pace the user trains now. */
  protected readonly usualDays = computed(() =>
    usualCycle(this.saved().length, this.data.hasValue() ? this.data.value().workouts_per_week : 0),
  );
  /** As the user said for this folder, or else at their usual pace. */
  protected readonly cycleDays = computed(
    () => this.cycles.daysOf(this.folder(), this.demo()) ?? this.usualDays(),
  );
  protected readonly sessionsPerWeek = computed(
    () => (DAYS_PER_WEEK * this.saved().length) / this.cycleDays(),
  );

  private readonly fixes = signal<Fix[]>([]);
  /** The changes tried on this program. */
  protected readonly tried = computed(() =>
    this.fixes().filter((f) => this.saved().some((r) => r.id === f.routine.id)),
  );
  protected readonly program = computed(() => withFixes(this.saved(), this.tried()));

  /** Every muscle with what the program brings it. */
  protected readonly lines = computed(() =>
    planned(this.today(), this.program(), this.cycleDays()),
  );
  protected readonly todaySets = computed(
    () => new Map(this.today().map((m) => [m.id, m.sets_per_week])),
  );
  protected readonly goals = computed(() =>
    this.goalsStore.of(this.demo(), this.data.hasValue() ? this.data.value().goals : null),
  );
  protected readonly priorities = computed(() =>
    inCategory(this.goals(), this.lines(), 'priority'),
  );
  protected readonly coverage = computed(() => coverageOf(this.lines(), this.goals()));
  /** The muscles above the volume where more brings the least. */
  protected readonly high = computed(() =>
    this.lines().filter((m) => m.sets_per_week > HIGH_ABOVE && !isIgnored(this.goals(), m.id)),
  );

  protected readonly allShort = signal(false);
  protected readonly short = computed(() => {
    const library = this.library.hasValue() ? this.library.value() : undefined;
    const lines = this.coverage().short;
    return (this.allShort() ? lines : lines.slice(0, SHORT_SHOWN)).map((muscle) => {
      const target = targetOf(this.goals(), muscle.id);
      return {
        muscle,
        priority: categoryOf(this.goals(), muscle.id) === 'priority',
        target,
        fix: fixFor(muscle, target, this.program(), this.cycleDays(), library),
      };
    });
  });

  protected readonly estimatedPercent = computed(() => {
    const lines = this.lines();
    const total = lines.reduce((sum, m) => sum + m.sets_per_week, 0);
    const estimated = lines.reduce((sum, m) => sum + m.sets_per_week * m.estimated_share, 0);
    const share = total > 0 ? estimated / total : 0;
    return share >= ESTIMATED_WORTH_SAYING ? Math.round(share * 100) : 0;
  });
  /** Titles of the planned exercises that count for no muscle. */
  protected readonly uncounted = computed(() => {
    const exercises = this.saved().flatMap((r) => r.exercises);
    const none = exercises.filter((e) => e.working_sets > 0 && Object.keys(e.muscles).length === 0);
    return [...new Set(none.map((e) => e.title))].join(', ');
  });

  /** WebGL missing: the flat map of the program instead of the 3D figure. */
  protected readonly flat = signal(false);
  protected readonly selected = signal<string | null>(null);
  protected readonly inToday = signal(false);
  protected readonly curtain = signal(HALF);
  protected readonly fills = computed(() => this.fillsOf(this.lines()));
  protected readonly todayPaint = computed(() => ({
    fills: this.fillsOf(this.today()),
    shown: null,
  }));
  protected readonly describe = computed(() => {
    const today = this.todaySets();
    return (muscle: MuscleLine, inToday: boolean) => ({
      name: this.name(muscle),
      value: inToday ? (today.get(muscle.id) ?? 0) : muscle.sets_per_week,
    });
  });
  protected readonly selectedLine = computed(() =>
    this.lines().find((m) => m.id === this.selected()),
  );

  protected readonly goalsPath = computed(() => (this.demo() ? '/demo/goals' : '/goals'));
  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));
  protected readonly exercisesPath = computed(() =>
    this.demo() ? '/demo/exercises' : '/exercises',
  );

  protected pickFolder(index: number): void {
    this.pickedFolder.set(this.folders()[index].id);
    this.left.set(new Set());
  }

  protected isIn(routine: Routine): boolean {
    return !this.left().has(routine.id);
  }

  protected toggle(routine: Routine): void {
    this.left.update((left) => {
      const next = new Set(left);
      if (!next.delete(routine.id)) next.add(routine.id);
      return next;
    });
  }

  protected lengthen(days: number): void {
    this.cycles.set(this.folder(), this.cycleDays() + days, this.demo());
  }

  protected try(fix: Fix): void {
    this.fixes.update((fixes) => addFix(fixes, fix));
  }

  protected undo(fix: Fix): void {
    this.fixes.update((fixes) => fixes.filter((f) => !sameFix(f, fix)));
  }

  protected setsIn(routine: Routine): number {
    return setsOf(routine);
  }

  protected mainly(routine: Routine): string {
    return this.names(mainMuscles(routine, this.today()));
  }

  protected name(muscle: MuscleInfo): string {
    return shortName(muscle, this.i18n.lang());
  }

  protected names(muscles: MuscleInfo[]): string {
    return muscles.map((m) => this.name(m)).join(', ');
  }

  private fillsOf(lines: MuscleLine[]): Map<string, string> {
    const goals = this.goals();
    return new Map(
      lines.map((m) => [m.id, muscleColor(m.sets_per_week, isIgnored(goals, m.id), this.dark())]),
    );
  }
}
