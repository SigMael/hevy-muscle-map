import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { isIgnored } from '../../core/goals';
import { I18n, TranslatePipe } from '../../core/i18n';
import { MuscleInfo } from '../../core/models';
import { shortName } from '../../core/muscles';
import { DAYS_PER_WEEK, LONGEST_CYCLE, inSession, mainMuscles, setsOf } from '../../core/program';
import { ProgramStore } from '../../core/program-store';
import { prefersDark } from '../../core/theme';
import { HIGH_ABOVE, muscleColor, sessionColor } from '../../core/zones';
import { LoadProblem } from '../connect/load-problem';
import { Body3d } from '../dashboard/body-3d';
import { BodyMap } from '../dashboard/body-map';
import { BalanceCard } from './balance-card';
import { GoalsCard } from './goals-card';
import { ProgramTable } from './program-table';
import { SessionView } from './session-view';
import { SetsScale } from './sets-scale';
import { Icon } from '../../shared/icon';

/**
 * Where the app starts: the sessions of the program and what each targets, then what they
 * add up to: against the user's goals, between antagonist muscles, and muscle by muscle. With
 * `?routine=`, that routine on its own.
 */
@Component({
  selector: 'app-routines-page',
  imports: [
    Icon,
    TranslatePipe,
    RouterLink,
    LoadProblem,
    Body3d,
    BodyMap,
    GoalsCard,
    BalanceCard,
    ProgramTable,
    SetsScale,
    SessionView,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './routines-page.html',
  styleUrl: './routines-page.css',
})
export class RoutinesPage implements OnInit {
  /** Set by the `/demo` route: synthetic data, no account needed. */
  readonly demo = input(false);
  /** The id of the routine to show on its own, from the address. */
  readonly routine = input<string>();

  protected readonly i18n = inject(I18n);
  protected readonly program = inject(ProgramStore);
  private readonly dark = prefersDark();

  protected readonly highAbove = HIGH_ABOVE;
  protected readonly longestCycle = LONGEST_CYCLE;

  protected readonly opened = computed(() => this.program.find(this.routine()));

  /** Each session as a card: its figure, and what it is mostly for. */
  protected readonly cards = computed(() =>
    this.program.inFolder().map((routine) => ({
      routine,
      sets: setsOf(routine),
      mainly: this.names(mainMuscles(routine, this.program.referential(), 2)),
      in: this.program.isIn(routine),
      fills: new Map(
        inSession(this.program.referential(), routine).map((m) => [
          m.id,
          sessionColor(m.sets_per_week, this.dark()),
        ]),
      ),
    })),
  );
  protected readonly sessionsPerWeek = computed(
    () => (DAYS_PER_WEEK * this.program.sessions().length) / this.program.cycleDays(),
  );
  /** The muscles above the volume where more brings the least. */
  protected readonly high = computed(() =>
    this.names(
      this.program
        .muscles()
        .filter((m) => m.sets_per_week > HIGH_ABOVE && !isIgnored(this.program.goals(), m.id)),
    ),
  );

  /** WebGL missing: the flat map instead of the 3D figure. */
  protected readonly flat = signal(false);
  protected readonly selected = signal<string | null>(null);
  protected readonly fills = computed(() => {
    const goals = this.program.goals();
    return new Map(
      this.program
        .muscles()
        .map((m) => [m.id, muscleColor(m.sets_per_week, isIgnored(goals, m.id), this.dark())]),
    );
  });

  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));
  protected readonly exercisesPath = computed(() =>
    this.demo() ? '/demo/exercises' : '/exercises',
  );

  ngOnInit(): void {
    this.program.open(this.demo());
  }

  protected pickFolder(index: number): void {
    this.program.pickFolder(this.program.folders()[index].id);
  }

  protected lengthen(days: number): void {
    this.program.setCycle(this.program.cycleDays() + days);
  }

  private names(muscles: MuscleInfo[]): string {
    return muscles.map((m) => shortName(m, this.i18n.lang())).join(', ');
  }
}
