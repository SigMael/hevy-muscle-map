/**
 * The 3D muscle map: a clay-like figure (see body-3d.shape.ts) with each muscle painted
 * on its surface. A muscle is a region, an ellipsoid; the fragment shader colours each
 * point with the region it lies deepest in and draws a thin groove where two meet, so
 * edges stay crisp at any zoom. Picking runs the same test on the CPU.
 * No model file: everything is generated here, nothing to license or download.
 */
import {
  AmbientLight,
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

import { BufferAttribute, BufferGeometry } from 'three';

import { JOINTS, V, along, orthonormalBasis, segment } from './body-3d.shape';

interface Region {
  muscle: string;
  /** Centre, on the right side (x < 0); mirrored to the left unless `center`. */
  at: V;
  /** Half sizes: across, along the axis, in depth. */
  size: V;
  /** Direction of the long axis; vertical by default. */
  axis?: V;
  center?: boolean;
}

const { shoulder, elbow, wrist, hip, knee, ankle } = JOINTS;
const UPPER_ARM = segment(shoulder, elbow);
const FOREARM = segment(elbow, wrist);
const THIGH = segment(hip, knee);
const SHIN = segment(knee, ankle);

/** The muscle regions, placed by eye on the figure: a map, not an anatomy lesson. */
const REGIONS: Region[] = [
  // Chest
  { muscle: 'chest_clavicular', at: [-0.09, 1.405, 0.09], size: [0.1, 0.045, 0.09] },
  { muscle: 'chest_sternal', at: [-0.09, 1.315, 0.1], size: [0.105, 0.075, 0.09] },
  // Shoulders
  { muscle: 'delt_front', at: [-0.215, 1.405, 0.06], size: [0.065, 0.1, 0.055] },
  { muscle: 'delt_side', at: [-0.275, 1.41, 0], size: [0.05, 0.1, 0.07] },
  { muscle: 'delt_rear', at: [-0.215, 1.405, -0.062], size: [0.065, 0.1, 0.055] },
  // Upper arm
  {
    muscle: 'biceps_brachii',
    at: along(shoulder, elbow, 0.55, [0.01, 0, 0.055]),
    size: [0.048, 0.15, 0.05],
    axis: UPPER_ARM,
  },
  {
    muscle: 'brachialis',
    at: along(shoulder, elbow, 0.8, [-0.045, 0, 0.022]),
    size: [0.035, 0.09, 0.05],
    axis: UPPER_ARM,
  },
  {
    muscle: 'triceps_long',
    at: along(shoulder, elbow, 0.45, [0.03, 0, -0.05]),
    size: [0.048, 0.17, 0.055],
    axis: UPPER_ARM,
  },
  {
    muscle: 'triceps_lateral_medial',
    at: along(shoulder, elbow, 0.55, [-0.045, 0, -0.028]),
    size: [0.045, 0.16, 0.055],
    axis: UPPER_ARM,
  },
  // Forearm
  {
    muscle: 'brachioradialis',
    at: along(elbow, wrist, 0.22, [-0.04, 0, 0.022]),
    size: [0.04, 0.1, 0.045],
    axis: FOREARM,
  },
  {
    muscle: 'forearm_flexors',
    at: along(elbow, wrist, 0.45, [0.028, 0, 0.032]),
    size: [0.05, 0.17, 0.05],
    axis: FOREARM,
  },
  {
    muscle: 'forearm_extensors',
    at: along(elbow, wrist, 0.45, [-0.028, 0, -0.032]),
    size: [0.05, 0.17, 0.05],
    axis: FOREARM,
  },
  // Back
  { muscle: 'traps_upper', at: [-0.08, 1.48, -0.04], size: [0.11, 0.065, 0.09] },
  { muscle: 'mid_back', at: [-0.06, 1.3, -0.11], size: [0.085, 0.15, 0.07] },
  { muscle: 'lats', at: [-0.13, 1.2, -0.065], size: [0.08, 0.17, 0.09], axis: [-0.3, 1, 0] },
  { muscle: 'lower_back', at: [-0.045, 1.04, -0.09], size: [0.062, 0.15, 0.07] },
  // Core
  { muscle: 'rectus_abdominis', at: [-0.045, 1.115, 0.09], size: [0.052, 0.175, 0.07] },
  { muscle: 'obliques', at: [-0.135, 1.11, 0.045], size: [0.06, 0.14, 0.09], axis: [0.15, 1, 0] },
  {
    muscle: 'hip_flexors',
    at: [-0.075, 0.915, 0.095],
    size: [0.035, 0.04, 0.05],
    axis: [0.7, 1, 0],
  },
  // Hips and thighs
  { muscle: 'glute_max', at: [-0.085, 0.885, -0.095], size: [0.105, 0.115, 0.09] },
  { muscle: 'glute_med', at: [-0.155, 0.985, -0.035], size: [0.06, 0.07, 0.09] },
  {
    muscle: 'quads_rectus_femoris',
    at: along(hip, knee, 0.45, [0, 0, 0.085]),
    size: [0.05, 0.24, 0.06],
    axis: THIGH,
  },
  {
    muscle: 'quads_vasti',
    at: along(hip, knee, 0.55, [-0.07, 0, 0.03]),
    size: [0.06, 0.25, 0.08],
    axis: THIGH,
  },
  {
    muscle: 'quads_vasti',
    at: along(hip, knee, 0.8, [0.05, 0, 0.05]),
    size: [0.05, 0.11, 0.06],
    axis: THIGH,
  },
  {
    muscle: 'adductors',
    at: along(hip, knee, 0.35, [0.08, 0, 0]),
    size: [0.05, 0.2, 0.09],
    axis: THIGH,
  },
  {
    muscle: 'hamstrings',
    at: along(hip, knee, 0.52, [0, 0, -0.085]),
    size: [0.08, 0.24, 0.07],
    axis: THIGH,
  },
  // Lower legs
  {
    muscle: 'gastrocnemius',
    at: along(knee, ankle, 0.28, [0, 0, -0.055]),
    size: [0.065, 0.13, 0.06],
    axis: SHIN,
  },
  {
    muscle: 'soleus',
    at: along(knee, ankle, 0.62, [0, 0, -0.035]),
    size: [0.065, 0.13, 0.07],
    axis: SHIN,
  },
  // Neck
  { muscle: 'neck', at: [-0.032, 1.53, 0.03], size: [0.045, 0.07, 0.05], axis: [-0.3, 1, -0.3] },
];

export interface BodyColors {
  /** The figure where no muscle is painted. */
  body: string;
  /** Muscle id to fill. */
  muscles: Map<string, string>;
}

/** Both sides of every region, as matrices taking figure space into the unit sphere. */
const INSTANCES = REGIONS.flatMap((region) =>
  (region.center ? [1] : [1, -1]).map((side) => {
    const axis = region.axis ?? [0, 1, 0];
    const [x, y, z] = orthonormalBasis([axis[0] * side, axis[1], axis[2]]);
    const toWorld = new Matrix4().makeBasis(
      new Vector3(...x).multiplyScalar(region.size[0]),
      new Vector3(...y).multiplyScalar(region.size[1]),
      new Vector3(...z).multiplyScalar(region.size[2]),
    );
    toWorld.setPosition(region.at[0] * side, region.at[1], region.at[2]);
    return { muscle: region.muscle, toUnit: toWorld.invert() };
  }),
);
const COUNT = INSTANCES.length;

const VERTEX_HEAD = /* glsl */ `
varying vec3 vFigure;
`;
const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vFigure;
uniform mat4 uToUnit[${COUNT}];
uniform vec3 uFill[${COUNT}];
uniform vec3 uBody;
`;
/** The deepest region wins; a groove where the two deepest are nearly level. */
const FRAGMENT_COLOR = /* glsl */ `
float best = 1.0;
float second = 1.0;
vec3 fill = uBody;
for (int i = 0; i < ${COUNT}; i++) {
  vec3 local = (uToUnit[i] * vec4(vFigure, 1.0)).xyz;
  float depth = dot(local, local);
  if (depth < best) {
    second = best;
    best = depth;
    fill = uFill[i];
  } else if (depth < second) {
    second = depth;
  }
}
float edge = min(second - best, 1.0 - best);
float groove = best < 1.0 ? 1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.07, edge)) : 1.0;
diffuseColor.rgb = fill * groove;
`;

/** Owns the WebGL scene: build once, recolour, rotate, pick. */
export class BodyScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(26, 1, 0.1, 20);
  private readonly figure = new Group();
  private readonly mesh: Mesh;
  private readonly material = new MeshStandardMaterial({ roughness: 0.58, metalness: 0 });
  private readonly fills = Array.from({ length: COUNT }, () => new Color());
  private readonly body = new Color();
  private colors: BodyColors = { body: '#f3f3f3', muscles: new Map() };
  private highlighted: string | null = null;
  private readonly raycaster = new Raycaster();

  /** `surface`: the figure's triangles, from `buildBodyGeometry` (run it in a worker). */
  constructor(
    canvas: HTMLCanvasElement,
    surface: { positions: Float32Array; normals: Float32Array },
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.camera.position.set(0, 0.98, 4.3);
    this.camera.lookAt(0, 0.9, 0);

    this.scene.add(new HemisphereLight(0xffffff, 0x9a9a9a, 1.45));
    this.scene.add(new AmbientLight(0xffffff, 0.2));
    const key = new DirectionalLight(0xffffff, 1.7);
    key.position.set(1.4, 2.6, 3);
    this.scene.add(key);
    const rim = new DirectionalLight(0xffffff, 1.0);
    rim.position.set(-2, 1.6, -2.6);
    this.scene.add(rim);

    this.material.onBeforeCompile = (shader) => {
      shader.uniforms['uToUnit'] = { value: INSTANCES.map((i) => i.toUnit) };
      shader.uniforms['uFill'] = { value: this.fills };
      shader.uniforms['uBody'] = { value: this.body };
      shader.vertexShader =
        VERTEX_HEAD +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvFigure = position;',
        );
      shader.fragmentShader =
        FRAGMENT_HEAD +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' + FRAGMENT_COLOR,
        );
    };

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(surface.positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(surface.normals, 3));
    this.mesh = new Mesh(geometry, this.material);
    this.figure.add(this.mesh);
    this.scene.add(this.figure);
    this.scene.add(groundShadow());
  }

  get rotation(): number {
    return this.figure.rotation.y;
  }

  set rotation(radians: number) {
    this.figure.rotation.y = radians;
  }

  setColors(colors: BodyColors): void {
    this.colors = colors;
    this.paint();
  }

  /** Lights up one muscle (both sides), or none. */
  highlight(muscle: string | null): void {
    if (muscle === this.highlighted) return;
    this.highlighted = muscle;
    this.paint();
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // Keep the whole figure in view whatever the shape of the canvas.
    const half = Math.max(1.9, 0.8 / this.camera.aspect) / 2;
    this.camera.fov = (2 * Math.atan(half / 4.3) * 180) / Math.PI;
    this.camera.updateProjectionMatrix();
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

  private paint(): void {
    // Shader colours are linear; the page's are sRGB.
    this.body.set(this.colors.body);
    const white = new Color(0xffffff);
    INSTANCES.forEach((instance, i) => {
      this.fills[i].set(this.colors.muscles.get(instance.muscle) ?? this.colors.body);
      if (instance.muscle === this.highlighted) this.fills[i].lerp(white, 0.35);
    });
  }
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
    new PlaneGeometry(0.75, 0.42),
    new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  return shadow;
}
