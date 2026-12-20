/**
 * The 3D muscle map: MakeHuman's CC0 body (see web/scripts/build-body.py) with each muscle
 * painted on its surface. A muscle is a region, an ellipsoid; the fragment shader colours
 * each point with the region it lies deepest in and draws a thin groove where two meet,
 * so edges stay crisp at any zoom. Picking runs the same test on the CPU.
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
  DirectionalLight,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';

import { BodySurface } from './body-3d.mesh';

type V = [number, number, number];

/** Joints of the figure's right side (x < 0), from MakeHuman's helpers once posed. */
const SHOULDER: V = [-0.186, 1.386, 0.018];
const ELBOW: V = [-0.235, 1.139, 0.016];
const WRIST: V = [-0.287, 0.96, 0.208];
const HIP: V = [-0.108, 0.926, -0.008];
const KNEE: V = [-0.115, 0.51, 0.027];
const ANKLE: V = [-0.124, 0.074, 0.015];
/** The trunk sits forward of the joints: centre it on the axis the figure turns about. */
const DEPTH_OFFSET = -0.03;

interface Region {
  muscle: string;
  /** Centre, on the right side (x < 0); mirrored to the left. */
  at: V;
  /** Half sizes: across, along the axis, in depth. */
  size: V;
  /** Direction of the long axis; vertical by default. */
  axis?: V;
}

function along(a: V, b: V, t: number, offset: V = [0, 0, 0]): V {
  return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t + offset[i]) as V;
}

function segment(a: V, b: V): V {
  return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
}

const UPPER_ARM = segment(SHOULDER, ELBOW);
const FOREARM = segment(ELBOW, WRIST);
const THIGH = segment(HIP, KNEE);
const SHIN = segment(KNEE, ANKLE);

/** The muscle regions, fitted by eye on the figure: a map, not an anatomy lesson. */
const REGIONS: Region[] = [
  // Chest
  { muscle: 'chest_clavicular', at: [-0.075, 1.385, 0.105], size: [0.09, 0.04, 0.07] },
  { muscle: 'chest_sternal', at: [-0.08, 1.3, 0.13], size: [0.095, 0.065, 0.07] },
  // Shoulders
  { muscle: 'delt_front', at: [-0.19, 1.37, 0.075], size: [0.06, 0.09, 0.05] },
  { muscle: 'delt_side', at: [-0.24, 1.37, 0.018], size: [0.045, 0.095, 0.065] },
  { muscle: 'delt_rear', at: [-0.19, 1.37, -0.045], size: [0.06, 0.09, 0.05] },
  // Upper arm
  {
    muscle: 'biceps_brachii',
    at: along(SHOULDER, ELBOW, 0.55, [0.006, 0, 0.045]),
    size: [0.042, 0.12, 0.042],
    axis: UPPER_ARM,
  },
  {
    muscle: 'brachialis',
    at: along(SHOULDER, ELBOW, 0.82, [-0.035, 0, 0.02]),
    size: [0.03, 0.065, 0.04],
    axis: UPPER_ARM,
  },
  {
    muscle: 'triceps_long',
    at: along(SHOULDER, ELBOW, 0.45, [0.025, 0, -0.042]),
    size: [0.042, 0.14, 0.045],
    axis: UPPER_ARM,
  },
  {
    muscle: 'triceps_lateral_medial',
    at: along(SHOULDER, ELBOW, 0.58, [-0.035, 0, -0.028]),
    size: [0.04, 0.13, 0.045],
    axis: UPPER_ARM,
  },
  // Forearm
  {
    muscle: 'brachioradialis',
    at: along(ELBOW, WRIST, 0.18, [-0.03, 0.01, 0.015]),
    size: [0.03, 0.075, 0.05],
    axis: FOREARM,
  },
  {
    muscle: 'forearm_flexors',
    at: along(ELBOW, WRIST, 0.45, [0.025, 0, 0]),
    size: [0.04, 0.14, 0.06],
    axis: FOREARM,
  },
  {
    muscle: 'forearm_extensors',
    at: along(ELBOW, WRIST, 0.45, [-0.025, 0, 0]),
    size: [0.04, 0.14, 0.06],
    axis: FOREARM,
  },
  // Back
  { muscle: 'traps_upper', at: [-0.08, 1.46, -0.01], size: [0.1, 0.06, 0.07] },
  { muscle: 'mid_back', at: [-0.055, 1.31, -0.07], size: [0.08, 0.13, 0.06] },
  { muscle: 'lats', at: [-0.135, 1.2, -0.03], size: [0.075, 0.15, 0.08], axis: [-0.3, 1, 0] },
  { muscle: 'lower_back', at: [-0.045, 1.06, -0.04], size: [0.06, 0.12, 0.06] },
  // Core
  { muscle: 'rectus_abdominis', at: [-0.042, 1.14, 0.13], size: [0.05, 0.14, 0.07] },
  { muscle: 'obliques', at: [-0.13, 1.13, 0.07], size: [0.055, 0.12, 0.09], axis: [0.15, 1, 0] },
  {
    muscle: 'hip_flexors',
    at: [-0.08, 0.935, 0.105],
    size: [0.025, 0.06, 0.05],
    axis: [0.6, 1, 0],
  },
  // Hips and thighs
  { muscle: 'glute_max', at: [-0.085, 0.89, -0.075], size: [0.1, 0.1, 0.08] },
  {
    muscle: 'glute_med',
    at: [-0.165, 0.985, -0.02],
    size: [0.045, 0.055, 0.07],
    axis: [-0.3, 1, 0],
  },
  {
    muscle: 'quads_rectus_femoris',
    at: along(HIP, KNEE, 0.45, [0, 0, 0.075]),
    size: [0.055, 0.22, 0.05],
    axis: THIGH,
  },
  {
    muscle: 'quads_vasti',
    at: along(HIP, KNEE, 0.55, [-0.065, 0, 0.025]),
    size: [0.055, 0.23, 0.08],
    axis: THIGH,
  },
  {
    muscle: 'quads_vasti',
    at: along(HIP, KNEE, 0.8, [0.045, 0, 0.045]),
    size: [0.05, 0.1, 0.055],
    axis: THIGH,
  },
  {
    muscle: 'adductors',
    at: along(HIP, KNEE, 0.33, [0.07, 0, 0]),
    size: [0.05, 0.2, 0.08],
    axis: THIGH,
  },
  {
    muscle: 'hamstrings',
    at: along(HIP, KNEE, 0.52, [0, 0, -0.07]),
    size: [0.07, 0.2, 0.06],
    axis: THIGH,
  },
  // Lower legs
  {
    muscle: 'gastrocnemius',
    at: along(KNEE, ANKLE, 0.28, [0, 0, -0.05]),
    size: [0.055, 0.11, 0.05],
    axis: SHIN,
  },
  {
    muscle: 'soleus',
    at: along(KNEE, ANKLE, 0.6, [0, 0, -0.035]),
    size: [0.055, 0.11, 0.06],
    axis: SHIN,
  },
  // Neck
  { muscle: 'neck', at: [-0.03, 1.53, 0.04], size: [0.04, 0.06, 0.05], axis: [-0.3, 1, -0.3] },
];

