/**
 * The 3D muscle map: MakeHuman's CC0 body (see web/scripts/build-body.py) with each muscle
 * painted on its surface.
 *
 * - A muscle is a region, an ellipsoid (see body-3d.regions.ts): each point of the skin takes
 *   the region it lies deepest in, with a thin groove where two meet.
 * - Muscles painted as one group share one patch of colour, no groove.
 * - The body can wear a second paint, such as Hevy's groups, left of a curtain that slides
 *   across the view: both paints show at once, one half each.
 *
 * The regions are placed on the male body. The female one has the same vertices, moved: each
 * keeps the muscle it has on the male, so one set of regions paints both.
 *
 * All of it is read from a float texture in the fragment shader, which keeps clear of the
 * uniform limits of phone GPUs. Picking runs the same tests on the CPU.
 *
 * The scene animates itself (colours, glow, camera); `update` advances it and says whether
 * another frame is needed, so the page only renders while something moves.
 */
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DataTexture,
  DirectionalLight,
  FloatType,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NearestFilter,
  PerspectiveCamera,
  PlaneGeometry,
  RGBAFormat,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Triangle,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';

import { BodySurface } from './body-3d.mesh';
import { DEPTH_OFFSET, REGIONS, basis } from './body-3d.regions';

/** Both sides of every region, as matrices taking figure space into the unit sphere. */
const INSTANCES = REGIONS.flatMap((region) =>
  [1, -1].map((side) => {
    const axis = region.axis ?? [0, 1, 0];
    const [x, y, z] = basis([axis[0] * side, axis[1], axis[2]]);
    const toWorld = new Matrix4().makeBasis(
      new Vector3(...x).multiplyScalar(region.size[0]),
      new Vector3(...y).multiplyScalar(region.size[1]),
      new Vector3(...z).multiplyScalar(region.size[2]),
    );
    const centre = new Vector3(region.at[0] * side, region.at[1], region.at[2]);
    toWorld.setPosition(centre);
    return {
      muscle: region.muscle,
      centre,
      toUnit: toWorld.invert(),
    };
  }),
);
const COUNT = INSTANCES.length;

