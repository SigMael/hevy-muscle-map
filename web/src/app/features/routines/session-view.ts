import { NgTemplateOutlet } from '@angular/common';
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

import { I18n, TranslatePipe } from '../../core/i18n';
import { MuscleLine, Routine } from '../../core/models';
import { shortName } from '../../core/muscles';
import { contributions, inSession, isUnconfirmed, mainMuscles, setsOf } from '../../core/program';
import { prefersDark } from '../../core/theme';
import { sessionColor } from '../../core/zones';
import { LevelDots } from '../../shared/level-dots';
import { Body3d } from '../dashboard/body-3d';
import { BodyMap } from '../dashboard/body-map';
import { MuscleChips } from '../exercises/muscle-chips';
import { SetsScale } from './sets-scale';
import { Icon } from '../../shared/icon';

/**
 * What one saved routine targets: the figure coloured by the sets of the session, every
 * muscle it trains with the exercises behind the number, and each exercise with its muscles.
 */
@Component({
  selector: 'app-session-view',
  imports: [
    Icon,
    TranslatePipe,
    NgTemplateOutlet,
    RouterLink,
    Body3d,
    BodyMap,
    LevelDots,
    MuscleChips,
    SetsScale,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './session-view.html',
  styleUrl: './session-view.css',
})
export class SessionView {
  readonly routine = input.required<Routine>();
  /** The routines of its folder, itself included: one tap from one to the next. */
  readonly siblings = input.required<Routine[]>();
  /** Every muscle, whatever its sets. */
  readonly referential = input.required<MuscleLine[]>();
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  private readonly dark = prefersDark();

  /** Every muscle with the sets of the session. */
  protected readonly lines = computed(() => inSession(this.referential(), this.routine()));
  protected readonly sets = computed(() => setsOf(this.routine()));
  /** Those it trains, the most sets first, with where they come from. */
  protected readonly trained = computed(() => {
    const routine = this.routine();
    const lines = new Map(this.lines().map((m) => [m.id, m]));
    const ids = mainMuscles(routine, this.referential(), Infinity).map((m) => m.id);
    const most = Math.max(...ids.map((id) => lines.get(id)!.sets_per_week));
    return ids.map((id) => {
      const muscle = lines.get(id)!;
      return {
        muscle,
        sets: muscle.sets_per_week,
        percent: (100 * muscle.sets_per_week) / most,
        color: sessionColor(muscle.sets_per_week, this.dark()),
        parts: contributions(routine, id),
      };
    });
  });
  protected readonly exercises = computed(() =>
    this.routine()
      .exercises.filter((e) => e.working_sets > 0)
      .map((exercise) => ({ exercise, toConfirm: isUnconfirmed(exercise) })),
  );

  /** WebGL missing: the flat map instead of the 3D figure. */
  protected readonly flat = signal(false);
  protected readonly fills = computed(
    () => new Map(this.lines().map((m) => [m.id, sessionColor(m.sets_per_week, this.dark())])),
  );
  /** The muscle picked on the figure: another routine starts afresh. */
  protected readonly selected = linkedSignal<Routine, string | null>({
    source: this.routine,
    computation: () => null,
  });
  protected readonly picked = computed(() => {
    const muscle = this.lines().find((m) => m.id === this.selected());
    return muscle && { muscle, parts: contributions(this.routine(), muscle.id) };
  });

  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));
  protected readonly exercisesPath = computed(() =>
    this.demo() ? '/demo/exercises' : '/exercises',
  );

  protected name(muscle: MuscleLine): string {
    return shortName(muscle, this.i18n.lang());
  }
}