/** Three unit vectors: local x, the axis as local y, local z (towards +z when possible). */
function basis(axis: V): [V, V, V] {
  const length = Math.hypot(...axis);
  const y: V = [axis[0] / length, axis[1] / length, axis[2] / length];
  const dot = y[2];
  let z: V = [-y[0] * dot, -y[1] * dot, 1 - y[2] * dot];
  const zl = Math.hypot(...z);
  z = [z[0] / zl, z[1] / zl, z[2] / zl];
  const x: V = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  return [x, y, z];
}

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
    return { muscle: region.muscle, centre, toUnit: toWorld.invert() };
  }),
);
const COUNT = INSTANCES.length;
const MUSCLES = [...new Set(INSTANCES.map((i) => i.muscle))];

const VERTEX_HEAD = /* glsl */ `
varying vec3 vFigure;
`;
const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vFigure;
uniform mat4 uToUnit[${COUNT}];
uniform vec3 uFill[${COUNT}];
uniform float uGlow[${COUNT}];
uniform float uGroup[${COUNT}];
uniform vec3 uBody;
`;
/**
 * The deepest region wins; a groove where the two deepest are nearly level, unless they
 * belong to the same group (Hevy's view merges its groups into one patch).
 */
const FRAGMENT_COLOR = /* glsl */ `
float best = 1.0;
float second = 1.0;
float bestGroup = -1.0;
float secondGroup = -2.0;
vec3 fill = uBody;
float regionGlow = 0.0;
for (int i = 0; i < ${COUNT}; i++) {
  vec3 local = (uToUnit[i] * vec4(vFigure, 1.0)).xyz;
  float depth = dot(local, local);
  if (depth < best) {
    second = best;
    secondGroup = bestGroup;
    best = depth;
    bestGroup = uGroup[i];
    fill = uFill[i];
    regionGlow = uGlow[i];
  } else if (depth < second) {
    second = depth;
    secondGroup = uGroup[i];
  }
}
float seam = secondGroup == bestGroup ? 1.0 : second - best;
float edge = min(seam, 1.0 - best);
float groove = best < 1.0 ? 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.06, edge)) : 1.0;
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
  /** Muscle id to fill. */
  muscles: Map<string, string>;
}

