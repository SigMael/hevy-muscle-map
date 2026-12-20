/**
 * Ready-made merges for the customise page: muscles of the standard list often counted as
 * one. What can be added or detailed comes from the referential's anatomy, not from here.
 */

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
