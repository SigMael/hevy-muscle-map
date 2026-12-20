/**
 * The figure's surface, modelled like clay: rounded shapes blended into each other with
 * a smooth minimum (a signed distance field), then turned into a mesh by marching cubes.
 * A skeleton of limbs and trunk, then muscle volumes blended on top give an athletic,
 * seamless silhouette. Units are metres, y up, the figure faces +z, its right side x < 0.
 */
import { BufferAttribute, BufferGeometry, MeshBasicMaterial } from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';

export type V = [number, number, number];

/** Joints of the right side; the left side mirrors them. */
export const JOINTS = {
  shoulder: [-0.208, 1.415, -0.005] as V,
  elbow: [-0.255, 1.13, -0.025] as V,
  wrist: [-0.285, 0.885, 0.015] as V,
  hip: [-0.092, 0.9, 0] as V,
  knee: [-0.1, 0.5, 0.012] as V,
  ankle: [-0.098, 0.095, -0.012] as V,
};

interface Ellipsoid {
  kind: 'ellipsoid';
  at: V;
  radii: V;
  /** Long axis direction (local y); vertical by default. */
  axis?: V;
}

interface Cone {
  kind: 'cone';
  from: V;
  to: V;
  r1: number;
  r2: number;
}

type Primitive = (Ellipsoid | Cone) & { blend: number; mirror?: boolean };

const SKELETON = 0.055;
const MUSCLE = 0.028;

/** A point `t` along a segment, moved by `offset`. */
export function along(a: V, b: V, t: number, offset: V = [0, 0, 0]): V {
  return [
    a[0] + (b[0] - a[0]) * t + offset[0],
    a[1] + (b[1] - a[1]) * t + offset[1],
    a[2] + (b[2] - a[2]) * t + offset[2],
  ];
}

export function segment(a: V, b: V): V {
  return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
}

const { shoulder, elbow, wrist, hip, knee, ankle } = JOINTS;

const SHAPE: Primitive[] = [
  // Trunk, neck and head.
  { kind: 'ellipsoid', at: [0, 1.31, -0.005], radii: [0.165, 0.155, 0.1], blend: SKELETON },
  { kind: 'ellipsoid', at: [0, 1.1, 0], radii: [0.138, 0.165, 0.088], blend: SKELETON },
  { kind: 'ellipsoid', at: [0, 0.93, -0.008], radii: [0.14, 0.105, 0.095], blend: SKELETON },
  { kind: 'cone', from: [0, 1.42, -0.012], to: [0, 1.6, 0.002], r1: 0.056, r2: 0.047, blend: 0.03 },
  { kind: 'ellipsoid', at: [0, 1.69, 0.012], radii: [0.076, 0.098, 0.09], blend: 0.035 },
  // Arms and legs.
  { kind: 'cone', from: shoulder, to: elbow, r1: 0.05, r2: 0.037, blend: 0.03, mirror: true },
  { kind: 'cone', from: elbow, to: wrist, r1: 0.038, r2: 0.026, blend: 0.02, mirror: true },
  {
    kind: 'ellipsoid',
    at: [-0.293, 0.815, 0.02],
    radii: [0.022, 0.058, 0.04],
    axis: segment(elbow, wrist),
    blend: 0.02,
    mirror: true,
  },
  { kind: 'cone', from: hip, to: knee, r1: 0.082, r2: 0.05, blend: SKELETON, mirror: true },
  { kind: 'cone', from: knee, to: ankle, r1: 0.05, r2: 0.03, blend: 0.025, mirror: true },
  {
    kind: 'ellipsoid',
    at: [-0.1, 0.04, 0.04],
    radii: [0.042, 0.04, 0.1],
    blend: 0.035,
    mirror: true,
  },
  // Muscle volumes: what makes it look trained.
  { kind: 'ellipsoid', at: [0, 1.445, -0.035], radii: [0.15, 0.045, 0.06], blend: 0.05 },
  {
    kind: 'ellipsoid',
    at: [-0.08, 1.35, 0.062],
    radii: [0.088, 0.058, 0.032],
    axis: [0.15, 1, 0],
    blend: 0.035,
    mirror: true,
  },
  {
    kind: 'ellipsoid',
    at: [-0.212, 1.4, 0],
    radii: [0.054, 0.078, 0.056],
    blend: 0.035,
    mirror: true,
  },
  {
    kind: 'ellipsoid',
    at: along(shoulder, elbow, 0.55, [0.004, 0, 0.022]),
    radii: [0.036, 0.09, 0.034],
    axis: segment(shoulder, elbow),
    blend: MUSCLE,
    mirror: true,
  },
  {
    kind: 'ellipsoid',
    at: along(shoulder, elbow, 0.45, [0, 0, -0.022]),
    radii: [0.04, 0.1, 0.036],
    axis: segment(shoulder, elbow),
    blend: MUSCLE,
    mirror: true,
  },
  {
    kind: 'ellipsoid',
    at: along(elbow, wrist, 0.25, [-0.008, 0, 0]),
    radii: [0.04, 0.08, 0.034],
    axis: segment(elbow, wrist),
    blend: MUSCLE,
    mirror: true,
  },
  {
    kind: 'ellipsoid',
    at: [-0.115, 1.24, -0.05],
    radii: [0.07, 0.13, 0.05],
    axis: [-0.3, 1, 0],
    blend: 0.04,
    mirror: true,
  },
  {
    kind: 'ellipsoid',
    at: [-0.04, 1.12, 0.05],
    radii: [0.045, 0.13, 0.035],
    blend: 0.03,
    mirror: true,
  },
  {
    kind: 'ellipsoid',
    at: [-0.08, 0.9, -0.06],
    radii: [0.085, 0.09, 0.06],
    blend: 0.04,
    mirror: true,
  },
  {
    kind: 'ellipsoid',
    at: along(hip, knee, 0.5, [-0.012, 0, 0.03]),
    radii: [0.07, 0.18, 0.055],
    axis: segment(hip, knee),
    blend: MUSCLE,
    mirror: true,
  },
  {
    kind: 'ellipsoid',
    at: along(hip, knee, 0.82, [0.03, 0, 0.03]),
    radii: [0.04, 0.07, 0.035],
    axis: segment(hip, knee),
    blend: MUSCLE,
    mirror: true,
  },
  {
    kind: 'ellipsoid',
    at: along(hip, knee, 0.5, [0.005, 0, -0.03]),
    radii: [0.065, 0.18, 0.05],
    axis: segment(hip, knee),
    blend: MUSCLE,
    mirror: true,
  },
  {
    kind: 'ellipsoid',
    at: along(knee, ankle, 0.28, [0, 0, -0.022]),
    radii: [0.045, 0.11, 0.04],
    axis: segment(knee, ankle),
    blend: MUSCLE,
    mirror: true,
  },
];

