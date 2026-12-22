import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { prefersDark } from '../core/theme';
import { GROWTH_FROM, HIGH_ABOVE, SOLID_FROM, muscleColor } from '../core/zones';

/**
 * Weekly sets as a bullet bar: the useful range (4 to 20) shaded on the track, the
 * bar in its zone's colour. `scale` shows the 0, 4, 10 and 20 marks under it.
 */
@Component({
  selector: 'app-volume-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="track" [class.large]="scale()">
      <span
        class="band"
        [style.left.%]="at(growthFrom)"
        [style.width.%]="at(highAbove) - at(growthFrom)"
      ></span>
      <span class="bar" [style.width.%]="at(value())" [style.background]="color()"></span>
      @if (mark(); as sets) {
        <span class="mark" [style.left.%]="at(sets)"></span>
      }
    </span>
    @if (scale()) {
      <span class="ticks" aria-hidden="true">
        @for (tick of ticks; track tick) {
          <span [style.left.%]="at(tick)">{{ tick }}</span>
        }
      </span>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 60px;
    }
    .track {
      position: relative;
      display: block;
      height: 8px;
      border-radius: 4px;
      background: var(--surface-2);
      overflow: hidden;
    }
    .track.large {
      height: 14px;
      border-radius: 7px;
    }
    .band {
      position: absolute;
      top: 0;
      bottom: 0;
      background: var(--band);
    }
    .bar {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 0;
      min-width: 2px;
      border-radius: 0 4px 4px 0;
    }
    .mark {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 3px;
      margin-left: -3px;
      background: var(--text-primary);
      box-shadow: 0 0 0 1.5px var(--surface-1);
    }
    .ticks {
      position: relative;
      display: block;
      height: 16px;
      margin-top: 4px;
      color: var(--text-secondary);
      font-size: 11px;
      font-variant-numeric: tabular-nums;
    }
    .ticks span {
      position: absolute;
      transform: translateX(-50%);
    }
    .ticks span:first-child {
      transform: none;
    }
  `,
})
export class VolumeBar {
  /** Sets per week. */
  readonly value = input.required<number>();
  readonly scale = input(false);
  /** The user ignores this muscle: no volume is then nothing to point out. */
  readonly ignored = input(false);
  /** The track's end, in sets a week; more fills it. */
  readonly max = input(25);
  /** Another number to set the bar against, such as Hevy's or a target: a line across the track. */
  readonly mark = input<number>();

  protected readonly growthFrom = GROWTH_FROM;
  protected readonly highAbove = HIGH_ABOVE;
  protected readonly ticks = [0, GROWTH_FROM, SOLID_FROM, HIGH_ABOVE];
  private readonly dark = prefersDark();
  protected readonly color = computed(() => muscleColor(this.value(), this.ignored(), this.dark()));

  protected at(value: number): number {
    return Math.min(100, (value / this.max()) * 100);
  }
}
