import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { MuscleLine } from '../../core/models';
import { BACK, FRONT, FigureGeometry, mirror } from './body-map.geometry';

interface Hover {
  muscle: MuscleLine;
  x: number;
  y: number;
}

interface Figure {
  label: 'map.front' | 'map.back';
  geometry: FigureGeometry;
}

/**
 * Front and back figures, each muscle filled by its sets. A muscle can be picked, unless the
 * figure is only a picture next to its own text (`still`).
 */
@Component({
  selector: 'app-body-map',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.still]': 'still()', '[attr.aria-hidden]': 'still() || null' },
  template: `
    <div class="figures">
      @for (figure of figures; track figure.label) {
        <figure>
          <svg viewBox="28 6 144 400" role="group" [attr.aria-label]="figure.label | t">
            <polygon class="body" [attr.points]="figure.geometry.silhouette" />
            <polygon class="body" [attr.points]="mirrored(figure.geometry.silhouette)" />
            <circle
              class="body"
              [attr.cx]="figure.geometry.head.cx"
              [attr.cy]="figure.geometry.head.cy"
              [attr.r]="figure.geometry.head.r"
            />
            @for (shape of figure.geometry.shapes; track $index) {
              @let line = byId().get(shape.muscle);
              @if (line) {
                <polygon
                  class="muscle"
                  [attr.tabindex]="still() ? null : 0"
                  role="link"
                  [attr.points]="shape.points"
                  [attr.fill]="fills().get(line.id)"
                  [attr.aria-label]="ariaLabel(line)"
                  [class.active]="hover()?.muscle?.id === line.id"
                  (pointermove)="show(line, $event)"
                  (pointerleave)="hide()"
                  (focus)="showAt(line, $event)"
                  (blur)="hide()"
                  (click)="picked.emit(line.id)"
                  (keydown.enter)="picked.emit(line.id)"
                />
                <polygon
                  class="muscle"
                  aria-hidden="true"
                  [attr.points]="mirrored(shape.points)"
                  [attr.fill]="fills().get(line.id)"
                  [class.active]="hover()?.muscle?.id === line.id"
                  (pointermove)="show(line, $event)"
                  (pointerleave)="hide()"
                  (click)="picked.emit(line.id)"
                />
              }
            }
          </svg>
          @if (!still()) {
            <figcaption>{{ figure.label | t }}</figcaption>
          }
        </figure>
      }
      @if (hover(); as h) {
        <div class="tooltip" role="status" [style.left.px]="h.x" [style.top.px]="h.y">
          <strong>{{ i18n.number(h.muscle.sets_per_week) }} {{ unit() | t }}</strong>
          <span>{{ name(h.muscle) }}</span>
          @if (h.muscle.estimated_share >= 0.05) {
            <span class="secondary">{{
              'map.estimated' | t: { pct: percent(h.muscle.estimated_share) }
            }}</span>
          }
          <span class="secondary">{{
            'map.hevyGroup' | t: { group: i18n.hevyGroup(h.muscle.hevy_group) }
          }}</span>
        </div>
      }
    </div>
  `,
  styleUrl: './body-map.css',
})
export class BodyMap {
  readonly muscles = input.required<MuscleLine[]>();
  /** The fill of each muscle, by id. */
  readonly fills = input.required<ReadonlyMap<string, string>>();
  readonly still = input(false);
  /** What the values are counted in. */
  readonly unit = input<TranslationKey>('unit.setsPerWeek');
  /** The id of the muscle clicked, or chosen with Enter. */
  readonly picked = output<string>();

  protected readonly i18n = inject(I18n);
  private readonly host = inject(ElementRef<HTMLElement>);

  protected readonly figures: Figure[] = [
    { label: 'map.front', geometry: FRONT },
    { label: 'map.back', geometry: BACK },
  ];
  protected readonly byId = computed(() => new Map(this.muscles().map((m) => [m.id, m])));
  protected readonly hover = signal<Hover | null>(null);

  protected mirrored(points: string): string {
    return mirror(points);
  }

  protected name(line: MuscleLine): string {
    return this.i18n.lang() === 'fr' ? line.name_fr : line.name;
  }

  protected percent(share: number): number {
    return Math.round(share * 100);
  }

  protected ariaLabel(line: MuscleLine): string {
    return `${this.name(line)}: ${this.i18n.number(line.sets_per_week)} ${this.i18n.t(this.unit())}`;
  }

  protected show(muscle: MuscleLine, event: PointerEvent): void {
    const box = this.containerBox();
    this.hover.set({ muscle, x: event.clientX - box.left, y: event.clientY - box.top });
  }

  protected showAt(muscle: MuscleLine, event: FocusEvent): void {
    const target = (event.target as Element).getBoundingClientRect();
    const box = this.containerBox();
    this.hover.set({
      muscle,
      x: target.left + target.width / 2 - box.left,
      y: target.top - box.top,
    });
  }

  protected hide(): void {
    this.hover.set(null);
  }

  private containerBox(): DOMRect {
    return (
      this.host.nativeElement.querySelector('.figures') as HTMLElement
    ).getBoundingClientRect();
  }
}
