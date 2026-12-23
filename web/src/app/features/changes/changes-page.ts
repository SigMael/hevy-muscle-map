import { httpResource } from '@angular/common/http';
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

import { Api } from '../../core/api';
import { Change, Move, applyChanges, editsOf, proposeChanges } from '../../core/changes';
import { coverageOf, goalShare, isIgnored, missingSets, targetOf } from '../../core/goals';
import { I18n, TranslatePipe } from '../../core/i18n';
import { balances } from '../../core/insights';
import { Library, MuscleLine } from '../../core/models';
import { shortName } from '../../core/muscles';
import { planned, setsOf } from '../../core/program';
import { ProgramStore } from '../../core/program-store';
import { LoadProblem } from '../connect/load-problem';
import { Icon } from '../../shared/icon';

/** What tells an exercise the user knows from one they never did. */
const LIBRARY_WEEKS = 52;
/** A set more counts for the other muscles it does at least this much for. */
const ALSO_FROM = 0.5;

/**
 * What to change in the program to reach the goals: a few changes, each to keep or to leave,
 * what they do together always in sight, and what to edit in Hevy, session by session.
 */
@Component({
  selector: 'app-changes-page',
  imports: [Icon, TranslatePipe, RouterLink, LoadProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './changes-page.html',
  styleUrl: './changes-page.css',
})
export class ChangesPage implements OnInit {
  /** Set by the `/demo/changes` route: synthetic data, no account needed. */
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  private readonly api = inject(Api);
  protected readonly program = inject(ProgramStore);
  /** Where a new exercise comes from; without it, the program's own still say a lot. */
  private readonly library = httpResource<Library>(() =>
    this.api.libraryUrl(LIBRARY_WEEKS, this.demo()),
  );
  protected readonly ready = computed(
    () => this.program.loaded() && (this.library.hasValue() || !!this.library.error()),
  );

  private readonly proposed = computed(() =>
    this.ready() && !this.program.recent()
      ? proposeChanges(
          this.program.sessions(),
          this.program.referential(),
          this.program.goals(),
          this.program.cycleDays(),
          this.library.hasValue() ? this.library.value().exercises : [],
        )
      : [],
  );
  /** What the user said of a change, by muscle: an exercise more is theirs to ask for. */
  private readonly said = signal<Record<string, boolean>>({});
  private readonly kept = computed(() => this.proposed().filter((c) => this.isKept(c)));

  private readonly before = this.program.muscles;
  private readonly after = computed(() => this.read(this.kept()));

  protected readonly cards = computed(() =>
    this.proposed().map((change) => {
      const kept = this.isKept(change);
      const after = kept ? this.after() : this.read([...this.kept(), change]);
      return {
        id: change.muscle,
        kept,
        isNew: change.isNew,
        cost: change.cost,
        name: shortName(
          this.before().find((m) => m.id === change.muscle)!,
          this.i18n.lang(),
        ),
        gains: change.pair ? [] : this.gainsOf(change, after),
        balance: change.pair && this.balanceOf(change, after),
        sessions: this.sessionsOf(change),
      };
    }),
  );

  protected readonly summary = computed(() => {
    const goals = this.program.goals();
    const sessions = this.program.sessions();
    const count = (list: typeof sessions) => list.reduce((sum, r) => sum + setsOf(r), 0);
    const now = coverageOf(this.before(), goals);
    return {
      reached: { before: now.covered, after: coverageOf(this.after(), goals).covered },
      total: now.total,
      sets: { before: count(sessions), after: count(applyChanges(sessions, this.kept())) },
      gap: this.widestGap(),
    };
  });
  /** Those still below their goal with the changes kept. */
  protected readonly left = computed(() =>
    coverageOf(this.after(), this.program.goals()).short.map((m) => this.lineOf(m)),
  );
  protected readonly edits = computed(() => editsOf(this.program.sessions(), this.kept()));
  /** The sessions to leave alone, by name. */
  protected readonly untouched = computed(() => {
    const touched = new Set(this.edits().map((s) => s.routine.id));
    return this.program
      .sessions()
      .filter((r) => !touched.has(r.id))
      .map((r) => r.title)
      .join(', ');
  });

  protected readonly homePath = computed(() => (this.demo() ? '/demo' : '/'));
  protected readonly goalsPath = computed(() => (this.demo() ? '/demo/goals' : '/goals'));
  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));
  protected readonly exercisesPath = computed(() =>
    this.demo() ? '/demo/exercises' : '/exercises',
  );

  ngOnInit(): void {
    this.program.open(this.demo());
  }

  protected toggle(id: string, kept: boolean): void {
    this.said.update((said) => ({ ...said, [id]: kept }));
  }

  protected signed(sets: number): string {
    return sets > 0 ? `+${sets}` : `−${-sets}`;
  }

  private isKept(change: Change): boolean {
    return this.said()[change.muscle] ?? !change.isNew;
  }

  private read(changes: Change[]): MuscleLine[] {
    return planned(
      this.program.referential(),
      applyChanges(this.program.sessions(), changes),
      this.program.cycleDays(),
    );
  }

  /** The muscle the change is for, then the others below their goal it helps as well. */
  private gainsOf(change: Change, after: MuscleLine[]) {
    const goals = this.program.goals();
    const helped = (id: string) =>
      change.moves.some((m) => m.sets > 0 && (m.exercise.muscles[id] ?? 0) >= ALSO_FROM);
    return coverageOf(this.before(), goals)
      .short.filter((m) => m.id === change.muscle || helped(m.id))
      .sort((a, b) => Number(b.id === change.muscle) - Number(a.id === change.muscle))
      .map((muscle) => {
        const then = after.find((m) => m.id === muscle.id)!;
        // The track goes a little past the goal, for the mark to show.
        const end =
          1.2 * Math.max(targetOf(goals, muscle.id), Math.round(then.sets_per_week) / 1.1);
        return {
          ...this.lineOf(muscle),
          after: then.sets_per_week,
          reached: missingSets(goals, then) === 0,
          from: (100 * Math.round(muscle.sets_per_week)) / end,
          to: (100 * Math.round(then.sets_per_week)) / end,
          mark: (100 * targetOf(goals, muscle.id)) / end,
        };
      });
  }

  /** The sets of the weak side, and how many times more the other gets. */
  private balanceOf({ pair, muscle }: Change, after: MuscleLine[]) {
    const goals = this.program.goals();
    const read = (muscles: MuscleLine[]) => ({
      ratio: balances(muscles, goals).find((b) => b.pair === pair)!.ratio,
      sets: muscles.find((m) => m.id === muscle)!.sets_per_week,
    });
    return {
      label: `changes.gap.${pair!}` as const,
      before: read(this.before()),
      after: read(after),
    };
  }

  private bySession(moves: Move[]) {
    return this.program
      .sessions()
      .map((routine) => ({ routine, moves: moves.filter((m) => m.routineId === routine.id) }))
      .filter((session) => session.moves.length > 0);
  }

  /** A change session by session; what the sets removed cost is said under the last of them. */
  private sessionsOf(change: Change) {
    const sessions = this.bySession(change.moves);
    const lastCut = sessions.filter((s) => s.moves.some((m) => m.sets < 0)).at(-1);
    return sessions.map((session) => ({
      ...session,
      spared: session === lastCut ? this.sparedBy(change) : undefined,
    }));
  }

  /** The muscle that gives the most away, with what it keeps. */
  private sparedBy(change: Change) {
    const cuts = change.moves.filter((m) => m.sets < 0);
    if (cuts.length === 0) return undefined;
    const goals = this.program.goals();
    const after = this.read([{ ...change, moves: cuts }]);
    const lost = (m: MuscleLine, i: number) => m.sets_per_week - after[i].sets_per_week;
    const [most] = this.before()
      .map((muscle, i) => ({ muscle, lost: lost(muscle, i), keeps: after[i].sets_per_week }))
      .filter(({ muscle }) => !isIgnored(goals, muscle.id))
      .sort((a, b) => b.lost - a.lost);
    // Not worth a word when the number shown stays the same.
    const shows = most && Math.round(most.keeps) < Math.round(most.muscle.sets_per_week);
    return shows ? { ...this.lineOf(most.muscle), keeps: most.keeps } : undefined;
  }

  /** The most uneven pair of antagonist muscles, before and after; none when all are even. */
  private widestGap() {
    const goals = this.program.goals();
    const [worst] = balances(this.before(), goals)
      .filter((b) => b.state === 'uneven' && Number.isFinite(b.ratio))
      .sort((a, b) => b.ratio - a.ratio);
    const after = balances(this.after(), goals).find((b) => b.pair === worst?.pair);
    return worst && after
      ? { pair: `changes.gap.${worst.pair}` as const, before: worst.ratio, after: after.ratio }
      : undefined;
  }

  private lineOf(muscle: MuscleLine) {
    const goals = this.program.goals();
    return {
      id: muscle.id,
      name: shortName(muscle, this.i18n.lang()),
      sets: muscle.sets_per_week,
      target: targetOf(goals, muscle.id),
      share: goalShare(goals, muscle),
    };
  }
}
