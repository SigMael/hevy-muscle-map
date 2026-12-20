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
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { RouterLink } from '@angular/router';

import { I18n, TranslatePipe } from '../../core/i18n';
import { MuscleLine } from '../../core/models';
import { shortName } from '../../core/muscles';
import { prefersDark } from '../../core/theme';
import { decodeBody } from './body-3d.mesh';
import { FigureLayout, PLAIN_LAYOUT, Point } from '../../core/figure-layout';
import type { BodyScene } from './body-3d.scene';

interface Hover {
  muscle: MuscleLine;
  x: number;
  y: number;
}

/** Below this many pixels a pointer press is a tap, not a drag. */
const TAP_SLOP = 6;
const DRAG_SPEED = 0.012;
const TURN_MS = 700;

/**
 * The muscle map in 3D. Drag to turn the figure; tap a muscle to select it: the figure
 * turns to it and closes in, the muscle glows and the others fade; tap again or beside the
 * figure to let go. three.js and the body are loaded on demand; without WebGL the
 * component says so and the page shows the flat map.
 */
@Component({
  selector: 'app-body-3d',
  imports: [TranslatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stage" #stage [class.ready]="ready()">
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
      @if (!ready()) {
        <span class="loading" role="status">{{ 'loading' | t }}</span>
      }
      @if (hover(); as h) {
        <div class="tooltip" [style.left.px]="h.x" [style.top.px]="h.y">
          @let hovered = describe()(h.muscle);
          <strong>{{ hovered.name }}</strong>
          <span>{{ i18n.number(hovered.value) }} {{ 'unit.setsPerWeek' | t }}</span>
        </div>
      }
      @if (chip() && selectedLine(); as muscle) {
        <div class="chip-bar">
          <span class="dot" [style.background]="fills().get(muscle.id)"></span>
          <span class="chip-text">
            @let picked = describe()(muscle);
            <strong>{{ picked.name }}</strong>
            <span>{{ i18n.number(picked.value) }} {{ 'unit.setsPerWeek' | t }}</span>
          </span>
          @if (detailsBase(); as base) {
            <a [routerLink]="[base, muscle.id]">{{ 'panel.details' | t }} →</a>
          }
          <button type="button" [attr.aria-label]="'panel.close' | t" (click)="selected.set(null)">
            ×
          </button>
        </div>
      }
      <div class="views" role="group" [attr.aria-label]="'map3d.views' | t">
        <button type="button" [class.selected]="facing() === 'front'" (click)="turnTo(0)">
          {{ 'map.front' | t }}
        </button>
        <button type="button" [class.selected]="facing() === 'back'" (click)="turnTo(Math.PI)">
          {{ 'map.back' | t }}
        </button>
      </div>
    </div>
    <p class="hint">{{ 'map3d.hint' | t }}</p>
  `,
  styles: `
    :host {
      display: block;
    }
    .stage {
      position: relative;
      aspect-ratio: 3 / 4;
      max-height: 70vh;
      margin: 0 auto;
    }
    @media (max-width: 720px) {
      .stage {
        max-height: 58vh;
      }
    }
    canvas {
      display: block;
      width: 100%;
      height: 100%;
      opacity: 0;
      transition: opacity 400ms;
      cursor: grab;
      touch-action: pan-y;
    }
    .ready canvas {
      opacity: 1;
    }
    canvas:active {
      cursor: grabbing;
    }
    .loading {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      color: var(--text-secondary);
      font-size: 13px;
    }
    .tooltip {
      position: absolute;
      display: grid;
      gap: 2px;
      padding: 7px 10px;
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
    .views {
      position: absolute;
      top: 4px;
      right: 4px;
      display: flex;
      gap: 4px;
      padding: 3px;
      border-radius: 999px;
      background: var(--surface-2);
    }
    .views button {
      padding: 4px 12px;
      border: none;
      border-radius: 999px;
      background: none;
      color: var(--text-secondary);
      font-size: 12px;
    }
    .views button.selected {
      background: var(--surface-1);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
      color: var(--text-primary);
      font-weight: 600;
    }
    /* On a phone the panel is below the fold: the essentials over the figure. */
    .chip-bar {
      position: absolute;
      right: 6px;
      bottom: 6px;
      left: 6px;
      display: none;
      align-items: center;
      gap: 10px;
      padding: 8px 8px 8px 12px;
      border-radius: 12px;
      background: color-mix(in srgb, var(--surface-1) 92%, transparent);
      box-shadow:
        0 0 0 1px var(--border),
        0 6px 18px rgba(0, 0, 0, 0.14);
      backdrop-filter: blur(8px);
    }
    @media (max-width: 720px) {
      .chip-bar {
        display: flex;
      }
    }
    .chip-bar .dot {
      flex: none;
      width: 12px;
      height: 12px;
      border-radius: 4px;
    }
    .chip-text {
      display: grid;
      flex: 1;
      min-width: 0;
      font-size: 13px;
    }
    .chip-text strong {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .chip-bar a {
      color: var(--link);
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
    }
    .chip-bar button {
      width: 30px;
      height: 30px;
      padding: 0;
      border-radius: 50%;
      line-height: 1;
    }
    .hint {
      margin: 6px 0 0;
      color: var(--text-secondary);
      font-size: 12px;
      text-align: center;
    }
  `,
})
export class Body3d {
  /** Names and values, for the tooltip. */
  readonly muscles = input.required<MuscleLine[]>();
  /** The fill of each muscle, by id. */
  readonly fills = input.required<Map<string, string>>();
  /** Muscles kept in full colour, the others fade; null for all. */
  readonly shown = input<ReadonlySet<string> | null>(null);
  /** Muscles merged into groups (muscle id to group key), seams and selection included. */
  readonly groups = input<ReadonlyMap<string, string> | null>(null);
  /** The user's muscle list on the figure: parts, added muscles, merges, hidden muscles. */
  readonly layout = input<FigureLayout>(PLAIN_LAYOUT);
  /**
   * `place`: a tap gives the point of the skin touched (to put a muscle there) instead of
   * selecting a muscle.
   */
  readonly mode = input<'explore' | 'place'>('explore');
  /** In `place` mode: the point touched, and the referential muscle's area it is in. */
  readonly pointed = output<{ at: Point; region: string }>();
  /** What the tooltip and the selection strip say about a muscle (or its group). */
  readonly describe = input<(muscle: MuscleLine) => { name: string; value: number }>((muscle) => ({
    name: shortName(muscle, this.i18n.lang()),
    value: muscle.sets_per_week,
  }));
  /** The selected muscle, also set from outside (a list, a card). */
  readonly selected = model<string | null>(null);
  /** Whether the other muscles fade while one is selected. */
  readonly dimOthers = input(true);
  /** Whether a phone shows the selected muscle in a strip over the figure. */
  readonly chip = input(true);
  /** Where a muscle's page is, for the link under a selection; none when null. */
  readonly detailsBase = input<string | null>(null);
  /** WebGL is not available: show the 2D map instead. */
  readonly unsupported = output<void>();

  protected readonly i18n = inject(I18n);
  protected readonly Math = Math;
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly dark = prefersDark();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  private readonly scene = signal<BodyScene | null>(null);
  protected readonly ready = computed(() => this.scene() !== null);
  protected readonly hover = signal<Hover | null>(null);
  protected readonly facing = signal<'front' | 'back'>('front');
  private readonly byId = computed(() => new Map(this.muscles().map((m) => [m.id, m])));
  protected readonly selectedLine = computed(() => {
    const id = this.selected();
    return id ? this.byId().get(id) : undefined;
  });

  private press: { x: number; y: number; rotation: number; moved: boolean } | null = null;
  private turn: { from: number; to: number; start: number; duration: number } | null = null;
  private frame = 0;
  private observer: ResizeObserver | null = null;
  private painted = false;

  constructor() {
    afterNextRender(() => {
      this.start().catch(() => this.unsupported.emit());
    });
    effect(() => {
      const scene = this.scene();
      if (!scene) return;
      scene.setColors(
        { body: this.dark() ? '#262626' : '#f3f3f3', muscles: this.fills() },
        !this.painted,
      );
      this.painted = true;
      this.kick();
    });
    effect(() => {
      const scene = this.scene();
      if (!scene) return;
      const selected = this.selected();
      scene.setFocus({
        selected,
        hovered: this.hover()?.muscle.id ?? null,
        shown: this.shown(),
        dim: this.dimOthers(),
      });
      this.kick();
    });
    effect(() => {
      const scene = this.scene();
      if (!scene) return;
      scene.setGroups(this.groups());
      this.kick();
    });
    effect(() => {
      const scene = this.scene();
      if (!scene) return;
      scene.setLayout(this.layout());
      this.kick();
    });
    effect(() => {
      // Turn the selected muscle towards the viewer, whoever selected it.
      const scene = this.scene();
      const selected = this.selected();
      if (scene && selected) this.turnTo(scene.angleFacing(selected), true);
    });
    inject(DestroyRef).onDestroy(() => {
      this.observer?.disconnect();
      cancelAnimationFrame(this.frame);
      this.scene()?.dispose();
    });
  }

  protected turnTo(target: number, exact = false): void {
    const scene = this.scene();
    if (!scene) return;
    const from = scene.rotation;
    // The shortest way round, unless the angle was already chosen that way.
    const to = exact ? target : target + Math.round((from - target) / (2 * Math.PI)) * 2 * Math.PI;
    this.turn = { from, to, start: performance.now(), duration: this.reducedMotion ? 0 : TURN_MS };
    this.kick();
  }

  protected down(event: PointerEvent): void {
    const scene = this.scene();
    if (!scene) return;
    this.turn = null;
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
        this.kick();
      }
      return;
    }
    if (event.pointerType === 'mouse' && this.mode() === 'explore') this.hoverAt(event);
  }

  protected up(event: PointerEvent): void {
    const press = this.press;
    this.press = null;
    if (!press || press.moved) return;
    if (this.mode() === 'place') {
      const hit = this.pointAt(event);
      if (hit) this.pointed.emit({ at: hit.at, region: hit.region });
      return;
    }
    const muscle = this.muscleAt(event);
    // A tap on the selected muscle, or beside the figure, lets go.
    this.selected.set(muscle && muscle.id !== this.selected() ? muscle.id : null);
  }

  protected cancel(): void {
    this.press = null;
  }

  protected leave(): void {
    if (this.press) return;
    this.hover.set(null);
  }

  private async start(): Promise<void> {
    if (!webglAvailable()) {
      this.unsupported.emit();
      return;
    }
    const [{ BodyScene }, buffer] = await Promise.all([
      import('./body-3d.scene'),
      fetch('models/body.bin').then((response) => {
        if (!response.ok) throw new Error(`body: ${response.status}`);
        return response.arrayBuffer();
      }),
    ]);
    const scene = new BodyScene(this.canvas().nativeElement, decodeBody(buffer));
    const stage = this.stage().nativeElement;
    const resize = () => {
      scene.resize(stage.clientWidth, stage.clientHeight);
      this.kick();
    };
    this.observer = new ResizeObserver(resize);
    this.observer.observe(stage);
    this.scene.set(scene);
    resize();
    if (!this.reducedMotion && this.selected() === null) {
      // One turn on arrival: the figure is 3D and has a back.
      scene.rotation = -2 * Math.PI;
      this.turn = { from: -2 * Math.PI, to: 0, start: performance.now(), duration: 2200 };
      this.kick();
    }
  }

  private hoverAt(event: PointerEvent): void {
    const muscle = this.muscleAt(event);
    const box = this.stage().nativeElement.getBoundingClientRect();
    this.hover.set(
      muscle ? { muscle, x: event.clientX - box.left, y: event.clientY - box.top } : null,
    );
  }

  private pointAt(event: PointerEvent) {
    const scene = this.scene();
    if (!scene) return null;
    const box = this.canvas().nativeElement.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 2 - 1;
    const y = -((event.clientY - box.top) / box.height) * 2 + 1;
    return scene.pickPoint(x, y);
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

  /** Renders frames while anything moves: a turn, a colour change, the selection's glow. */
  private kick(): void {
    if (this.frame) return;
    const step = (now: number) => {
      this.frame = 0;
      const scene = this.scene();
      if (!scene) return;
      let turning = false;
      if (this.turn) {
        const t =
          this.turn.duration > 0 ? Math.min(1, (now - this.turn.start) / this.turn.duration) : 1;
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        scene.rotation = this.turn.from + (this.turn.to - this.turn.from) * eased;
        this.updateFacing();
        turning = t < 1;
        if (!turning) this.turn = null;
      }
      const moving = scene.update(now);
      scene.render();
      if (turning || moving) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  private updateFacing(): void {
    const angle = ((this.scene()!.rotation % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    this.facing.set(angle > Math.PI / 2 && angle < (3 * Math.PI) / 2 ? 'back' : 'front');
  }
}

function webglAvailable(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}
