import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { Standing, inCategory, isIgnored, standingColor, standingOf } from '../../core/goals';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { MuscleInfo } from '../../core/models';
import { shortName } from '../../core/muscles';
import { DAYS_PER_WEEK, LONGEST_CYCLE, inSession, mainMuscles, setsOf } from '../../core/program';
import { ProgramChoices } from '../../core/program-choices';
import { ProgramStore } from '../../core/program-store';
import { prefersDark } from '../../core/theme';
import { HIGH_ABOVE, sessionColor, zoneOf } from '../../core/zones';
import { LoadProblem } from '../connect/load-problem';
import { Body3d } from '../dashboard/body-3d';
import { BodyMap } from '../dashboard/body-map';
import { AccountLinks } from './account-links';
import { BalanceCard } from './balance-card';
import { GoalsCard } from './goals-card';
import { PriorityPicker } from './priority-picker';
import { ProgramTable } from './program-table';
import { SessionView } from './session-view';
import { SetsScale } from './sets-scale';
import { GoalsScore } from '../../shared/goals-score';
import { Icon } from '../../shared/icon';

/** The order of the legend: what to look at first. */
const STANDINGS: Standing[] = ['below', 'none', 'reached', 'ignored'];

/**
 * Where the app starts: how the program meets the user's goals and which muscles it leaves
 * short, then why: what each session targets, and which session trains what. With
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
    AccountLinks,
    PriorityPicker,
    GoalsScore,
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
  private readonly choices = inject(ProgramChoices);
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
        .filter(
          (m) => zoneOf(m.sets_per_week) === 'high' && !isIgnored(this.program.goals(), m.id),
        ),
    ),
  );

  /** WebGL missing: the flat map instead of the 3D figure. */
  protected readonly flat = signal(false);
  protected readonly selected = signal<string | null>(null);
  /** The figure says what the program lacks: how much each muscle gets is in the table. */
  private readonly standings = computed(
    () => new Map(this.program.muscles().map((m) => [m.id, standingOf(this.program.goals(), m)])),
  );
  protected readonly fills = computed(
    () => new Map([...this.standings()].map(([id, s]) => [id, standingColor(s, this.dark())])),
  );
  protected readonly legend = computed(() => {
    const present = new Set(this.standings().values());
    return STANDINGS.filter((s) => present.has(s)).map((standing) => ({
      standing,
      color: standingColor(standing, this.dark()),
      label: `standing.${standing}` as TranslationKey,
    }));
  });

  /** Asked while there is no priority, and until the user is done picking. */
  protected readonly askingPriorities = linkedSignal<boolean, boolean>({
    source: () =>
      this.program.loaded() &&
      !this.choices.hasNoPriority(this.demo()) &&
      inCategory(this.program.goals(), this.program.muscles(), 'priority').length === 0,
    computation: (toAsk, previous) => toAsk || !!previous?.value,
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

  protected prioritiesSaid(): void {
    const none = inCategory(this.program.goals(), this.program.muscles(), 'priority').length === 0;
    if (none) this.choices.sayNoPriority(this.demo());
    this.askingPriorities.set(false);
  }

  private names(muscles: MuscleInfo[]): string {
    return muscles.map((m) => shortName(m, this.i18n.lang())).join(', ');
  }
}
