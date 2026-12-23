import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Goals } from '../../core/goals';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { Balance, PairKey, balances } from '../../core/insights';
import { MuscleLine } from '../../core/models';
import { Icon } from '../../shared/icon';

/** What each side of a pair is called, in the order of `Balance.sides`. */
const SIDES: Record<PairKey, [SideName, SideName]> = {
  delts: ['front', 'rear'],
  torso: ['chest', 'back'],
  arms: ['biceps', 'triceps'],
  thighs: ['front', 'rear'],
};
type SideName = 'front' | 'rear' | 'chest' | 'back' | 'biceps' | 'triceps';

/**
 * Whether the program is even: antagonist muscles facing each other on one bar, split where
 * their sets split it. The mark in the middle is where they would be equal. Those that are
 * even are only named, until asked for.
 */
@Component({
  selector: 'app-balance-card',
  imports: [Icon, NgTemplateOutlet, TranslatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2><app-icon name="balance" />{{ title() | t: { n: uneven() } }}</h2>
    @if (toSay().length > 0) {
      <ng-container *ngTemplateOutlet="bars; context: { $implicit: toSay() }" />
    }
    <details>
      <summary>
        @if (fine().length > 0) {
          {{ 'balance.fine' | t: { list: fineNames() } }}
        } @else {
          {{ 'balance.how' | t }}
        }
      </summary>
      <ng-container *ngTemplateOutlet="bars; context: { $implicit: fine() }" />
      <p class="note">{{ 'balance.note' | t }}</p>
    </details>

    <ng-template #bars let-lines>
      <ul>
        @for (line of lines; track line.pair) {
          <li [class.uneven]="line.state === 'uneven'">
            <p class="title">
              <span>{{ line.title }}</span>
              <span class="verdict">{{ line.verdict }}</span>
            </p>
            <div class="split" aria-hidden="true">
              <span [style.flex-grow]="line.shares[0]"></span>
              <span [style.flex-grow]="line.shares[1]"></span>
            </div>
            <p class="sides">
              @for (side of line.sides; track side.id) {
                <a [routerLink]="[musclesPath(), side.id]">
                  {{ side.name }} <strong>{{ side.sets }}</strong>
                </a>
              }
            </p>
          </li>
        }
      </ul>
    </ng-template>
  `,
  styles: `
    :host {
      display: grid;
      gap: 12px;
    }
    h2 {
      margin: 0;
      font-size: 17px;
    }
    ul {
      display: grid;
      gap: 14px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    p {
      margin: 0;
    }
    summary {
      color: var(--text-secondary);
      font-size: 14px;
      cursor: pointer;
    }
    details ul {
      margin-top: 12px;
    }
    .title,
    .sides {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: 13px;
    }
    .title span:first-child {
      font-size: 14px;
    }
    .verdict,
    .sides a {
      color: var(--text-secondary);
    }
    .verdict {
      text-align: right;
    }
    .uneven .verdict {
      color: var(--text-primary);
      font-weight: 600;
    }
    .sides a {
      text-decoration: none;
    }
    .sides a:hover {
      color: var(--link);
      text-decoration: underline;
    }
    .sides strong {
      color: var(--text-primary);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .split {
      position: relative;
      display: flex;
      gap: 2px;
      margin: 5px 0 4px;
    }
    .split span {
      flex-basis: 0;
      height: 8px;
      background: var(--series-1);
    }
    .split span:first-child {
      border-radius: 4px 0 0 4px;
    }
    .split span:nth-child(2) {
      border-radius: 0 4px 4px 0;
      opacity: 0.45;
    }
    .split::after {
      position: absolute;
      top: -3px;
      bottom: -3px;
      left: calc(50% - 1px);
      width: 2px;
      background: var(--text-primary);
      content: '';
    }
    .note {
      margin-top: 12px;
      line-height: 1.5;
    }
  `,
})
export class BalanceCard {
  /** Every muscle, with the sets a week of the program. */
  readonly muscles = input.required<MuscleLine[]>();
  readonly goals = input.required<Goals>();
  readonly demo = input(false);

  private readonly i18n = inject(I18n);

  private readonly balances = computed(() => balances(this.muscles(), this.goals()));
  protected readonly uneven = computed(
    () => this.balances().filter((b) => b.state === 'uneven').length,
  );
  protected readonly title = computed<TranslationKey>(() => {
    if (this.uneven() > 0) return 'balance.uneven';
    return this.toSay().length > 0 ? 'balance.none' : 'balance.even';
  });
  private readonly lines = computed(() =>
    this.balances().map((balance) => {
      const names = SIDES[balance.pair];
      const [a, b] = balance.sides.map((side) => side.setsPerWeek);
      return {
        pair: balance.pair,
        state: balance.state,
        title: this.i18n.t(`balance.${balance.pair}`),
        verdict: this.verdict(balance),
        shares: a + b > 0 ? [a, b] : [1, 1],
        sides: balance.sides.map((side, index) => ({
          id: side.muscle.id,
          name: this.i18n.t(`side.${names[index]}`),
          sets: this.i18n.sets(side.setsPerWeek),
        })),
      };
    }),
  );
  /** Those that are not even, or that say something else than that they are. */
  protected readonly toSay = computed(() => this.lines().filter((l) => l.state !== 'even'));
  protected readonly fine = computed(() => this.lines().filter((l) => l.state === 'even'));
  protected readonly fineNames = computed(() =>
    this.fine()
      .map((l) => l.title)
      .join(' · '),
  );
  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));

  private verdict({ pair, sides, strong, weak, ratio, state }: Balance): string {
    if (state === 'even' || state === 'wanted' || state === 'light') {
      return this.i18n.t(`balance.is.${state}`);
    }
    const nothing = weak.setsPerWeek === 0;
    const side = SIDES[pair][sides.indexOf(nothing ? weak : strong)];
    const name = this.i18n.t(`towards.${side}`);
    return nothing
      ? this.i18n.t('balance.nothing', { side: name })
      : this.i18n.t('balance.more', { ratio: this.i18n.number(ratio), side: name });
  }
}
