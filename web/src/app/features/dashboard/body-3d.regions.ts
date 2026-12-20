/**
 * Where each muscle of the referential lies on the 3D figure: an ellipsoid region per muscle
 * and side, fitted by eye on MakeHuman's body. Plain numbers, no three.js, so pages can place
 * things on the figure without loading it.
 */

export type V = [number, number, number];

/** Joints of the figure's right side (x < 0), from MakeHuman's helpers once posed. */
const SHOULDER: V = [-0.186, 1.386, 0.018];
const ELBOW: V = [-0.235, 1.139, 0.016];
const WRIST: V = [-0.287, 0.96, 0.208];
const HIP: V = [-0.108, 0.926, -0.008];
const KNEE: V = [-0.115, 0.51, 0.027];
const ANKLE: V = [-0.124, 0.074, 0.015];
/** The trunk sits forward of the joints: centre it on the axis the figure turns about. */
export const DEPTH_OFFSET = -0.03;

export interface Region {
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
export const REGIONS: Region[] = [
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
export function basis(axis: V): [V, V, V] {
  const length = Math.hypot(...axis);
  const y: V = [axis[0] / length, axis[1] / length, axis[2] / length];
  const dot = y[2];
  let z: V = [-y[0] * dot, -y[1] * dot, 1 - y[2] * dot];
  const zl = Math.hypot(...z);
  z = [z[0] / zl, z[1] / zl, z[2] / zl];
  const x: V = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  return [x, y, z];
}

/** A region's centre on the right side (x < 0) and its long axis, scaled to its length. */
export function regionFrame(muscle: string): { centre: V; axis: V; across: V } | undefined {
  const region = REGIONS.find((r) => r.muscle === muscle);
  if (!region) return undefined;
  const [x, y] = basis(region.axis ?? [0, 1, 0]);
  return {
    centre: region.at,
    axis: y.map((c) => c * region.size[1]) as V,
    across: x.map((c) => c * region.size[0]) as V,
  };
}

/**
 * Where the parts of a split muscle grow from when the user has not placed them: spread
 * along the muscle, from its top end to its bottom end.
 */
export function defaultSeeds(muscle: string, count: number): V[] {
  const frame = regionFrame(muscle);
  if (!frame) return [];
  return Array.from({ length: count }, (_, i) => {
    const t = count === 1 ? 0 : 0.6 - (1.2 * i) / (count - 1);
    return frame.centre.map((c, k) => c + frame.axis[k] * t) as V;
  });
}
