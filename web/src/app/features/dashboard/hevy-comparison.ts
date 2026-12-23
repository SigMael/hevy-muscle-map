import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { Goals, isIgnored } from '../../core/goals';
import { I18n, TranslatePipe } from '../../core/i18n';
import { GroupComparison, hidesADifference, spreadOf } from '../../core/insights';
import { MuscleLine } from '../../core/models';
import { shortName } from '../../core/muscles';
import { prefersDark } from '../../core/theme';
import { GROWTH_FROM, HIGH_ABOVE, muscleColor } from '../../core/zones';
import { VolumeBar } from '../../shared/volume-bar';
import { Icon } from '../../shared/icon';

const GROUPS_SHOWN = 4;
/** Dots closer than this share of the scale would hide each other: they are stacked. */
const DOT_WIDTH = 4;
/** Offsets of stacked dots from the middle of the track, in pixels. */
const LANES = [0, -8, 8];
/** Above this estimated share, a group's picture may change once exercises are matched. */
const MOSTLY_ESTIMATED = 0.5;

interface Dot {
  muscle: MuscleLine;
  left: number;
  lane: number;
  color: string;
}

/**
 * Hevy next to Muscle Map, group by group on one scale: a line at Hevy's one number, a dot
 * for each muscle it stands for. A group opens on its muscles, each against that number.
 * The figure that shows the same goes in as content, under the title.
 */