/** A primitive ready to evaluate: precomputed rotation and bounds. */
interface Compiled {
  distance: (x: number, y: number, z: number) => number;
  min: V;
  max: V;
  blend: number;
}

/** The grid the field is sampled on, in figure space. */
const BOUNDS = { min: [-0.44, -0.01, -0.2] as V, max: [0.44, 1.83, 0.2] as V };

/**
 * Builds the figure's surface: samples the distance field on a `resolution`³ grid and
 * polygonises it. Takes a few hundred milliseconds; run it once.
 */
export function buildBodyGeometry(resolution = 120): BufferGeometry {
  const primitives = SHAPE.flatMap((p) => (p.mirror ? [p, mirrored(p)] : [p])).map(compile);
  const cubes = new MarchingCubes(resolution, new MeshBasicMaterial(), false, false, 400_000);
  cubes.isolation = 0;
  const field = cubes.field;
  const size = resolution;
  const span = BOUNDS.max.map((max, i) => max - BOUNDS.min[i]);
  // Grid index i maps to (i - size/2) / (size/2) in [-1, 1], then onto the bounds.
  const coordinate = (i: number, axis: number) =>
    BOUNDS.min[axis] + ((i / size) * 2 * span[axis]) / 2;
  const far = 0.05;
  for (let k = 0; k < size; k++) {
    const z = coordinate(k, 2);
    for (let j = 0; j < size; j++) {
      const y = coordinate(j, 1);
      const near = primitives.filter(
        (p) => y >= p.min[1] && y <= p.max[1] && z >= p.min[2] && z <= p.max[2],
      );
      const row = k * size * size + j * size;
      for (let i = 0; i < size; i++) {
        const x = coordinate(i, 0);
        let d = far;
        for (const p of near) {
          if (x < p.min[0] || x > p.max[0]) continue;
          d = smoothMin(d, p.distance(x, y, z), p.blend);
        }
        // Positive inside, as the polygoniser expects.
        field[row + i] = -d;
      }
    }
  }
  cubes.update();

  // Copy the triangles out, from the grid's [-1, 1] cube to figure space.
  const source = cubes.geometry;
  const count = cubes.count;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const from = source.getAttribute('position').array as Float32Array;
  const fromNormals = source.getAttribute('normal').array as Float32Array;
  for (let v = 0; v < count; v++) {
    for (let axis = 0; axis < 3; axis++) {
      const unit = from[v * 3 + axis];
      positions[v * 3 + axis] = BOUNDS.min[axis] + ((unit + 1) / 2) * span[axis];
      // Field gradients scale with the grid: undo it so normals stay true.
      normals[v * 3 + axis] = fromNormals[v * 3 + axis] / span[axis];
    }
    const n = Math.hypot(normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]) || 1;
    for (let axis = 0; axis < 3; axis++) normals[v * 3 + axis] /= n;
  }
  source.dispose();
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  return geometry;
}

