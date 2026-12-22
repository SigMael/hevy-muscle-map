import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Api } from '../../core/api';
import { isIgnored } from '../../core/goals';
import { GoalsStore } from '../../core/goals-store';
import { I18n, TranslatePipe } from '../../core/i18n';
import { MuscleInfo, Routines } from '../../core/models';
import { shortName } from '../../core/muscles';
import {
  DAYS_PER_WEEK,
  LONGEST_CYCLE,
  currentFolder,
  inSession,
  mainMuscles,
  planned,
  routinesIn,
  setsOf,
  usualCycle,
} from '../../core/program';
import { ProgramChoices } from '../../core/program-choices';
import { prefersDark } from '../../core/theme';
import { HIGH_ABOVE, muscleColor, sessionColor } from '../../core/zones';
import { LoadProblem } from '../connect/load-problem';
import { Body3d } from '../dashboard/body-3d';
import { BodyMap } from '../dashboard/body-map';
import { GoalsCard } from '../dashboard/goals-card';
import { ProgramTable } from './program-table';
import { SetsScale } from './sets-scale';
import { SessionView } from './session-view';

/** Below this, estimated sets hardly change the picture. */
const ESTIMATED_WORTH_SAYING = 0.1;

/**
 * Where the app starts: a folder of saved routines, what each session targets, and the sets
 * a week they bring each muscle together, against the user's goals. With `?routine=`, that
 * routine on its own: the same page, so what was loaded from Hevy is kept.
 */
@Component({
  selector: 'app-routines-page',
  imports: [
    TranslatePipe,
    RouterLink,
    LoadProblem,
    Body3d,
    BodyMap,
    GoalsCard,
    ProgramTable,
    SetsScale,
    SessionView,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './routines-page.html',
  styleUrl: './routines-page.css',
})
export class RoutinesPage {
  /** Set by the `/demo` route: synthetic data, no account needed. */
  readonly demo = input(false);
  /** The id of the routine to show on its own, from the address. */
  readonly routine = input<string>();

  protected readonly i18n = inject(I18n);
  private readonly api = inject(Api);
  private readonly dark = prefersDark();
  private readonly goalsStore = inject(GoalsStore);
  private readonly choices = inject(ProgramChoices);

  protected readonly data = httpResource<Routines>(() => this.api.routinesUrl(this.demo()));

  protected readonly highAbove = HIGH_ABOVE;
  protected readonly longestCycle = LONGEST_CYCLE;

  /** The routines with sets in them: the others say nothing. */
  private readonly routines = computed(() =>
    this.data.hasValue() ? this.data.value().routines.filter((r) => setsOf(r) > 0) : [],
  );
  /** Every muscle; their sets are those of the last weeks, not the program's. */
  protected readonly referential = computed(() =>
    this.data.hasValue() ? this.data.value().muscles : [],
  );

  protected readonly opened = computed(() => this.routines().find((r) => r.id === this.routine()));
  protected readonly siblings = computed(() => {
    const opened = this.opened();
    return opened ? routinesIn(this.routines(), opened.folder_id) : [];
  });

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
  /** The one picked, as long as it holds something. */
  protected readonly folder = computed(() => {
    const picked = this.choices.folder(this.demo());
    return picked !== undefined && this.folders().some((f) => f.id === picked)
      ? picked
      : currentFolder(this.routines());
  });
  protected readonly inFolder = computed(() => routinesIn(this.routines(), this.folder()));

  /** Each session as a card: its figure, and what it is mostly for. */
  protected readonly sessions = computed(() =>
    this.inFolder().map((routine) => ({
      routine,
      sets: setsOf(routine),
      mainly: this.names(mainMuscles(routine, this.referential())),
      in: this.choices.isIn(routine.id, this.demo()),
      fills: new Map(
        inSession(this.referential(), routine).map((m) => [
          m.id,
          sessionColor(m.sets_per_week, this.dark()),
        ]),
      ),
    })),
  );
  protected readonly program = computed(() =>
    this.sessions()
      .filter((s) => s.in)
      .map((s) => s.routine),
  );

  /** The days a cycle, each routine once, takes at the pace the user trains now. */
  protected readonly usualDays = computed(() =>
    usualCycle(
      this.program().length,
      this.data.hasValue() ? this.data.value().workouts_per_week : 0,
    ),
  );
  /** As the user said for this folder, or else at their usual pace. */
  protected readonly cycleDays = computed(
    () => this.choices.daysOf(this.folder(), this.demo()) ?? this.usualDays(),
  );
  protected readonly sessionsPerWeek = computed(
    () => (DAYS_PER_WEEK * this.program().length) / this.cycleDays(),
  );

  /** Every muscle with what the program brings it in a week. */
  protected readonly lines = computed(() =>
    planned(this.referential(), this.program(), this.cycleDays()),
  );
  protected readonly goals = computed(() =>
    this.goalsStore.of(this.demo(), this.data.hasValue() ? this.data.value().goals : null),
  );
  /** The muscles above the volume where more brings the least. */
  protected readonly high = computed(() =>
    this.names(
      this.lines().filter((m) => m.sets_per_week > HIGH_ABOVE && !isIgnored(this.goals(), m.id)),
    ),
  );
  protected readonly estimatedPercent = computed(() => {
    const lines = this.lines();
    const total = lines.reduce((sum, m) => sum + m.sets_per_week, 0);
    const estimated = lines.reduce((sum, m) => sum + m.sets_per_week * m.estimated_share, 0);
    const share = total > 0 ? estimated / total : 0;
    return share >= ESTIMATED_WORTH_SAYING ? Math.round(share * 100) : 0;
  });
  /** Titles of the planned exercises that count for no muscle. */
  protected readonly uncounted = computed(() => {
    const exercises = this.program().flatMap((r) => r.exercises);
    const none = exercises.filter((e) => e.working_sets > 0 && Object.keys(e.muscles).length === 0);
    return [...new Set(none.map((e) => e.title))].join(', ');
  });

  /** WebGL missing: the flat map instead of the 3D figure. */
  protected readonly flat = signal(false);
  protected readonly selected = signal<string | null>(null);
  protected readonly fills = computed(() => {
    const goals = this.goals();
    return new Map(
      this.lines().map((m) => [
        m.id,
        muscleColor(m.sets_per_week, isIgnored(goals, m.id), this.dark()),
      ]),
    );
  });

  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));
  protected readonly exercisesPath = computed(() =>
    this.demo() ? '/demo/exercises' : '/exercises',
  );
  protected readonly sessionsPath = computed(() => (this.demo() ? '/demo/sessions' : '/sessions'));

  protected pickFolder(index: number): void {
    this.choices.pickFolder(this.folders()[index].id, this.demo());
  }

  protected toggle(routine: string): void {
    this.choices.toggle(routine, this.demo());
  }

  protected lengthen(days: number): void {
    this.choices.setDays(this.folder(), this.cycleDays() + days, this.demo());
  }

  private names(muscles: MuscleInfo[]): string {
    return muscles.map((m) => shortName(m, this.i18n.lang())).join(', ');
  }
}