@Component({
  selector: 'app-hevy-comparison',
  imports: [Icon, TranslatePipe, RouterLink, VolumeBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="kicker">{{ 'versus.kicker' | t }}</p>
    <h2><app-icon name="compare" />{{ headline() }}</h2>
    <div class="sides">
      <ng-content />
      <div>
        <ul class="legend">
          <li><span class="hevy-key"></span>{{ 'versus.legendHevy' | t }}</li>
          <li>
            <span class="dot-keys"><span></span><span></span></span>{{ 'versus.legendYou' | t }}
          </li>
          <li><span class="band-key"></span>{{ 'zones.useful' | t }}</li>
        </ul>

        <ul class="groups">
          @for (row of rows(); track row.group.group) {
            <li>
              <button
                type="button"
                class="group"
                [attr.aria-expanded]="open() === row.group.group"
                (click)="toggle(row.group.group)"
              >
                <span class="head">
                  <strong>{{ i18n.hevyGroup(row.group.group) }}</strong>
                  <span class="numbers">
                    {{ 'versus.hevyNumber' | t: { n: i18n.sets(row.group.hevySetsPerWeek) } }}
                    · <b>{{ range(row.group) }}</b>
                  </span>
                  <span class="chevron" aria-hidden="true"></span>
                </span>
                <span class="track" aria-hidden="true">
                  <span
                    class="band"
                    [style.left.%]="at(growthFrom)"
                    [style.width.%]="at(highAbove) - at(growthFrom)"
                  ></span>
                  <span
                    class="spread"
                    [style.left.%]="row.from"
                    [style.width.%]="row.to - row.from"
                  ></span>
                  <span class="hevy" [style.left.%]="at(row.group.hevySetsPerWeek)"></span>
                  @for (dot of row.dots; track dot.muscle.id) {
                    <span
                      class="dot"
                      [style.left.%]="dot.left"
                      [style.margin-top.px]="dot.lane"
                      [style.background]="dot.color"
                      [title]="name(dot.muscle) + ' · ' + i18n.sets(dot.muscle.sets_per_week)"
                    ></span>
                  }
                </span>
              </button>
              @if (open() === row.group.group) {
                <div class="detail">
                  <ul>
                    @for (muscle of row.group.muscles; track muscle.id) {
                      <li>
                        <a [routerLink]="[musclesPath(), muscle.id]">
                          <span class="name">{{ name(muscle) }}</span>
                          <app-volume-bar
                            [value]="muscle.sets_per_week"
                            [mark]="row.group.hevySetsPerWeek"
                            [max]="max()"
                          />
                          <span class="value">{{ i18n.sets(muscle.sets_per_week) }}</span>
                        </a>
                      </li>
                    }
                  </ul>
                  @if (mostlyEstimated(row.group)) {
                    <p class="note">{{ 'insight.mostlyEstimated' | t }}</p>
                  }
                  <button
                    type="button"
                    class="link-button"
                    (click)="explore.emit(row.group.muscles[0].id)"
                  >
                    {{ 'versus.explore' | t }} →
                  </button>
                </div>
              }
            </li>
          }
        </ul>
        <div class="axis" aria-hidden="true">
          @for (tick of ticks(); track tick) {
            <span [style.left.%]="at(tick)">{{ tick }}</span>
          }
        </div>

        @if (groups().length > groupsShown) {
          <button type="button" class="link-button" (click)="all.set(!all())">
            {{ (all() ? 'versus.fewer' : 'versus.all') | t: { n: groups().length } }}
          </button>
        }
        <details class="fold">
          <summary><app-icon name="info" />{{ 'versus.how' | t }}</summary>
          <p>
            {{ 'versus.note' | t }}
            <a
              href="https://help.hevyapp.com/hc/en-us/articles/44128140257431-How-Does-Sets-per-Muscle-Group-Work"
              target="_blank"
              rel="noopener"
              >{{ 'versus.source' | t }}</a
            >
          </p>
        </details>
      </div>
    </div>
  `,
  styleUrl: './hevy-comparison.css',
})
export class HevyComparison {
  /** Every group to compare, the most telling first (see `comparisons`). */
  readonly groups = input.required<GroupComparison[]>();
  readonly goals = input.required<Goals>();
  readonly musclesPath = input.required<string>();
  /** The busiest muscle of a group, to show it on the figure. */
  readonly explore = output<string>();

  protected readonly i18n = inject(I18n);
  private readonly dark = prefersDark();
  protected readonly growthFrom = GROWTH_FROM;
  protected readonly highAbove = HIGH_ABOVE;
  protected readonly groupsShown = GROUPS_SHOWN;
  protected readonly all = signal(false);
  /** The most telling group starts open. */
  protected readonly open = linkedSignal<string | null>(() => this.groups()[0]?.group ?? null);

  protected readonly headline = computed(() => {
    const first = this.groups()[0];
    if (!first || !hidesADifference(first)) return this.i18n.t('versus.title');
    const spread = spreadOf(first);
    return this.i18n.t('versus.headline', {
      group: this.i18n.hevyGroup(first.group),
      ratio: Number.isFinite(spread) ? `${this.i18n.number(spread)}×` : '∞',
    });
  });

  /** One scale for every group, whether shown or not, so rows can be read together. */
  protected readonly max = computed(() => {
    const values = this.groups().flatMap((c) => [
      c.hevySetsPerWeek,
      ...c.muscles.map((m) => m.sets_per_week),
    ]);
    return Math.max(HIGH_ABOVE + 5, Math.ceil((Math.max(0, ...values) + 1) / 5) * 5);
  });
  protected readonly ticks = computed(() => {
    const step = this.max() > 50 ? 20 : 10;
    return Array.from({ length: Math.floor(this.max() / step) + 1 }, (_, i) => i * step);
  });
  protected readonly rows = computed(() =>
    (this.all() ? this.groups() : this.groups().slice(0, GROUPS_SHOWN)).map((group) => {
      const lefts = group.muscles.map((m) => this.at(m.sets_per_week));
      return {
        group,
        dots: this.dotsOf(group.muscles),
        from: Math.min(...lefts),
        to: Math.max(...lefts),
      };
    }),
  );

  protected at(sets: number): number {
    return Math.min(100, (sets / this.max()) * 100);
  }

  protected toggle(group: string): void {
    this.open.update((open) => (open === group ? null : group));
  }

  protected name(muscle: MuscleLine): string {
    return shortName(muscle, this.i18n.lang());
  }

  /** What the group's muscles get, from the least to the most trained. */
  protected range(comparison: GroupComparison): string {
    const values = comparison.muscles.map((m) => this.i18n.sets(m.sets_per_week));
    const [most, least] = [values[0], values[values.length - 1]];
    return most === least
      ? this.i18n.t('versus.youNumber', { n: most })
      : this.i18n.t('versus.youRange', { from: least, to: most });
  }

  protected mostlyEstimated(comparison: GroupComparison): boolean {
    return comparison.muscles.some((m) => m.estimated_share > MOSTLY_ESTIMATED);
  }

  /** Dots at their true place across; those that would overlap spread up and down. */
  private dotsOf(muscles: MuscleLine[]): Dot[] {
    const dots: Dot[] = [];
    for (const muscle of muscles) {
      const left = this.at(muscle.sets_per_week);
      const taken = new Set(
        dots.filter((d) => Math.abs(d.left - left) < DOT_WIDTH).map((d) => d.lane),
      );
      dots.push({
        muscle,
        left,
        lane: LANES.find((lane) => !taken.has(lane)) ?? 0,
        color: muscleColor(muscle.sets_per_week, isIgnored(this.goals(), muscle.id), this.dark()),
      });
    }
    return dots;
  }
}