const VERTEX_HEAD = /* glsl */ `
attribute vec3 onMale;
varying vec3 vFigure;
`;
const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vFigure;
uniform highp sampler2D uRegions;
uniform vec3 uBody;
uniform float uCurtain;
`;
const REGION_TEXELS = 8;
/**
 * Regions (texels 0-3: the matrix, 4: fill and glow, 5: group, 6 and 7: the same in the
 * second paint). A groove where two areas meet, unless they share a group.
 */
const FRAGMENT_COLOR = /* glsl */ `
bool second = gl_FragCoord.x < uCurtain;
float best = 1.0;
float next = 1.0;
float bestGroup = -1.0;
float nextGroup = -2.0;
vec3 fill = uBody;
float regionGlow = 0.0;
for (int i = 0; i < ${COUNT}; i++) {
  mat4 toUnit = mat4(
    texelFetch(uRegions, ivec2(0, i), 0),
    texelFetch(uRegions, ivec2(1, i), 0),
    texelFetch(uRegions, ivec2(2, i), 0),
    texelFetch(uRegions, ivec2(3, i), 0));
  vec3 local = (toUnit * vec4(vFigure, 1.0)).xyz;
  float depth = dot(local, local);
  float group = texelFetch(uRegions, ivec2(second ? 7 : 5, i), 0).x;
  if (depth < best) {
    vec4 look = texelFetch(uRegions, ivec2(second ? 6 : 4, i), 0);
    next = best;
    nextGroup = bestGroup;
    best = depth;
    bestGroup = group;
    fill = look.rgb;
    regionGlow = look.a;
  } else if (depth < next) {
    next = depth;
    nextGroup = group;
  }
}
float edge = nextGroup == bestGroup ? 1.0 : next - best;
// Towards the bare skin the paint fades out, which hides the facets of the mesh; the groove
// only marks where two areas meet.
float cover = best < 1.0 ? smoothstep(0.0, 0.09, 1.0 - best) : 0.0;
float groove = 1.0 - 0.3 * cover * (1.0 - smoothstep(0.0, 0.06, edge));
diffuseColor.rgb = mix(uBody, fill, cover) * groove;
`;
/** The selected muscle lights up in its own colour, more towards its silhouette. */
const FRAGMENT_GLOW = /* glsl */ `
#include <emissivemap_fragment>
float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
totalEmissiveRadiance += fill * cover * regionGlow * (0.5 + 0.5 * rim);
`;

/** One way to colour the body. */
export interface Paint {
  /** Muscle id to fill. */
  fills: ReadonlyMap<string, string>;
  /** Muscles merged into one patch (muscle id to group key), seams and selection included. */
  groups?: ReadonlyMap<string, string>;
  /** Muscles kept in full colour, the others fade; null for all. */
  shown: ReadonlySet<string> | null;
}

/** What stands out: the selected muscle glows, or the group it is painted with. */
export interface Focus {
  selected: string | null;
  hovered: string | null;
}

/** A side of a region, as painted. */
interface Area {
  id: string;
  at: Vector3;
  /** Its look in the first paint, then in the second. */
  looks: [Look, Look];
}

interface Look {
  from: Color;
  to: Color;
  fill: Color;
  glow: number;
}

const COLOR_MS = 450;
const CAMERA_MS = 700;
const MORPH_MS = 600;
/** How far the camera stands from the whole figure, and how close it comes. */
const FAR = 4.4;
const NEAR = 2.2;
/** What is in view, in metres: the whole figure and some air, at least this wide. */
const WHOLE = { height: 1.9, width: 0.8, centre: 0.88 };
/** The height of the middle of the trunk, where most muscles are. */
const TRUNK = 1.2;
/** How much closer a selected muscle is seen. */
const SELECTED_ZOOM = 1.75;
export const MAX_ZOOM = 5;

/** What the camera shows: how close, and around which height. */
interface View {
  zoom: number;
  height: number;
}

/** A body as drawn: where its vertices are, and which way they face. */
interface Shape {
  positions: Float32Array;
  normals: Float32Array;
}

function look(): Look {
  return { from: new Color(), to: new Color(), fill: new Color(), glow: 0 };
}

/** Owns the WebGL scene: build once, recolour, focus, turn, pick. */
export class BodyScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(26, 1, 0.1, 20);
  private readonly figure = new Group();
  private readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly male: Shape;
  private shapeFrom: Shape;
  private shapeTo: Shape;
  private shapeStart = -Infinity;
  /** Whether the vertices are where `shapeTo` puts them. */
  private settled = true;
  private readonly material = new MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
  private readonly regionData = new Float32Array(REGION_TEXELS * 4 * COUNT);
  private readonly regionTexture = floatTexture(this.regionData, REGION_TEXELS, COUNT);
  /** Pixels from the left the second paint covers. */
  private readonly curtainAt = { value: 0 };
  private readonly body = new Color();
  private readonly raycaster = new Raycaster();

  private readonly areas: Area[] = INSTANCES.map((i) => ({
    id: i.muscle,
    at: i.centre,
    looks: [look(), look()],
  }));
  private bodyColor = '#f3f3f3';
  private paints: [Paint, Paint] = [
    { fills: new Map(), shown: null },
    { fills: new Map(), shown: null },
  ];
  private focus: Focus = { selected: null, hovered: null };
  /** Share of the width the second paint covers, as it moves to where it was sent. */
  private curtain = 0;
  private curtainFrom = 0;
  private curtainTo = 0;
  private curtainStart = -Infinity;
  private colorStart = -Infinity;
  private view: View = { zoom: 1, height: WHOLE.centre };
  private viewFrom = this.view;
  private viewTo = this.view;
  private viewStart = -Infinity;
  /** The view a selection closed in from, to go back to; none once zoomed by hand. */
  private viewBefore: View | null = null;
  private aspect = 1;

  constructor(canvas: HTMLCanvasElement, surface: BodySurface) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.scene.add(new HemisphereLight(0xffffff, 0x9a9a9a, 1.45));
    this.scene.add(new AmbientLight(0xffffff, 0.2));
    const key = new DirectionalLight(0xffffff, 1.7);
    key.position.set(1.4, 2.6, 3);
    this.scene.add(key);
    const rim = new DirectionalLight(0xffffff, 1.1);
    rim.position.set(-2, 1.6, -2.6);
    this.scene.add(rim);

    INSTANCES.forEach((instance, i) => {
      this.regionData.set(instance.toUnit.elements, i * REGION_TEXELS * 4);
    });
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms['uRegions'] = { value: this.regionTexture };
      shader.uniforms['uBody'] = { value: this.body };
      shader.uniforms['uCurtain'] = this.curtainAt;
      shader.vertexShader =
        VERTEX_HEAD +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvFigure = onMale;',
        );
      shader.fragmentShader =
        FRAGMENT_HEAD +
        shader.fragmentShader
          .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAGMENT_COLOR)
          .replace('#include <emissivemap_fragment>', FRAGMENT_GLOW);
    };

    this.male = shapeOf(surface.positions, surface.indices);
    this.shapeFrom = this.shapeTo = this.male;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.male.positions.slice(), 3));
    geometry.setAttribute('normal', new BufferAttribute(this.male.normals.slice(), 3));
    geometry.setAttribute('onMale', new BufferAttribute(this.male.positions, 3));
    geometry.setIndex(new BufferAttribute(surface.indices, 1));
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.position.z = DEPTH_OFFSET;
    this.figure.add(this.mesh);
    this.scene.add(this.figure);
    this.scene.add(groundShadow());
    this.placeCamera();
    this.retarget(true);
  }

  get rotation(): number {
    return this.figure.rotation.y;
  }

  set rotation(radians: number) {
    this.figure.rotation.y = radians;
  }

  /**
   * New colours, blended in over a moment unless `instant`: the body itself, the muscles,
   * and the second paint (the first again when there is none).
   */
  setPaints(body: string, paint: Paint, second: Paint | null, instant = false): void {
    this.bodyColor = body;
    this.paints = [paint, second ?? paint];
    this.retarget(instant);
  }

  /** Covers this share of the width, from the left, with the second paint. */
  slideCurtain(share: number, instant = false): void {
    if (share === this.curtainTo && !instant) return;
    this.curtainFrom = this.curtain;
    this.curtainTo = share;
    this.curtainStart = instant ? -Infinity : performance.now();
  }

  setFocus(focus: Focus): void {
    const before = this.focus.selected;
    this.focus = focus;
    this.retarget(false);
    if (focus.selected === before) return;
    const centre = focus.selected ? this.centreOf(focus.selected) : null;
    if (centre) {
      // Close in on the muscle, unless it is already seen from closer.
      if (before === null) this.viewBefore = this.viewTo;
      this.lookAt(Math.max(SELECTED_ZOOM, this.viewTo.zoom), centre.y);
    } else if (this.viewBefore) {
      this.lookAt(this.viewBefore.zoom, this.viewBefore.height);
      this.viewBefore = null;
    }
  }

  /** How close the figure is seen, or will be once the camera stops: 1 is all of it. */
  get zoom(): number {
    return this.viewTo.zoom;
  }

  /**
   * Closes in by a factor (below 1, steps back). What is at `y`, from -1 at the bottom to 1
   * at the top, stays there; without it the view keeps its centre, or goes to the trunk when
   * all of the figure was in view. `instant` follows a gesture.
   */
  zoomBy(factor: number, y?: number, instant = false): void {
    const { zoom } = this.viewTo;
    const height = y === undefined && zoom === 1 ? TRUNK : this.viewTo.height;
    const next = Math.min(MAX_ZOOM, Math.max(1, zoom * factor));
    const at = y ?? 0;
    const held = height + at * this.halfHeight(zoom);
    this.viewBefore = null;
    this.lookAt(next, held - at * this.halfHeight(next), instant);
  }

  /** Moves the view up or down by a share of what is in view, following a gesture. */
  pan(share: number): void {
    const { zoom, height } = this.viewTo;
    this.viewBefore = null;
    this.lookAt(zoom, height + share * 2 * this.halfHeight(zoom), true);
  }

  /** Draws another body, given by its vertices, or the male one; the figure morphs into it. */
  setBody(surface: BodySurface | null, instant = false): void {
    const next = surface
      ? shapeOf(asTallAs(this.male.positions, surface.positions), surface.indices)
      : this.male;
    if (next === this.shapeTo) return;
    this.shapeFrom = this.settled
      ? this.shapeTo
      : {
          positions: this.attribute('position').slice(),
          normals: this.attribute('normal').slice(),
        };
    this.shapeTo = next;
    this.settled = false;
    this.shapeStart = instant ? -Infinity : performance.now();
  }

  /** The figure's rotation that turns the nearest side of a muscle towards the viewer. */
  angleFacing(muscle: string): number {
    const current = this.rotation;
    let best = current;
    let bestTurn = Infinity;
    for (const { at } of this.areasOf(muscle)) {
      const facing = -Math.atan2(at.x, at.z + DEPTH_OFFSET);
      const turns = Math.round((current - facing) / (2 * Math.PI));
      const target = facing + turns * 2 * Math.PI;
      if (Math.abs(target - current) < bestTurn) {
        bestTurn = Math.abs(target - current);
        best = target;
      }
    }
    return best;
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.aspect = width / height;
    this.placeCamera();
  }

  /** Advances colours, glow and camera to `now`. Returns true while something still moves. */
  update(now: number): boolean {
    const t = Math.min(1, (now - this.colorStart) / COLOR_MS);
    const eased = ease(t);
    const pulse = 0.75 + 0.25 * Math.sin(now / 260);
    for (const s of this.areas) {
      s.looks.forEach((l, i) => {
        l.fill.copy(l.from).lerp(l.to, eased);
        l.glow = this.together(i, s.id, this.focus.selected)
          ? 0.6 * pulse
          : this.together(i, s.id, this.focus.hovered)
            ? 0.3
            : 0;
      });
    }
    this.writeTextures();
    const v = Math.min(1, (now - this.viewStart) / CAMERA_MS);
    const e = ease(v);
    this.view = {
      zoom: this.viewFrom.zoom + (this.viewTo.zoom - this.viewFrom.zoom) * e,
      height: this.viewFrom.height + (this.viewTo.height - this.viewFrom.height) * e,
    };
    this.placeCamera();
    const c = Math.min(1, (now - this.curtainStart) / CAMERA_MS);
    this.curtain = this.curtainFrom + (this.curtainTo - this.curtainFrom) * ease(c);
    this.curtainAt.value = this.curtain * this.renderer.domElement.width;
    this.morph(now);
    // The selected muscle keeps pulsing.
    return !this.settled || t < 1 || v < 1 || c < 1 || this.focus.selected !== null;
  }

  /** The muscle under a point given in normalised device coordinates (-1 to 1). */
  pick(x: number, y: number): string | null {
    this.raycaster.setFromCamera(new Vector2(x, y), this.camera);
    const hit = this.raycaster.intersectObject(this.mesh, false)[0];
    if (!hit) return null;
    // Where that point of the skin is on the male body, which the regions are placed on.
    const { position, onMale } = this.mesh.geometry.attributes;
    const corners = [hit.face!.a, hit.face!.b, hit.face!.c];
    const at = (from: typeof position) =>
      corners.map((i) => new Vector3().fromBufferAttribute(from, i)) as [Vector3, Vector3, Vector3];
    const point = Triangle.getInterpolation(
      this.mesh.worldToLocal(hit.point.clone()),
      ...at(position),
      ...at(onMale),
      new Vector3(),
    );
    if (!point) return null;
    let best = 1;
    let muscle: string | null = null;
    const local = new Vector3();
    for (const instance of INSTANCES) {
      const depth = local.copy(point).applyMatrix4(instance.toUnit).lengthSq();
      if (depth < best) {
        best = depth;
        muscle = instance.muscle;
      }
    }
    return muscle;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.scene.traverse((object) => {
      if (object instanceof Mesh) {
        object.geometry.dispose();
        (object.material as MeshBasicMaterial).dispose();
      }
    });
    this.regionTexture.dispose();
    this.renderer.dispose();
  }

  private areasOf(muscle: string): Area[] {
    return this.areas.filter((area) => area.id === muscle);
  }

  private centreOf(muscle: string): Vector3 | null {
    const areas = this.areasOf(muscle);
    if (areas.length === 0) return null;
    return areas.reduce((sum, a) => sum.add(a.at), new Vector3()).divideScalar(areas.length);
  }

  private groupKey(paint: number, muscle: string): string {
    return this.paints[paint].groups?.get(muscle) ?? muscle;
  }

  /** Whether a paint shows a muscle with another: the same one, or in the same group. */
  private together(paint: number, muscle: string, other: string | null): boolean {
    return other !== null && this.groupKey(paint, muscle) === this.groupKey(paint, other);
  }

  /** Works out every area's colours from the paints and the focus, then blends to them. */
  private retarget(instant: boolean): void {
    this.body.set(this.bodyColor);
    for (const s of this.areas) {
      s.looks.forEach((l, i) => {
        // Start from wherever the blend has got to.
        l.from.copy(l.fill);
        l.to.copy(this.colorOf(i, s.id));
        if (instant) {
          l.from.copy(l.to);
          l.fill.copy(l.to);
        }
      });
    }
    this.colorStart = instant ? -Infinity : performance.now();
    this.writeTextures();
  }

  /** A muscle's colour in a paint, faded towards the body when something else stands out. */
  private colorOf(paint: number, id: string): Color {
    const { fills, shown } = this.paints[paint];
    const fill = new Color(fills.get(id) ?? this.bodyColor);
    const { selected } = this.focus;
    if (shown && !shown.has(id)) return fill.lerp(this.body, 0.82);
    if (selected !== null && !this.together(paint, id, selected)) {
      return fill.lerp(this.body, 0.62);
    }
    return fill;
  }

  private writeTextures(): void {
    const keys = new Map<string, number>();
    /** A number for the patch a muscle belongs to in a paint. */
    const group = (paint: number, id: string) => {
      const key = `${paint}:${this.groupKey(paint, id)}`;
      if (!keys.has(key)) keys.set(key, keys.size);
      return keys.get(key)!;
    };
    const texel = ({ fill, glow }: Look) => [fill.r, fill.g, fill.b, glow];
    this.areas.forEach((s, i) => {
      const [first, second] = s.looks;
      this.regionData.set(
        [...texel(first), ...[group(0, s.id), 0, 0, 0], ...texel(second), group(1, s.id)],
        (i * REGION_TEXELS + 4) * 4,
      );
    });
    this.regionTexture.needsUpdate = true;
  }

  private attribute(name: 'position' | 'normal'): Float32Array {
    return this.mesh.geometry.attributes[name].array as Float32Array;
  }

  /** Moves the vertices on their way to the body asked for. */
  private morph(now: number): void {
    if (this.settled) return;
    const t = Math.min(1, (now - this.shapeStart) / MORPH_MS);
    const eased = ease(t);
    const [from, to] = [this.shapeFrom, this.shapeTo];
    blend(this.attribute('position'), from.positions, to.positions, eased);
    blend(this.attribute('normal'), from.normals, to.normals, eased);
    const { geometry } = this.mesh;
    geometry.attributes['position'].needsUpdate = true;
    geometry.attributes['normal'].needsUpdate = true;
    this.settled = t === 1;
    if (this.settled) geometry.computeBoundingSphere();
  }

  /** Half the height in view, in metres. */
  private halfHeight(zoom: number): number {
    return Math.max(WHOLE.height, WHOLE.width / this.aspect) / 2 / zoom;
  }

  /** Sends the camera there, without ever leaving the figure. */
  private lookAt(zoom: number, height: number, instant = false): void {
    // As much air above and below the figure as when all of it is seen.
    const reach = Math.max(0, WHOLE.height / 2 - this.halfHeight(zoom));
    this.viewFrom = this.view;
    this.viewTo = {
      zoom,
      height: Math.min(WHOLE.centre + reach, Math.max(WHOLE.centre - reach, height)),
    };
    this.viewStart = instant ? -Infinity : performance.now();
  }

  private placeCamera(): void {
    const { zoom, height } = this.view;
    const distance = Math.max(NEAR, FAR / zoom);
    this.camera.position.set(0, height + 0.06, distance);
    this.camera.lookAt(0, height, 0);
    this.camera.fov = (2 * Math.atan(this.halfHeight(zoom) / distance) * 180) / Math.PI;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }
}

function shapeOf(positions: Float32Array, indices: Uint16Array): Shape {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  return { positions, normals: geometry.attributes['normal'].array as Float32Array };
}

/** A body scaled to the height of another, so both fill the view. Feet are at 0. */
function asTallAs(model: Float32Array, positions: Float32Array): Float32Array {
  const scale = heightOf(model) / heightOf(positions);
  return positions.map((v) => v * scale);
}

function heightOf(positions: Float32Array): number {
  let top = 0;
  for (let i = 1; i < positions.length; i += 3) top = Math.max(top, positions[i]);
  return top;
}

function blend(out: Float32Array, from: Float32Array, to: Float32Array, t: number): void {
  for (let i = 0; i < out.length; i++) out[i] = from[i] + (to[i] - from[i]) * t;
}

function floatTexture(data: Float32Array, width: number, height: number): DataTexture {
  const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

function ease(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** A soft round shadow under the feet, so the figure stands somewhere. */
function groundShadow(): Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(0,0,0,0.22)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const shadow = new Mesh(
    new PlaneGeometry(0.7, 0.4),
    new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  return shadow;
}