function mirrored(p: Primitive): Primitive {
  const m = (v: V): V => [-v[0], v[1], v[2]];
  return p.kind === 'cone'
    ? { ...p, from: m(p.from), to: m(p.to), mirror: false }
    : { ...p, at: m(p.at), axis: p.axis ? m(p.axis) : undefined, mirror: false };
}

function compile(p: Primitive): Compiled {
  const margin = p.blend + 0.06;
  if (p.kind === 'cone') {
    const r = Math.max(p.r1, p.r2) + margin;
    return {
      distance: roundCone(p.from, p.to, p.r1, p.r2),
      min: [0, 1, 2].map((i) => Math.min(p.from[i], p.to[i]) - r) as V,
      max: [0, 1, 2].map((i) => Math.max(p.from[i], p.to[i]) + r) as V,
      blend: p.blend,
    };
  }
  const r = Math.max(...p.radii) + margin;
  return {
    distance: ellipsoid(p.at, p.radii, p.axis),
    min: p.at.map((c) => c - r) as V,
    max: p.at.map((c) => c + r) as V,
    blend: p.blend,
  };
}

/** Polynomial smooth minimum: blends two distances over `k`. */
function smoothMin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Inigo Quilez's round cone: a capsule whose radius goes from r1 at a to r2 at b. */
function roundCone(a: V, b: V, r1: number, r2: number) {
  const [bx, by, bz] = segment(a, b);
  const l2 = bx * bx + by * by + bz * bz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  return (x: number, y: number, z: number): number => {
    const px = x - a[0];
    const py = y - a[1];
    const pz = z - a[2];
    const t = px * bx + py * by + pz * bz;
    const u = t - l2;
    const qx = px * l2 - bx * t;
    const qy = py * l2 - by * t;
    const qz = pz * l2 - bz * t;
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = t * t * l2;
    const z2 = u * u * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(u) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(t) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + t * rr) * il2 - r1;
  };
}

/** Approximate distance to an ellipsoid whose local y follows `axis`. */
function ellipsoid(at: V, radii: V, axis: V = [0, 1, 0]) {
  const basis = orthonormalBasis(axis);
  const [rx, ry, rz] = radii;
  return (x: number, y: number, z: number): number => {
    const px = x - at[0];
    const py = y - at[1];
    const pz = z - at[2];
    // Into the ellipsoid's frame: local x, y (the axis), z.
    const lx = px * basis[0][0] + py * basis[0][1] + pz * basis[0][2];
    const ly = px * basis[1][0] + py * basis[1][1] + pz * basis[1][2];
    const lz = px * basis[2][0] + py * basis[2][1] + pz * basis[2][2];
    const k0 = Math.hypot(lx / rx, ly / ry, lz / rz);
    const k1 = Math.hypot(lx / (rx * rx), ly / (ry * ry), lz / (rz * rz));
    return k1 === 0 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };
}

/** Three unit vectors: local x, the axis as local y, local z (towards +z when possible). */
export function orthonormalBasis(axis: V): [V, V, V] {
  const length = Math.hypot(...axis);
  const y: V = [axis[0] / length, axis[1] / length, axis[2] / length];
  // Local z: the world's forward, made perpendicular to the axis.
  const dot = y[2];
  let z: V = [-y[0] * dot, -y[1] * dot, 1 - y[2] * dot];
  const zl = Math.hypot(...z);
  z = [z[0] / zl, z[1] / zl, z[2] / zl];
  const x: V = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  return [x, y, z];
}
