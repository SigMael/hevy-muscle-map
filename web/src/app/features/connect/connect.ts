import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Api } from '../../core/api';
import { I18n, TranslatePipe } from '../../core/i18n';
import { Routines } from '../../core/models';
import { shortName } from '../../core/muscles';
import { currentFolder, inSession, mainMuscles, routinesIn } from '../../core/program';
import { prefersDark } from '../../core/theme';
import { sessionColor } from '../../core/zones';
import { Body3d } from '../dashboard/body-3d';
import { BodyMap } from '../dashboard/body-map';
import { Icon } from '../../shared/icon';

const MUSCLES_NAMED = 3;

/**
 * Shown to visitors without a connected Hevy account: what the app does, seen on the demo's
 * sessions before anything is asked of them.
 */
@Component({
  selector: 'app-connect',
  imports: [Icon, TranslatePipe, RouterLink, Body3d, BodyMap],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './connect.html',
  styleUrl: './connect.css',
})
export class ConnectPanel {
  protected readonly i18n = inject(I18n);
  private readonly dark = prefersDark();

  private readonly api = inject(Api);
  private readonly demo = httpResource<Routines>(() => this.api.routinesUrl(true));
  /** The page says enough without its example. */
  protected readonly failed = computed(() => !!this.demo.error());
  protected readonly sessions = computed(() => {
    const routines = this.demo.hasValue() ? this.demo.value().routines : [];
    return routinesIn(routines, currentFolder(routines));
  });
  private readonly picked = signal(0);
  protected readonly session = computed(() => this.sessions()[this.picked()]);

  protected readonly muscles = computed(() => {
    const session = this.session();
    return session && this.demo.hasValue() ? inSession(this.demo.value().muscles, session) : [];
  });
  protected readonly fills = computed(
    () => new Map(this.muscles().map((m) => [m.id, sessionColor(m.sets_per_week, this.dark())])),
  );
  /** What the session is for: its first muscles, as the figure paints them. */
  protected readonly targets = computed(() => {
    const session = this.session();
    if (!session) return [];
    const byId = new Map(this.muscles().map((m) => [m.id, m]));
    return mainMuscles(session, this.muscles(), MUSCLES_NAMED).map(({ id }) => {
      const muscle = byId.get(id)!;
      return {
        id,
        name: shortName(muscle, this.i18n.lang()),
        sets: this.i18n.sets(muscle.sets_per_week),
        color: this.fills().get(id),
      };
    });
  });

  /** WebGL missing: the flat map instead of the 3D figure. */
  protected readonly flat = signal(false);
  protected readonly selected = signal<string | null>(null);

  protected pick(index: number): void {
    this.selected.set(null);
    this.picked.set(index);
  }
}
