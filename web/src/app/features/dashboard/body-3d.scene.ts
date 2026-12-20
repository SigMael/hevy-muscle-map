/**
 * The 3D muscle map: MakeHuman's CC0 body (see web/scripts/build-body.py) with each muscle
 * painted on its surface, following the user's own muscle list.
 *
 * - A muscle of the referential is a region, an ellipsoid (see body-3d.regions.ts): each
 *   point of the skin takes the region it lies deepest in, with a thin groove where two meet.
 * - A split muscle's region goes, point by point, to the part with the nearest seed (see
 *   PART_SEEDS).
 * - An optional muscle is a region too, left out of the figure until the user adds it.
 * - Merged muscles (and Hevy's groups, in its view) share one patch of colour, no groove.
 *
 * All of it is read from float textures in the fragment shader, which keeps clear of the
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
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';

import type { FigureLayout } from '../../core/figure-layout';
import { BodySurface } from './body-3d.mesh';
import { DEPTH_OFFSET, PART_SEEDS, REGIONS, V, basis } from './body-3d.regions';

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
      optional: region.optional ?? false,
      view: region.view === undefined ? null : region.view * side,
      centre,
      toUnit: toWorld.invert(),
    };
  }),
);
const COUNT = INSTANCES.length;
const MAX_SEEDS = 128;

const VERTEX_HEAD = /* glsl */ `
varying vec3 vFigure;
`;
const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vFigure;
uniform highp sampler2D uRegions;
uniform highp sampler2D uSeeds;
uniform int uSeedCount;
uniform vec3 uBody;
`;
/**
 * Regions (texels 0-3: the matrix, 4: fill and glow, 5: group, split, absent, optional),
 * then the split parts. Absent regions (optional muscles not in the list) are skipped;
 * optional ones present are drawn over the others. A groove where two areas meet, unless
 * they share a group.
 */
const FRAGMENT_COLOR = /* glsl */ `
float best = 1.0;
float bestRaw = 1.0;
float second = 1.0;
float bestGroup = -1.0;
float secondGroup = -2.0;
float split = -1.0;
vec3 fill = uBody;
float regionGlow = 0.0;
for (int i = 0; i < ${COUNT}; i++) {
  vec4 meta = texelFetch(uRegions, ivec2(5, i), 0);
  if (meta.z > 0.5) continue;
  mat4 toUnit = mat4(
    texelFetch(uRegions, ivec2(0, i), 0),
    texelFetch(uRegions, ivec2(1, i), 0),
    texelFetch(uRegions, ivec2(2, i), 0),
    texelFetch(uRegions, ivec2(3, i), 0));
  vec3 local = (toUnit * vec4(vFigure, 1.0)).xyz;
  float depth = dot(local, local);
  float rank = meta.w > 0.5 && depth < 1.0 ? depth - 1.0 : depth;
  if (rank < best) {
    vec4 look = texelFetch(uRegions, ivec2(4, i), 0);
    second = best;
    secondGroup = bestGroup;
    best = rank;
    bestRaw = depth;
    bestGroup = meta.x;
    split = meta.y;
    fill = look.rgb;
    regionGlow = look.a;
  } else if (rank < second) {
    second = rank;
    secondGroup = meta.x;
  }
}
float seam = secondGroup == bestGroup ? 1.0 : second - best;
float edge = min(seam, 1.0 - bestRaw);
if (best < 1.0 && split >= 0.0) {
  float near1 = 1e9;
  float near2 = 1e9;
  for (int s = 0; s < uSeedCount; s++) {
    vec4 seed = texelFetch(uSeeds, ivec2(0, s), 0);
    if (seed.w != split) continue;
    float d = distance(vFigure, seed.xyz);
    if (d < near1) {
      near2 = near1;
      near1 = d;
      vec4 look = texelFetch(uSeeds, ivec2(1, s), 0);
      fill = look.rgb;
      regionGlow = look.a;
    } else if (d < near2) {
      near2 = d;
    }
  }
  edge = min(edge, (near2 - near1) * 15.0);
}
bool painted = best < 1.0;
float groove = painted ? 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.06, edge)) : 1.0;
diffuseColor.rgb = fill * groove;
`;
/** The selected muscle lights up in its own colour, more towards its silhouette. */
const FRAGMENT_GLOW = /* glsl */ `
#include <emissivemap_fragment>
float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
totalEmissiveRadiance += fill * regionGlow * (0.5 + 0.5 * rim);
`;

export interface BodyColors {
  /** The figure where no muscle is painted. */
  body: string;
  /** Muscle id (in the user's list) to fill. */
  muscles: Map<string, string>;
}

/** What stands out: the selected muscle glows, muscles outside `shown` fade. */
export interface Focus {
  selected: string | null;
  hovered: string | null;
  /** Muscles kept in full colour; null for all. */
  shown: ReadonlySet<string> | null;
  /** Whether the others fade while one is selected. */
  dim?: boolean;
}

/** Something painted: a region's side or a part's seed. Null id: hidden. */
interface Spot {
  id: string | null;
  at: Vector3;
  from: Color;
  to: Color;
  fill: Color;
  glow: number;
}

interface Seed extends Spot {
  split: number;
}

const COLOR_MS = 450;
const CAMERA_MS = 700;
const FAR = { distance: 4.4, height: 0.88 };

function spot(id: string | null, at: Vector3): Spot {
  return { id, at, from: new Color(), to: new Color(), fill: new Color(), glow: 0 };
}

/** Owns the WebGL scene: build once, lay out, recolour, focus, turn, pick. */
export class BodyScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(26, 1, 0.1, 20);
  private readonly figure = new Group();
  private readonly mesh: Mesh;
  private readonly material = new MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
  private readonly regionData = new Float32Array(6 * 4 * COUNT);
  private readonly seedData = new Float32Array(2 * 4 * MAX_SEEDS);
  private readonly regionTexture = floatTexture(this.regionData, 6, COUNT);
  private readonly seedTexture = floatTexture(this.seedData, 2, MAX_SEEDS);
  private readonly counts = { seeds: { value: 0 } };
  private readonly body = new Color();
  private readonly raycaster = new Raycaster();

  private layout: FigureLayout = { areas: {}, added: [], splits: [] };
  private areas: Spot[] = INSTANCES.map((i) => spot(i.muscle, i.centre));
  /** For each region: the index of the split it belongs to, or -1. */
  private splitOf = new Array<number>(COUNT).fill(-1);
  /** For each region: whether it is left out (an optional muscle not in the list). */
  private absent = INSTANCES.map((i) => i.optional);
  private seeds: Seed[] = [];
  private groupOf = new Map<string, string>();
  private colors: BodyColors = { body: '#f3f3f3', muscles: new Map() };
  private focus: Focus = { selected: null, hovered: null, shown: null };
  private colorStart = -Infinity;
  private view = { ...FAR };
  private viewFrom = { ...FAR };
  private viewTo = { ...FAR };
  private viewStart = -Infinity;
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
      this.regionData.set(instance.toUnit.elements, i * 24);
    });
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms['uRegions'] = { value: this.regionTexture };
      shader.uniforms['uSeeds'] = { value: this.seedTexture };
      shader.uniforms['uSeedCount'] = this.counts.seeds;
      shader.uniforms['uBody'] = { value: this.body };
      shader.vertexShader =
        VERTEX_HEAD +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvFigure = position;',
        );
      shader.fragmentShader =
        FRAGMENT_HEAD +
        shader.fragmentShader
          .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAGMENT_COLOR)
          .replace('#include <emissivemap_fragment>', FRAGMENT_GLOW);
    };

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(surface.positions, 3));
    geometry.setIndex(new BufferAttribute(surface.indices, 1));
    geometry.computeVertexNormals();
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.position.z = DEPTH_OFFSET;
    this.figure.add(this.mesh);
    this.scene.add(this.figure);
    this.scene.add(groundShadow());
    this.placeCamera();
    this.setLayout(this.layout);
  }

  get rotation(): number {
    return this.figure.rotation.y;
  }

  set rotation(radians: number) {
    this.figure.rotation.y = radians;
  }

  /** The user's muscle list on the figure: merges, hidden muscles, parts, added muscles. */
  setLayout(layout: FigureLayout): void {
    this.layout = layout;
    const added = new Set(layout.added);
    const splitIndex = new Map(layout.splits.map((split, k) => [split.muscle, k]));
    this.absent = INSTANCES.map((instance) => instance.optional && !added.has(instance.muscle));
    this.areas = INSTANCES.map((instance, i) => {
      const id = instance.muscle in layout.areas ? layout.areas[instance.muscle] : instance.muscle;
      const drawn = !this.absent[i] && !splitIndex.has(instance.muscle);
      return spot(drawn ? id : null, instance.centre);
    });
    this.splitOf = INSTANCES.map((instance) => splitIndex.get(instance.muscle) ?? -1);
    this.seeds = layout.splits
      .flatMap((split, k) =>
        split.parts.flatMap((part) =>
          (PART_SEEDS[part.id] ?? []).flatMap((seed) =>
            sides(seed).map((at) => ({ ...spot(part.hidden ? null : part.id, at), split: k })),
          ),
        ),
      )
      .slice(0, MAX_SEEDS);
    this.counts.seeds.value = this.seeds.length;
    this.retarget(true);
  }

  /** New colours, blended in over a moment unless `instant`. */
  setColors(colors: BodyColors, instant = false): void {
    this.colors = colors;
    this.retarget(instant);
  }

  /**
   * Merges muscles into groups (muscle id to group key), seams and selection included;
   * null keeps every muscle on its own.
   */
  setGroups(groups: ReadonlyMap<string, string> | null): void {
    this.groupOf = new Map(groups ?? []);
    this.retarget(false);
  }

  setFocus(focus: Focus): void {
    this.focus = focus;
    this.retarget(false);
    // Close in on the selected muscle, or step back to the whole figure.
    const centre = focus.selected ? this.centreOf(focus.selected) : null;
    this.viewFrom = { ...this.view };
    this.viewTo = centre
      ? { distance: 2.5, height: Math.min(1.35, Math.max(0.45, centre.y)) }
      : { ...FAR };
    this.viewStart = performance.now();
  }

  /** The figure's rotation that turns the nearest side of a muscle towards the viewer. */
  angleFacing(muscle: string): number {
    const current = this.rotation;
    let best = current;
    let bestTurn = Infinity;
    const facings = [
      ...this.areas.flatMap((s, i) =>
        s.id === muscle ? [INSTANCES[i].view ?? -Math.atan2(s.at.x, s.at.z + DEPTH_OFFSET)] : [],
      ),
      ...this.seeds
        .filter((s) => s.id === muscle)
        .map((s) => -Math.atan2(s.at.x, s.at.z + DEPTH_OFFSET)),
    ];
    for (const facing of facings) {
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
    for (const s of this.allSpots()) {
      s.fill.copy(s.from).lerp(s.to, eased);
      s.glow = this.together(s.id, this.focus.selected)
        ? 0.6 * pulse
        : this.together(s.id, this.focus.hovered)
          ? 0.3
          : 0;
    }
    this.writeTextures();
    const v = Math.min(1, (now - this.viewStart) / CAMERA_MS);
    const e = ease(v);
    this.view = {
      distance: this.viewFrom.distance + (this.viewTo.distance - this.viewFrom.distance) * e,
      height: this.viewFrom.height + (this.viewTo.height - this.viewFrom.height) * e,
    };
    this.placeCamera();
    // The selected muscle keeps pulsing.
    return t < 1 || v < 1 || this.focus.selected !== null;
  }

  /** The muscle under a point given in normalised device coordinates (-1 to 1). */
  pick(x: number, y: number): string | null {
    this.raycaster.setFromCamera(new Vector2(x, y), this.camera);
    const hit = this.raycaster.intersectObject(this.mesh, false)[0];
    if (!hit) return null;
    const point = this.mesh.worldToLocal(hit.point.clone());
    let best = 1;
    let index = -1;
    const local = new Vector3();
    INSTANCES.forEach((instance, i) => {
      if (this.absent[i]) return;
      const depth = local.copy(point).applyMatrix4(instance.toUnit).lengthSq();
      // Optional muscles are drawn over the others, as in the shader.
      const rank = instance.optional && depth < 1 ? depth - 1 : depth;
      if (rank < best) {
        best = rank;
        index = i;
      }
    });
    if (index < 0) return null;
    const split = this.splitOf[index];
    if (split < 0) return this.areas[index].id;
    const seeds = this.seeds.filter((s) => s.split === split);
    return seeds.length
      ? seeds.reduce((a, b) => (point.distanceTo(a.at) <= point.distanceTo(b.at) ? a : b)).id
      : null;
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
    [this.regionTexture, this.seedTexture].forEach((t) => t.dispose());
    this.renderer.dispose();
  }

  private allSpots(): Spot[] {
    return [...this.areas, ...this.seeds];
  }

  private spotsOf(muscle: string): Spot[] {
    return this.allSpots().filter((s) => s.id === muscle);
  }

  private centreOf(muscle: string): Vector3 | null {
    const spots = this.spotsOf(muscle);
    if (spots.length === 0) return null;
    return spots.reduce((sum, s) => sum.add(s.at), new Vector3()).divideScalar(spots.length);
  }

  private groupKey(muscle: string): string {
    return this.groupOf.get(muscle) ?? muscle;
  }

  /** Whether a muscle belongs with another, alone or in its group. */
  private together(muscle: string | null, other: string | null): boolean {
    return muscle !== null && other !== null && this.groupKey(muscle) === this.groupKey(other);
  }

  /** Works out every spot's colour from the palette and the focus, then blends to it. */
  private retarget(instant: boolean): void {
    const body = new Color(this.colors.body);
    this.body.copy(body);
    const now = performance.now();
    for (const s of this.allSpots()) {
      // Start from wherever the blend has got to.
      s.from.copy(s.fill);
      const fill = new Color(
        s.id ? (this.colors.muscles.get(s.id) ?? this.colors.body) : this.colors.body,
      );
      if (s.id !== null) {
        const faded = this.focus.shown !== null && !this.focus.shown.has(s.id);
        const dimmed =
          this.focus.dim !== false &&
          this.focus.selected !== null &&
          !this.together(s.id, this.focus.selected);
        if (faded) fill.lerp(body, 0.82);
        else if (dimmed) fill.lerp(body, 0.62);
      }
      s.to.copy(fill);
      if (instant) {
        s.from.copy(fill);
        s.fill.copy(fill);
      }
    }
    this.colorStart = instant ? -Infinity : now;
    this.writeTextures();
  }

  private writeTextures(): void {
    const keys = new Map<string, number>();
    const group = (id: string | null) => {
      const key = id === null ? '' : this.groupKey(id);
      if (!keys.has(key)) keys.set(key, keys.size);
      return keys.get(key)!;
    };
    this.areas.forEach((s, i) => {
      const at = i * 24 + 16;
      this.regionData.set(
        [
          s.fill.r,
          s.fill.g,
          s.fill.b,
          s.glow,
          group(s.id),
          this.splitOf[i],
          this.absent[i] ? 1 : 0,
          INSTANCES[i].optional ? 1 : 0,
        ],
        at,
      );
    });
    this.seeds.forEach((s, i) => {
      this.seedData.set(
        [s.at.x, s.at.y, s.at.z, s.split, s.fill.r, s.fill.g, s.fill.b, s.glow],
        i * 8,
      );
    });
    this.regionTexture.needsUpdate = true;
    this.seedTexture.needsUpdate = true;
  }

  private placeCamera(): void {
    const { distance, height } = this.view;
    this.camera.position.set(0, height + 0.06, distance);
    this.camera.lookAt(0, height, 0);
    // Keep the whole figure in view when stepped back; closer, a vertical slice of it.
    const visible = (1.9 * distance) / FAR.distance;
    const half = Math.max(visible, 0.8 / this.aspect) / 2;
    this.camera.fov = (2 * Math.atan(half / distance) * 180) / Math.PI;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }
}

/** A point of the right side and its mirror on the left. */
function sides(at: V): Vector3[] {
  return [new Vector3(...at), new Vector3(-at[0], at[1], at[2])];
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
