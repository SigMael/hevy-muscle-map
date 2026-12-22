import { httpResource } from '@angular/common/http';
import { Injectable, computed, inject, linkedSignal, signal } from '@angular/core';

import { Api } from './api';
import { coverageOf } from './goals';
import { GoalsStore } from './goals-store';
import { I18n } from './i18n';
import { imbalances } from './insights';
import { Routine, Routines } from './models';
import { isAccountProblem } from './problem';
import {
  DAYS_PER_WEEK,
  currentFolder,
  planned,
  routinesIn,
  setsOf,
  toConfirm,
  usualCycle,
} from './program';
import { ProgramChoices } from './program-choices';

/** Routines change in Hevy, between two looks at the app: older than this, they are read again. */
const FRESH_MS = 60_000;

/**
 * The user's program, for every page that speaks of it: a folder of saved routines, each
 * done once a cycle, and the sets a week they bring each muscle. One source, so that a
 * muscle has one number wherever it is shown. Without a saved routine, the sessions of the
 * last seven days of training stand in for the program.
 */
@Injectable({ providedIn: 'root' })
export class ProgramStore {
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  private readonly goalsStore = inject(GoalsStore);
  private readonly choices = inject(ProgramChoices);

  /** Undefined until a page asks for the program: the others do not wait for Hevy. */
  private readonly asked = signal<boolean | undefined>(undefined);
  private askedAt = 0;
  private readonly demo = computed(() => this.asked() === true);

  private readonly data = httpResource<Routines>(() => {
    const demo = this.asked();
    return demo === undefined ? undefined : this.api.routinesUrl(demo);
  });
  /** What was read last, kept while it is read again, and if that fails. */
  private readonly value = linkedSignal<
    { demo: boolean | undefined; read: Routines | undefined },
    Routines | undefined
  >({
    source: () => ({
      demo: this.asked(),
      read: this.data.hasValue() ? this.data.value() : undefined,
    }),
    computation: ({ demo, read }, previous) =>
      read ?? (previous?.source.demo === demo ? previous?.value : undefined),
  });

  readonly loaded = computed(() => !!this.value());
  /** Why there is nothing to show: nothing was read, or no account to read from. */
  readonly problem = computed(() => {
    const error = this.data.error();
    return error && (!this.loaded() || isAccountProblem(error)) ? error : undefined;
  });

  /** False when Hevy did not let the app read the routines: connecting again allows it. */
  readonly allowed = computed(() => this.value()?.routines_allowed !== false);
  private readonly saved = computed(() =>
    (this.value()?.routines ?? []).filter((r) => setsOf(r) > 0),
  );
  /** There is no routine to read: the sessions are those last done. */
  readonly recent = computed(() => !!this.value() && this.saved().length === 0);
  private readonly routines = computed<Routine[]>(() =>
    this.recent()
      ? (this.value()?.recent ?? []).map((r) => ({ ...r, title: this.dayOf(r) }))
      : this.saved(),
  );
  /** Every muscle; their sets are those of the last weeks, not the program's. */
  readonly referential = computed(() => this.value()?.muscles ?? []);

  /** Folders with something in them, in the user's order; Hevy's default one last. */
  readonly folders = computed(() => {
    const named: { id: number | null; title: string }[] = (this.value()?.folders ?? []).filter(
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
  readonly folder = computed(() => {
    const picked = this.choices.folder(this.demo());
    return picked !== undefined && this.folders().some((f) => f.id === picked)
      ? picked
      : currentFolder(this.routines());
  });
  readonly inFolder = computed(() => routinesIn(this.routines(), this.folder()));
  /** Those of the folder that are part of the cycle. */
  readonly sessions = computed(() => this.inFolder().filter((r) => this.isIn(r)));

  /** The workouts a week of the last weeks. */
  readonly pace = computed(() => this.value()?.workouts_per_week ?? 0);
  readonly paceWeeks = computed(() => this.value()?.averaged_weeks ?? 0);
  /** The days a cycle, each routine once, takes at the pace the user trains now. */
  readonly usualDays = computed(() => usualCycle(this.sessions().length, this.pace()));
  /** As the user said for this folder, or else at their usual pace. */
  readonly cycleDays = computed(() =>
    this.recent()
      ? DAYS_PER_WEEK
      : (this.choices.daysOf(this.folder(), this.demo()) ?? this.usualDays()),
  );

  /** Every muscle with what the program brings it in a week. */
  readonly muscles = computed(() => planned(this.referential(), this.sessions(), this.cycleDays()));
  readonly goals = computed(() => this.goalsStore.of(this.demo(), this.value()?.goals));
  /**
   * Something could be changed for the better: a goal is not met, or one side is far behind
   * the other. Workouts already done cannot be.
   */
  readonly improvable = computed(
    () =>
      !this.recent() &&
      (coverageOf(this.muscles(), this.goals()).short.length > 0 ||
        imbalances(this.muscles(), this.goals()).length > 0),
  );
  /** The exercises of the program whose muscles the user has not confirmed. */
  readonly toConfirm = computed(() => toConfirm(this.sessions()));

  /** To call when a page opens. A route that is not the demo's leaves `demo` undefined. */
  open(demo: boolean | undefined = false): void {
    const now = Date.now();
    if (this.asked() !== demo) {
      this.asked.set(demo);
    } else if (this.data.error() || now - this.askedAt > FRESH_MS) {
      this.data.reload();
    } else {
      return;
    }
    this.askedAt = now;
  }

  /** An exercise was matched: it counts for other muscles. */
  reload(): void {
    this.data.reload();
  }

  /** The user's data was deleted. */
  forget(): void {
    this.choices.forget();
    this.asked.set(undefined);
  }

  find(id: string | undefined): Routine | undefined {
    return this.routines().find((r) => r.id === id);
  }

  siblingsOf(routine: Routine): Routine[] {
    return routinesIn(this.routines(), routine.folder_id);
  }

  isIn(routine: Routine): boolean {
    return this.choices.isIn(routine.id, this.demo());
  }

  toggle(routine: Routine): void {
    this.choices.toggle(routine.id, this.demo());
  }

  pickFolder(folder: number | null): void {
    this.choices.pickFolder(folder, this.demo());
  }

  setCycle(days: number): void {
    this.choices.setDays(this.folder(), days, this.demo());
  }

  /** Workouts are told apart by their day, as "Mon 21 Dec". */
  private dayOf(session: Routine): string {
    if (!session.updated_at) return '';
    return new Intl.DateTimeFormat(this.i18n.lang(), {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(new Date(session.updated_at));
  }
}
