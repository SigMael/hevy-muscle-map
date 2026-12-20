import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { MuscleLine } from '../../core/models';
import { muscleName } from '../../core/muscles';
import { zoneColor, zoneOf } from '../../core/zones';
import type { BodyScene } from './body-3d.scene';
import { prefersDark } from '../../core/theme';

interface Hover {
  muscle: MuscleLine;
  x: number;
  y: number;
}

/** Below this many pixels a pointer press is a tap, not a drag. */
const TAP_SLOP = 6;
const DRAG_SPEED = 0.012;

/**
 * The muscle map in 3D: drag to turn the figure, tap a muscle to open it. three.js is
 * loaded on demand; without WebGL the component says so and the page shows the 2D map.
 */
@Component({
  selector: 'app-body-3d',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stage" #stage>
      <canvas
        #canvas
        role="img"
        [attr.aria-label]="'map3d.label' | t"
        (pointerdown)="down($event)"
        (pointermove)="move($event)"
        (pointerup)="up($event)"
        (pointercancel)="cancel()"
        (pointerleave)="leave()"
      ></canvas>
      @if (hover(); as h) {
        <div class="tooltip" role="status" [style.left.px]="h.x" [style.top.px]="h.y">
          <strong>{{ name(h.muscle) }}</strong>
          <span>{{ i18n.number(h.muscle.sets_per_week) }} {{ 'unit.setsPerWeek' | t }}</span>
          <span class="zone">{{ zoneKey(h.muscle) | t }}</span>
        </div>
      }
    </div>
    <div class="views" role="group" [attr.aria-label]="'map3d.views' | t">
      <button type="button" [class.selected]="facing() === 'front'" (click)="turnTo(0)">
        {{ 'map.front' | t }}
      </button>
      <button type="button" [class.selected]="facing() === 'back'" (click)="turnTo(Math.PI)">
        {{ 'map.back' | t }}
      </button>
      <span class="hint">{{ 'map3d.hint' | t }}</span>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .stage {
      position: relative;
      aspect-ratio: 3 / 4;
      max-height: 68vh;
      margin: 0 auto;
    }
    @media (max-width: 720px) {
      .stage {
        max-height: 56vh;
      }
    }
    canvas {
      display: block;
      width: 100%;
      height: 100%;
      cursor: grab;
      touch-action: pan-y;
    }
    canvas:active {
      cursor: grabbing;
    }
    .tooltip {
      position: absolute;
      display: grid;
      gap: 2px;
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--surface-1);
      box-shadow:
        0 0 0 1px var(--border),
        0 4px 14px rgba(0, 0, 0, 0.12);
      font-size: 13px;
      white-space: nowrap;
      pointer-events: none;
      transform: translate(-50%, calc(-100% - 12px));
    }
    .zone {
      color: var(--text-secondary);
    }
    .views {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 6px 8px;
      margin-top: 8px;
    }
    .views button {
      padding: 5px 14px;
      border-radius: 999px;
      font-size: 13px;
    }
    .views button.selected {
      border-color: var(--text-primary);
      font-weight: 600;
    }
    .hint {
      width: 100%;
      color: var(--text-secondary);
      font-size: 12px;
      text-align: center;
    }
  `,
})
export class Body3d {
  readonly muscles = input.required<MuscleLine[]>();
  /** The id of the muscle tapped or clicked. */
  readonly picked = output<string>();
  /** WebGL is not available: show the 2D map instead. */
  readonly unsupported = output<void>();

  protected readonly i18n = inject(I18n);
  protected readonly Math = Math;
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly dark = prefersDark();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  private readonly scene = signal<BodyScene | null>(null);
  protected readonly hover = signal<Hover | null>(null);
  protected readonly facing = signal<'front' | 'back'>('front');
  private readonly byId = computed(() => new Map(this.muscles().map((m) => [m.id, m])));

  private press: { x: number; y: number; rotation: number; moved: boolean } | null = null;
  private frame = 0;
  private animation = 0;
  private observer: ResizeObserver | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.start().catch(() => this.unsupported.emit());
    });
    effect(() => {
      const scene = this.scene();
      if (!scene) return;
      const dark = this.dark();
      scene.setColors({
        body: dark ? '#262626' : '#f3f3f3',
        muscles: new Map(
          this.muscles().map((m) => [m.id, zoneColor(zoneOf(m.sets_per_week), dark)]),
        ),
      });
      this.requestRender();
    });
    destroyRef.onDestroy(() => {
      this.observer?.disconnect();
      cancelAnimationFrame(this.frame);
      cancelAnimationFrame(this.animation);
      this.scene()?.dispose();
    });
  }

  protected name(muscle: MuscleLine): string {
    return muscleName(muscle, this.i18n.lang());
  }

  protected zoneKey(muscle: MuscleLine): TranslationKey {
    return `zone.${zoneOf(muscle.sets_per_week)}`;
  }

  protected turnTo(target: number): void {
    const scene = this.scene();
    if (!scene) return;
    // The shortest way round to the target angle.
    const from = scene.rotation;
    const turns = Math.round((from - target) / (2 * Math.PI));
    this.animate(from, target + turns * 2 * Math.PI, 600);
  }

  protected down(event: PointerEvent): void {
    const scene = this.scene();
    if (!scene) return;
    cancelAnimationFrame(this.animation);
    this.press = { x: event.clientX, y: event.clientY, rotation: scene.rotation, moved: false };
    this.canvas().nativeElement.setPointerCapture(event.pointerId);
  }

  protected move(event: PointerEvent): void {
    const scene = this.scene();
    if (!scene) return;
    if (this.press) {
      const dx = event.clientX - this.press.x;
      if (Math.abs(dx) > TAP_SLOP || Math.abs(event.clientY - this.press.y) > TAP_SLOP) {
        this.press.moved = true;
        this.hover.set(null);
      }
      if (this.press.moved) {
        scene.rotation = this.press.rotation + dx * DRAG_SPEED;
        this.updateFacing();
        this.requestRender();
      }
      return;
    }
    if (event.pointerType === 'mouse') this.hoverAt(event);
  }

  protected up(event: PointerEvent): void {
    const press = this.press;
    this.press = null;
    if (!press || press.moved) return;
    const muscle = this.muscleAt(event);
    if (muscle) this.picked.emit(muscle.id);
  }

  protected cancel(): void {
    this.press = null;
  }

  protected leave(): void {
    if (this.press) return;
    this.hover.set(null);
    this.scene()?.highlight(null);
    this.requestRender();
  }

  private async start(): Promise<void> {
    if (!webglAvailable()) {
      this.unsupported.emit();
      return;
    }
    const [{ BodyScene }, surface] = await Promise.all([import('./body-3d.scene'), buildSurface()]);
    const scene = new BodyScene(this.canvas().nativeElement, surface);
    const stage = this.stage().nativeElement;
    const resize = () => {
      scene.resize(stage.clientWidth, stage.clientHeight);
      this.requestRender();
    };
    this.observer = new ResizeObserver(resize);
    this.observer.observe(stage);
    this.scene.set(scene);
    resize();
    if (!this.reducedMotion) {
      // One turn on arrival: the figure is 3D and has a back.
      this.animate(-2 * Math.PI, 0, 2200);
    }
  }

  private hoverAt(event: PointerEvent): void {
    const muscle = this.muscleAt(event);
    this.scene()?.highlight(muscle?.id ?? null);
    const box = this.stage().nativeElement.getBoundingClientRect();
    this.hover.set(
      muscle ? { muscle, x: event.clientX - box.left, y: event.clientY - box.top } : null,
    );
    this.requestRender();
  }

  private muscleAt(event: PointerEvent): MuscleLine | undefined {
    const scene = this.scene();
    if (!scene) return undefined;
    const box = this.canvas().nativeElement.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 2 - 1;
    const y = -((event.clientY - box.top) / box.height) * 2 + 1;
    const id = scene.pick(x, y);
    return id ? this.byId().get(id) : undefined;
  }

  private animate(from: number, to: number, duration: number): void {
    const scene = this.scene();
    if (!scene) return;
    cancelAnimationFrame(this.animation);
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      scene.rotation = from + (to - from) * eased;
      this.updateFacing();
      scene.render();
      if (t < 1) this.animation = requestAnimationFrame(step);
    };
    this.animation = requestAnimationFrame(step);
  }

  private updateFacing(): void {
    const angle = ((this.scene()!.rotation % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    this.facing.set(angle > Math.PI / 2 && angle < (3 * Math.PI) / 2 ? 'back' : 'front');
  }

  private requestRender(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.scene()?.render());
  }
}

/** The figure's triangles, built in a worker when the browser has them. */
function buildSurface(): Promise<{ positions: Float32Array; normals: Float32Array }> {
  if (typeof Worker === 'undefined') {
    return import('./body-3d.shape').then(({ buildBodyGeometry }) => {
      const geometry = buildBodyGeometry();
      return {
        positions: geometry.getAttribute('position').array as Float32Array,
        normals: geometry.getAttribute('normal').array as Float32Array,
      };
    });
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./body-3d.worker', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      resolve(data);
      worker.terminate();
    };
    worker.onerror = (error) => {
      reject(error);
      worker.terminate();
    };
    worker.postMessage(null);
  });
}

function webglAvailable(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}
