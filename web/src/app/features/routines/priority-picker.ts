import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';

import { Category, Goals, categoryOf, inCategory, withCategory } from '../../core/goals';
import { GoalsStore } from '../../core/goals-store';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { MuscleLine, Region } from '../../core/models';
import { REGIONS, shortName } from '../../core/muscles';
import { Icon } from '../../shared/icon';

/**
 * Asks which muscles to bring up, right where the program is read: without a priority every
 * goal is low, and nearly any program looks fine. A region opens on its muscles; each tap
 * counts at once.
 */
@Component({
  selector: 'app-priority-picker',
  imports: [Icon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2><app-icon name="up" />{{ 'focus.title' | t }}</h2>
    <p class="note">
      {{ 'focus.text' | t: { target: goals().targets.priority, usual: goals().targets.maintain } }}
    </p>
    <div class="choices">
      @for (group of regions(); track group.region) {
        <button
          type="button"
          class="segment"
          [class.selected]="region() === group.region"
          [attr.aria-expanded]="region() === group.region"
          (click)="region.set(region() === group.region ? null : group.region)"
        >
          {{ regionKey(group.region) | t }}
        </button>
      }
    </div>
    @if (opened(); as muscles) {
      <div class="choices muscles">
        @for (muscle of muscles; track muscle.id) {
          <button
            type="button"
            class="segment"
            [class.priority]="isPriority(muscle)"
            [attr.aria-pressed]="isPriority(muscle)"
            (click)="toggle(muscle)"
          >
            {{ name(muscle) }}
          </button>
        }
      </div>
    }
    <div class="end">
      @if (priorities().length > 0) {
        <p aria-live="polite">{{ 'focus.picked' | t: { list: names() } }}</p>
        <button type="button" class="done" (click)="closed.emit()">
          {{ 'focus.done' | t }}
        </button>
      } @else {
        <button type="button" class="link-button" (click)="closed.emit()">
          {{ 'focus.none' | t }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .note {
      margin-bottom: 12px;
    }
    .choices {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .segment {
      min-height: 36px;
    }
    .muscles {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }
    /* The violet of the priorities, as on the page of the goals. */
    .priority,
    .priority:hover:not(:disabled) {
      border-color: #4a31b0;
      background: #4a31b0;
      color: #ffffff;
      font-weight: 600;
    }
    .end {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-top: 14px;
    }
    .end p {
      margin: 0;
      font-size: 14px;
    }
    .done {
      flex: none;
      border-color: var(--accent);
      background: var(--accent);
      color: var(--on-accent);
      font-weight: 600;
    }
    .done:hover:not(:disabled) {
      background: var(--accent);
    }
  `,
})
export class PriorityPicker {
  readonly muscles = input.required<MuscleLine[]>();
  readonly goals = input.required<Goals>();
  readonly demo = input(false);
  /** The user is done, with or without a priority. */
  readonly closed = output<void>();

  private readonly i18n = inject(I18n);
  private readonly store = inject(GoalsStore);
  /** What was wanted of a muscle before it became a priority, to go back to. */
  private readonly before = new Map<string, Category>();

  protected readonly regions = computed(() =>
    REGIONS.map((region) => ({
      region,
      muscles: this.muscles().filter((m) => m.region === region),
    })).filter((group) => group.muscles.length > 0),
  );
  protected readonly region = linkedSignal<Region | null>(() => this.regions()[0]?.region ?? null);
  protected readonly opened = computed(
    () => this.regions().find((group) => group.region === this.region())?.muscles,
  );
  protected readonly priorities = computed(() =>
    inCategory(this.goals(), this.muscles(), 'priority'),
  );
  protected readonly names = computed(() =>
    this.priorities()
      .map((m) => this.name(m))
      .join(' · '),
  );

  protected isPriority(muscle: MuscleLine): boolean {
    return categoryOf(this.goals(), muscle.id) === 'priority';
  }

  protected toggle(muscle: MuscleLine): void {
    const current = categoryOf(this.goals(), muscle.id);
    if (current !== 'priority') this.before.set(muscle.id, current);
    const next = current === 'priority' ? (this.before.get(muscle.id) ?? 'maintain') : 'priority';
    this.store.set(withCategory(this.goals(), muscle.id, next), this.demo());
  }

  protected name(muscle: MuscleLine): string {
    return shortName(muscle, this.i18n.lang());
  }

  protected regionKey(region: Region): TranslationKey {
    return `region.${region}`;
  }
}
