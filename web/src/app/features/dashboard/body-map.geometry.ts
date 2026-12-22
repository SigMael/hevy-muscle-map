/**
 * Stylised front and back figures, drawn for this app (viewBox 0 0 200 410).
 *
 * Shapes are given for the half of the figure on the viewer's left and mirrored around
 * x = 100 for the other half. Each shape is a polygon `points` string.
 */

export interface MuscleShape {
  muscle: string;
  points: string;
}

export interface FigureGeometry {
  silhouette: string;
  head: { cx: number; cy: number; r: number };
  shapes: MuscleShape[];
}

/** Body outline, viewer's-left half, from the neck clockwise to the foot and back up the inner leg. */
const SILHOUETTE =
  '100,50 92,52 91,64 72,70 58,74 50,80 46,92 45,120 44,150 40,175 39,205 37,222 40,236 48,238 54,226 ' +
  '56,206 60,178 64,152 66,118 70,110 72,110 74,140 76,162 72,182 70,200 70,240 74,272 76,288 73,310 ' +
  '75,345 80,372 78,388 90,394 94,382 93,350 96,310 96,290 98,260 99,215 100,205';

export const FRONT: FigureGeometry = {
  silhouette: SILHOUETTE,
  head: { cx: 100, cy: 32, r: 19 },
  shapes: [
    { muscle: 'neck', points: '92,52 100,52 100,66 91,64' },
    { muscle: 'traps_upper', points: '91,62 72,70 84,70' },
    { muscle: 'delt_side', points: '58,74 50,80 46,92 47,104 54,100 58,86' },
    { muscle: 'delt_front', points: '58,74 72,70 78,76 74,92 64,104 54,100 58,86' },
    { muscle: 'chest_clavicular', points: '78,76 100,76 100,86 84,90 74,92' },
    { muscle: 'chest_sternal', points: '74,92 84,90 100,86 100,108 90,114 80,112 72,106 72,100' },
    { muscle: 'biceps_brachii', points: '54,102 64,104 65,126 62,146 56,146 53,124' },
    { muscle: 'brachialis', points: '47,104 54,102 53,124 56,146 50,148 46,128' },
    { muscle: 'brachioradialis', points: '46,150 56,148 54,166 44,176 43,162' },
    { muscle: 'forearm_flexors', points: '56,148 63,152 60,176 56,204 46,204 44,176 54,166' },
    { muscle: 'obliques', points: '72,110 80,112 86,120 86,160 82,172 76,166 74,140' },
    { muscle: 'rectus_abdominis', points: '86,116 90,114 100,112 100,172 90,170 86,160' },
    { muscle: 'hip_flexors', points: '80,174 90,176 88,190 78,186' },
    {
      muscle: 'quadriceps',
      points: '72,182 78,186 82,196 80,236 82,262 76,276 72,256 70,220 71,196',
    },
    { muscle: 'quadriceps', points: '91,240 96,238 97,262 92,276 86,272 86,266' },
    { muscle: 'quadriceps', points: '82,196 88,192 93,198 91,240 86,266 82,262 80,236' },
    { muscle: 'adductors', points: '88,190 98,198 99,215 96,238 91,240 93,198' },
    { muscle: 'gastrocnemius', points: '92,292 96,296 95,330 90,322' },
    { muscle: 'soleus', points: '74,300 79,296 80,340 77,356 73,336' },
  ],
};

export const BACK: FigureGeometry = {
  silhouette: SILHOUETTE,
  head: { cx: 100, cy: 32, r: 19 },
  shapes: [
    { muscle: 'traps_upper', points: '92,52 100,52 100,80 80,74 62,72 88,62' },
    { muscle: 'mid_traps', points: '80,76 100,82 100,95 82,87' },
    { muscle: 'rhomboids', points: '89,91 100,96 100,115 91,109' },
    { muscle: 'lower_traps', points: '91,110 100,116 100,140 93,124' },
    { muscle: 'infraspinatus', points: '80,87 88,91 90,107 78,99' },
    { muscle: 'teres_major', points: '77,100 90,108 91,113 75,109' },
    { muscle: 'delt_rear', points: '62,72 80,76 78,88 70,100 58,96 56,82' },
    { muscle: 'delt_side', points: '56,76 50,80 46,92 47,104 58,96 56,82' },
    {
      muscle: 'lats',
      points: '74,110 91,114 93,125 100,141 96,150 84,164 76,160 74,134 72,110',
    },
    { muscle: 'lower_back', points: '90,152 100,146 100,178 90,176 86,164' },
    { muscle: 'triceps_long', points: '58,100 66,104 64,138 60,148 56,128' },
    { muscle: 'triceps_lateral_medial', points: '47,104 58,100 56,128 60,148 50,150 46,128' },
    { muscle: 'forearm_extensors', points: '46,150 60,150 62,160 58,204 46,204 43,176' },
    { muscle: 'glute_med', points: '74,170 86,166 88,176 80,186 72,184' },
    { muscle: 'glute_max', points: '80,186 88,176 100,182 100,214 90,220 78,214 72,198' },
    {
      muscle: 'hamstrings',
      points: '72,200 78,214 90,220 99,216 96,262 90,278 80,276 74,256 70,226',
    },
    { muscle: 'gastrocnemius', points: '76,290 86,284 96,292 95,326 88,336 80,332 74,312' },
    { muscle: 'soleus', points: '74,312 80,332 88,336 95,326 93,356 86,370 80,366 75,344' },
  ],
};

/** The same points mirrored around the figure's vertical axis. */
export function mirror(points: string): string {
  return points
    .split(' ')
    .map((pair) => {
      const [x, y] = pair.split(',').map(Number);
      return `${200 - x},${y}`;
    })
    .join(' ');
}
