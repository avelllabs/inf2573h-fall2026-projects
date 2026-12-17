export type ExerciseImageCell = Readonly<{ atlas: 1 | 2 | 3 | 4; row: number; column: number }>;

/** Fixed artwork release for exercise catalog 2026-10-09.1. New IDs require reviewed art. */
const cells: Readonly<Record<string, ExerciseImageCell>> = {
  bodyweight_squat: { atlas: 1, row: 0, column: 0 },
  reverse_lunge: { atlas: 1, row: 0, column: 1 },
  glute_bridge: { atlas: 1, row: 0, column: 2 },
  push_up: { atlas: 1, row: 0, column: 3 },
  knee_push_up: { atlas: 1, row: 1, column: 0 },
  wall_push_up: { atlas: 1, row: 1, column: 1 },
  front_plank: { atlas: 1, row: 1, column: 2 },
  side_plank: { atlas: 1, row: 1, column: 3 },
  bird_dog: { atlas: 1, row: 2, column: 0 },
  dead_bug: { atlas: 1, row: 2, column: 1 },
  crunch: { atlas: 1, row: 2, column: 2 },
  step_up: { atlas: 1, row: 2, column: 3 },
  standing_calf_raise: { atlas: 1, row: 3, column: 0 },
  pull_up: { atlas: 1, row: 3, column: 1 },
  dumbbell_goblet_squat: { atlas: 1, row: 3, column: 2 },
  dumbbell_chest_press: { atlas: 1, row: 3, column: 3 },
  dumbbell_incline_press: { atlas: 2, row: 0, column: 0 },
  dumbbell_shoulder_press: { atlas: 2, row: 0, column: 1 },
  dumbbell_lateral_raise: { atlas: 2, row: 0, column: 2 },
  dumbbell_hammer_curl: { atlas: 2, row: 0, column: 3 },
  dumbbell_biceps_curl: { atlas: 2, row: 1, column: 0 },
  dumbbell_single_arm_row: { atlas: 2, row: 1, column: 1 },
  dumbbell_triceps_extension: { atlas: 2, row: 1, column: 2 },
  dumbbell_farmer_carry: { atlas: 2, row: 1, column: 3 },
  dumbbell_romanian_deadlift: { atlas: 2, row: 2, column: 0 },
  barbell_back_squat: { atlas: 2, row: 2, column: 1 },
  barbell_deadlift: { atlas: 2, row: 2, column: 2 },
  barbell_bench_press: { atlas: 2, row: 2, column: 3 },
  barbell_bent_over_row: { atlas: 2, row: 3, column: 0 },
  barbell_overhead_press: { atlas: 2, row: 3, column: 1 },
  barbell_romanian_deadlift: { atlas: 2, row: 3, column: 2 },
  cable_lat_pulldown: { atlas: 2, row: 3, column: 3 },
  cable_single_arm_row: { atlas: 3, row: 0, column: 0 },
  cable_triceps_pressdown: { atlas: 3, row: 0, column: 1 },
  cable_pallof_press: { atlas: 3, row: 0, column: 2 },
  machine_leg_press: { atlas: 3, row: 0, column: 3 },
  machine_leg_extension: { atlas: 3, row: 1, column: 0 },
  machine_seated_leg_curl: { atlas: 3, row: 1, column: 1 },
  machine_chest_press: { atlas: 3, row: 1, column: 2 },
  machine_close_grip_shoulder_press: { atlas: 3, row: 1, column: 3 },
  machine_high_row: { atlas: 3, row: 2, column: 0 },
  machine_hip_abduction: { atlas: 3, row: 2, column: 1 },
  treadmill_walk_3mph: { atlas: 3, row: 2, column: 2 },
  stationary_bike_50w: { atlas: 3, row: 2, column: 3 },
  elliptical_moderate: { atlas: 3, row: 3, column: 0 },
  rowing_ergometer_under_100w: { atlas: 3, row: 3, column: 1 },
  stair_climber_general: { atlas: 3, row: 3, column: 2 },
  brisk_level_walk: { atlas: 3, row: 3, column: 3 },
  jogging_self_selected: { atlas: 4, row: 0, column: 0 },
  jump_rope: { atlas: 4, row: 0, column: 1 },
  cat_cow: { atlas: 4, row: 0, column: 2 },
  child_pose: { atlas: 4, row: 0, column: 3 },
  kneeling_hip_flexor_stretch: { atlas: 4, row: 1, column: 0 },
  standing_calf_stretch: { atlas: 4, row: 1, column: 1 },
  supine_hamstring_stretch: { atlas: 4, row: 1, column: 2 },
  kettlebell_swing: { atlas: 4, row: 1, column: 3 },
  bear_crawl: { atlas: 4, row: 2, column: 0 },
  jumping_jack: { atlas: 4, row: 2, column: 1 },
  band_standing_row: { atlas: 4, row: 2, column: 2 },
  band_lateral_walk: { atlas: 4, row: 2, column: 3 },
};

/** No text aliases, catalog-order lookup or prototype fallthrough can select someone else's pose. */
export function exerciseImageCell(id: string): ExerciseImageCell | null {
  return Object.hasOwn(cells, id) ? { ...cells[id] } : null;
}

/** Reviewed source seams, not assumed equal quarters: generated rows vary in height. */
export const exerciseAtlasBounds = {
  woman: {
    1: { x: [0,313,627,940,1254], y: [0,313,627,927,1254] },
    2: { x: [0,313,628,942,1254], y: [0,314,627,904,1254] },
    3: { x: [0,314,626,940,1254], y: [0,314,628,941,1254] },
    4: { x: [0,314,626,940,1254], y: [0,314,597,887,1254] },
  },
  man: {
    1: { x: [0,313,627,940,1254], y: [0,313,627,914,1254] },
    2: { x: [0,314,627,940,1254], y: [0,313,627,909,1254] },
    3: { x: [0,313,628,939,1254], y: [0,315,621,923,1254] },
    4: { x: [0,314,628,940,1254], y: [0,314,612,902,1254] },
  },
} as const;

/** Contain the whole reviewed cell; clip neighbours without stretching the person. */
export function exerciseAtlasFrame(side: number, row: number, column: number, presenter: 'woman' | 'man' = 'woman', atlas: ExerciseImageCell['atlas'] = 1) {
  const sourceSide = 1254, inset = 2;
  const { x, y } = exerciseAtlasBounds[presenter][atlas];
  const cellWidth = x[column + 1] - x[column] - inset * 2;
  const cellHeight = y[row + 1] - y[row] - inset * 2;
  const scale = side / Math.max(cellWidth, cellHeight);
  return { clipWidth: cellWidth * scale, clipHeight: cellHeight * scale, image: { width: sourceSide * scale, height: sourceSide * scale, left: -(x[column] + inset) * scale, top: -(y[row] + inset) * scale } };
}
