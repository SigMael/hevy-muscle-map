import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';

import { I18n, TranslatePipe } from '../../core/i18n';
import { MuscleInfo, MuscleWeights } from '../../core/models';
import { byWeight, shortName } from '../../core/muscles';
import { LevelDots } from '../../shared/level-dots';

/** Beyond this many muscles, the lightest ones are only counted. */
const SHOWN = 4;

/**
 * What one set counts for, heaviest muscle first: a chip per muscle with its dots. None for
 * a snatch, a clean or a jerk.
 */
@Component({
  selector: 'app-muscle-chips',
  imports: [TranslatePipe, LevelDots],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (muscle of shown(); track muscle.id) {
      <span class="chip">
        {{ name(muscle) }}
        <app-level-dots [weight]="weights()[muscle.id]" />
      </span>
    } @empty {
      <span class="more">{{ 'match.noMuscle' | t }}</span>
    }
    @if (hidden() > 0 && expandable()) {
      <button type="button" class="link-button" (click)="all.set(true)">
        {{ 'match.others' | t: { n: hidden() } }}
      </button>
    } @else if (hidden() > 0) {
      <span class="more">{{ 'match.more' | t: { n: hidden() } }}</span>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 9px;
      border-radius: 999px;
      box-shadow: 0 0 0 1px var(--border);
      font-size: 13px;
    }
    .more {
      color: var(--text-secondary);
      font-size: 13px;
    }
    .link-button {
      font-size: 13px;
    }
  `,
})
export class MuscleChips {
  readonly weights = input.required<MuscleWeights>();
  readonly referential = input.required<MuscleInfo[]>();

  /** Whether the others can be asked for; not within something to click already. */
  readonly expandable = input(false);

  private readonly i18n = inject(I18n);
  private readonly sorted = computed(() => byWeight(this.weights(), this.referential()));
  protected readonly all = signal(false);
  protected readonly shown = computed(() =>
    this.all() ? this.sorted() : this.sorted().slice(0, SHOWN),
  );
  protected readonly hidden = computed(() => this.sorted().length - this.shown().length);

  protected name(muscle: MuscleInfo): string {
    return shortName(muscle, this.i18n.lang());
  }
}
