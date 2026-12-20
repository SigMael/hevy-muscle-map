/**
 * Ready-made answers for the customise page, so the common cases take a tap: muscles
 * bodybuilders often want to add, usual ways to split or merge ours, with their place on the
 * figure. Suggested exercises and weights are starting points the user reviews: estimates
 * from the movement, not measurements.
 */
import { Point, Region } from '../../core/models';

export interface AddPreset {
  key: string;
  name: { en: string; fr: string };
  region: Region;
  hevyGroup: string;
  at: Point;
  radius: number;
  /** Built-in exercise titles and the muscle's weight in one set. */
  exercises: [string, number][];
}

export const ADD_PRESETS: AddPreset[] = [
  {
    key: 'serratus',
    name: { en: 'Serratus anterior', fr: 'Dentelé antérieur' },
    region: 'chest',
    hevyGroup: 'chest',
    at: [-0.125, 1.207, 0.065],
    radius: 0.045,
    exercises: [
      ['Push Up', 0.5],
      ['Overhead Press (Barbell)', 0.5],
      ['Overhead Press (Dumbbell)', 0.5],
    ],
  },
  {
    key: 'teres-major',
    name: { en: 'Teres major', fr: 'Grand rond' },
    region: 'back',
    hevyGroup: 'lats',
    at: [-0.123, 1.262, -0.057],
    radius: 0.035,
    exercises: [
      ['Lat Pulldown (Cable)', 0.5],
      ['Pull Up', 0.5],
      ['Seated Cable Row - V Grip (Cable)', 0.5],
    ],
  },
  {
    key: 'infraspinatus',
    name: { en: 'Infraspinatus (rotator cuff)', fr: 'Infra-épineux (coiffe)' },
    region: 'back',
    hevyGroup: 'shoulders',
    at: [-0.089, 1.331, -0.085],
    radius: 0.04,
    exercises: [
      ['Face Pull', 0.5],
      ['Rear Delt Reverse Fly (Dumbbell)', 0.5],
    ],
  },
  {
    key: 'tibialis',
    name: { en: 'Tibialis anterior', fr: 'Tibial antérieur' },
    region: 'legs',
    hevyGroup: 'calves',
    at: [-0.13, 0.375, 0.052],
    radius: 0.04,
    exercises: [],
  },
];

export interface SplitPreset {
  parts: { name: { en: string; fr: string }; seed: Point }[];
}

/** The usual ways to split one of our muscles, by its id. */
export const SPLIT_PRESETS: Record<string, SplitPreset> = {
  quads_vasti: {
    parts: [
      { name: { en: 'Vastus lateralis', fr: 'Vaste latéral' }, seed: [-0.17, 0.708, 0.042] },
      { name: { en: 'Vastus medialis', fr: 'Vaste médial' }, seed: [-0.07, 0.582, 0.083] },
    ],
  },
  lats: {
    parts: [
      { name: { en: 'Upper lats', fr: 'Haut du grand dorsal' }, seed: [-0.127, 1.281, -0.056] },
      { name: { en: 'Lower lats', fr: 'Bas du grand dorsal' }, seed: [-0.107, 1.115, -0.029] },
    ],
  },
  rectus_abdominis: {
    parts: [
      { name: { en: 'Upper abs', fr: 'Abdos hauts' }, seed: [-0.033, 1.206, 0.131] },
      { name: { en: 'Lower abs', fr: 'Abdos bas' }, seed: [-0.036, 1.036, 0.132] },
    ],
  },
  mid_back: {
    parts: [
      { name: { en: 'Rhomboids', fr: 'Rhomboïdes' }, seed: [-0.028, 1.322, -0.08] },
      { name: { en: 'Mid traps', fr: 'Trapèze moyen' }, seed: [-0.096, 1.391, -0.074] },
      { name: { en: 'Lower traps', fr: 'Trapèze inférieur' }, seed: [-0.057, 1.194, -0.079] },
    ],
  },
  chest_sternal: {
    parts: [
      { name: { en: 'Mid chest', fr: 'Milieu des pectoraux' }, seed: [-0.077, 1.31, 0.137] },
      { name: { en: 'Lower chest', fr: 'Bas des pectoraux' }, seed: [-0.087, 1.251, 0.128] },
    ],
  },
  gastrocnemius: {
    parts: [
      { name: { en: 'Inner calf', fr: 'Jumeau interne' }, seed: [-0.078, 0.406, -0.015] },
      { name: { en: 'Outer calf', fr: 'Jumeau externe' }, seed: [-0.169, 0.402, -0.036] },
    ],
  },
  glute_max: {
    parts: [
      { name: { en: 'Upper glutes', fr: 'Haut du grand fessier' }, seed: [-0.1, 0.942, -0.077] },
      { name: { en: 'Lower glutes', fr: 'Bas du grand fessier' }, seed: [-0.088, 0.854, -0.068] },
    ],
  },
  adductors: {
    parts: [
      { name: { en: 'Adductor magnus', fr: 'Grand adducteur' }, seed: [-0.03, 0.746, -0.023] },
      { name: { en: 'Short adductors', fr: 'Adducteurs courts' }, seed: [-0.009, 0.843, 0.015] },
    ],
  },
};

/** Muscles often merged together, with the merged muscle's name. */
export const MERGE_PRESETS: { muscles: string[]; name: { en: string; fr: string } }[] = [
  { muscles: ['triceps_long', 'triceps_lateral_medial'], name: { en: 'Triceps', fr: 'Triceps' } },
  { muscles: ['chest_clavicular', 'chest_sternal'], name: { en: 'Chest', fr: 'Pectoraux' } },
  { muscles: ['quads_rectus_femoris', 'quads_vasti'], name: { en: 'Quads', fr: 'Quadriceps' } },
  { muscles: ['gastrocnemius', 'soleus'], name: { en: 'Calves', fr: 'Mollets' } },
  { muscles: ['delt_front', 'delt_side', 'delt_rear'], name: { en: 'Delts', fr: 'Deltoïdes' } },
  {
    muscles: ['biceps_brachii', 'brachialis'],
    name: { en: 'Elbow flexors', fr: 'Fléchisseurs du coude' },
  },
  { muscles: ['forearm_flexors', 'forearm_extensors'], name: { en: 'Forearms', fr: 'Avant-bras' } },
  { muscles: ['glute_max', 'glute_med'], name: { en: 'Glutes', fr: 'Fessiers' } },
];
