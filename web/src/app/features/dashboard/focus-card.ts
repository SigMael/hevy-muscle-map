import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { FOCUS_LIMIT, Focus } from '../../core/focus';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { missingSets, targetOf, underMinimum } from '../../core/insights';
import { MuscleInfo, MuscleLine, Region } from '../../core/models';
import { REGIONS, shortName } from '../../core/muscles';
import { VolumeBar } from '../../shared/volume-bar';

/**
 * The few muscles the user wants to bring up, against the volume worth aiming for; then, in
 * one line, the others that get too little to grow.
 */
@Component({
  selector: 'app-focus-card',
  imports: [TranslatePipe, RouterLink, VolumeBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="head">
      <h2>{{ 'focus.title' | t }}</h2>
      @if (focused().length > 0) {
        <button type="button" class="link-button" (click)="picking.set(!picking())">
          {{ (picking() ? 'focus.done' : 'focus.change') | t }}
        </button>
      }
    </div>

    @if (picking()) {
      <p class="lead">{{ 'focus.pick' | t: { limit, target, minimum } }}</p>
      @for (group of regions(); track group.region) {
        <fieldset>
          <legend>{{ regionKey(group.region) | t }}</legend>
          @for (muscle of group.muscles; track muscle.id) {
            <button
              type="button"
              class="segment"
              [class.selected]="ids().includes(muscle.id)"
              [attr.aria-pressed]="ids().includes(muscle.id)"
              [disabled]="full() && !ids().includes(muscle.id)"
              (click)="focus.toggle(muscle.id, muscles(), demo())"
            >
              {{ name(muscle) }}
            </button>
          }
        </fieldset>
      }
      <button type="button" class="finish" (click)="picking.set(false)">
        {{ 'focus.done' | t }}
      </button>
    } @else if (focused().length > 0) {
      <ul class="rows">
        @for (muscle of focused(); track muscle.id) {
          <li>
            <a [routerLink]="[musclesPath(), muscle.id]">
              <span class="name">{{ name(muscle) }}</span>
              <app-volume-bar [value]="muscle.sets_per_week" [mark]="target" />
              <span class="value">{{ i18n.number(muscle.sets_per_week) }}</span>
            </a>
            <span class="detail">
              @if (missing(muscle); as n) {
                {{ 'focus.missing' | t: { n, target } }}
              } @else {
                {{ 'focus.reached' | t: { target } }}
              }
              @if (muscle.estimated_share > 0.5) {
                · <em>{{ 'badge.estimate' | t }}</em>
              }
            </span>
          </li>
        }
      </ul>
    } @else {
      <p class="lead">{{ 'focus.pick' | t: { limit, target, minimum } }}</p>
      <button type="button" class="finish" (click)="picking.set(true)">
        {{ 'focus.choose' | t }}
      </button>
    }

    @if (!picking()) {
      <p class="rest">
        @if (low().length > 0) {
          {{ 'focus.low' | t: { minimum } }}
          @for (muscle of low(); track muscle.id; let last = $last) {
            <a [routerLink]="[musclesPath(), muscle.id]">{{ name(muscle) }}</a>{{
              last ? '.' : ', '
            }}
          }
        } @else {
          {{ 'focus.noneLow' | t: { minimum } }}
        }
      </p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    h2 {
      margin: 0;
      font-size: 16px;
    }
    .lead {
      margin: 0;
      color: var(--text-secondary);
      font-size: 14px;
    }
    fieldset {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 0;
      padding: 0;
      border: none;
    }
    legend {
      margin-bottom: 4px;
      color: var(--text-secondary);
      font-size: 12px;
    }
    .segment.selected {
      background: var(--accent);
      color: var(--on-accent);
    }
    .finish {
      align-self: flex-start;
      border-color: var(--accent);
      background: var(--accent);
      color: var(--on-accent);
      font-weight: 600;
    }
    .finish:hover:not(:disabled) {
      background: var(--accent);
      opacity: 0.85;
    }
    .rows {
      display: grid;
      gap: 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li a {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(60px, 1fr) 2.6em;
      align-items: center;
      gap: 10px;
      color: inherit;
      text-decoration: none;
    }
    li a:hover .name {
      color: var(--link);
      text-decoration: underline;
    }
    .name {
      overflow: hidden;
      font-size: 14px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .value {
      font-size: 14px;
      font-variant-numeric: tabular-nums;
      text-align: right;
    }
    .detail {
      color: var(--text-secondary);
      font-size: 12px;
    }
    .rest {
      margin: 0;
      padding-top: 10px;
      border-top: 1px solid var(--border);
      color: var(--text-secondary);
      font-size: 13px;
    }
    .rest a {
      color: var(--text-primary);
    }
  `,
})
export class FocusCard {
  readonly muscles = input.required<MuscleLine[]>();
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  protected readonly focus = inject(Focus);
  protected readonly limit = FOCUS_LIMIT;
  protected readonly target = targetOf(true);
  protected readonly minimum = targetOf(false);

  /** Closed again when moving between the demo and one's own account. */
  protected readonly picking = linkedSignal({ source: this.demo, computation: () => false });
  protected readonly ids = computed(() => this.focus.of(this.demo()));
  protected readonly focused = computed(() =>
    this.ids().flatMap((id) => this.muscles().find((m) => m.id === id) ?? []),
  );
  protected readonly full = computed(() => this.focused().length >= FOCUS_LIMIT);
  protected readonly low = computed(() => underMinimum(this.muscles(), this.ids()));
  protected readonly regions = computed(() =>
    REGIONS.map((region) => ({
      region,
      muscles: this.muscles().filter((m) => m.region === region),
    })).filter((group) => group.muscles.length > 0),
  );
  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));

  protected missing(muscle: MuscleLine): number {
    return missingSets(muscle.sets_per_week, true);
  }

  protected name(muscle: MuscleInfo): string {
    return shortName(muscle, this.i18n.lang());
  }

  protected regionKey(region: Region): TranslationKey {
    return `region.${region}`;
  }
}