/** What stands out: the selected muscle glows, muscles outside `shown` fade. */
export interface Focus {
  selected: string | null;
  hovered: string | null;
  /** Muscles kept in full colour; null for all. */
  shown: ReadonlySet<string> | null;
}

const COLOR_MS = 450;
const CAMERA_MS = 700;
const FAR = { distance: 4.4, height: 0.88 };

/** Owns the WebGL scene: build once, recolour, focus, turn, pick. */
export class BodyScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(26, 1, 0.1, 20);
  private readonly figure = new Group();
  private readonly mesh: Mesh;
  private readonly material = new MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
  private readonly fills = Array.from({ length: COUNT }, () => new Color());
  private readonly glows = new Array<number>(COUNT).fill(0);
  /** Each region's group: its own muscle, or the Hevy group that muscle is counted in. */
  private readonly groupIndex = INSTANCES.map((i) => MUSCLES.indexOf(i.muscle));
  private groupOf = new Map<string, string>();
  private readonly body = new Color();
  private readonly raycaster = new Raycaster();

  private colors: BodyColors = { body: '#f3f3f3', muscles: new Map() };
  private focus: Focus = { selected: null, hovered: null, shown: null };
  /** Colours being blended towards, from where they were. */
  private from = Array.from({ length: COUNT }, () => new Color());
  private to = Array.from({ length: COUNT }, () => new Color());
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

    this.material.onBeforeCompile = (shader) => {
      shader.uniforms['uToUnit'] = { value: INSTANCES.map((i) => i.toUnit) };
      shader.uniforms['uFill'] = { value: this.fills };
      shader.uniforms['uGlow'] = { value: this.glows };
      shader.uniforms['uGroup'] = { value: this.groupIndex };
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
  }

  get rotation(): number {
    return this.figure.rotation.y;
  }

  set rotation(radians: number) {
    this.figure.rotation.y = radians;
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
    const keys = [...new Set(MUSCLES.map((m) => this.groupKey(m)))];
    INSTANCES.forEach((instance, i) => {
      this.groupIndex[i] = keys.indexOf(this.groupKey(instance.muscle));
    });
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
    for (const instance of INSTANCES.filter((i) => i.muscle === muscle)) {
      const facing = -Math.atan2(instance.centre.x, instance.centre.z + DEPTH_OFFSET);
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

  /**
   * Advances colours, glow and camera to `now`. Returns true while something still moves.
   */
  update(now: number): boolean {
    const t = Math.min(1, (now - this.colorStart) / COLOR_MS);
    const eased = ease(t);
    for (let i = 0; i < COUNT; i++) this.fills[i].copy(this.from[i]).lerp(this.to[i], eased);
    const pulse = 0.75 + 0.25 * Math.sin(now / 260);
    INSTANCES.forEach((instance, i) => {
      this.glows[i] = this.together(instance.muscle, this.focus.selected)
        ? 0.6 * pulse
        : this.together(instance.muscle, this.focus.hovered)
          ? 0.3
          : 0;
    });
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
    this.renderer.dispose();
  }

  private groupKey(muscle: string): string {
    return this.groupOf.get(muscle) ?? muscle;
  }

  /** Whether a muscle belongs with another, alone or in its group. */
  private together(muscle: string, other: string | null): boolean {
    return other !== null && this.groupKey(muscle) === this.groupKey(other);
  }

  private centreOf(muscle: string): Vector3 | null {
    const centres = INSTANCES.filter((i) => i.muscle === muscle).map((i) => i.centre);
    if (centres.length === 0) return null;
    return centres.reduce((sum, c) => sum.add(c), new Vector3()).divideScalar(centres.length);
  }

  /** Works out every muscle's colour from the palette and the focus, then blends to it. */
  private retarget(instant: boolean): void {
    const body = new Color(this.colors.body);
    this.body.copy(body);
    const now = performance.now();
    // Start from wherever the blend has got to.
    const t = ease(Math.min(1, (now - this.colorStart) / COLOR_MS));
    INSTANCES.forEach((instance, i) => {
      this.from[i].copy(this.from[i]).lerp(this.to[i], t);
      const fill = new Color(this.colors.muscles.get(instance.muscle) ?? this.colors.body);
      const faded = this.focus.shown !== null && !this.focus.shown.has(instance.muscle);
      const dimmed =
        this.focus.selected !== null && !this.together(instance.muscle, this.focus.selected);
      if (faded) fill.lerp(body, 0.82);
      else if (dimmed) fill.lerp(body, 0.62);
      this.to[i].copy(fill);
      if (instant) this.from[i].copy(fill);
    });
    this.colorStart = instant ? -Infinity : now;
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
