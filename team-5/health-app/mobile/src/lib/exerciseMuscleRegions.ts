/** Original, schematic surface regions. Deep muscle groups are projected to their general area. */
export type BodyView = 'front' | 'back';
export type MuscleRegion = {
  muscleId: string;
  view: BodyView;
  paths: readonly string[];
  mirror: boolean;
};

export const muscleMapPalette = {
  primary: '#CB785C',
  supporting: '#7A97B4',
  neutral: '#E4E9EB',
  outline: '#CFD8DC',
} as const;

// Drawn in a 120 × 286 coordinate space; mirrored paths describe the left half.
export const muscleRegions: readonly MuscleRegion[] = [
  { muscleId: 'pectorals', view: 'front', mirror: true, paths: [
    'M58 57 C52 53 44 53 39 58 L38 75 C44 81 52 83 58 79 Z',
  ] },
  { muscleId: 'deltoids', view: 'front', mirror: true, paths: [
    'M39 53 C30 54 27 61 27 71 L33 82 L38 74 L39 61 L44 54 Z',
  ] },
  { muscleId: 'deltoids', view: 'back', mirror: true, paths: [
    'M35 56 C29 58 27 63 27 72 L31 82 L34 75 L34 65 L38 58 Z',
  ] },
  { muscleId: 'rear_deltoids', view: 'back', mirror: true, paths: [
    'M40 55 C36 57 34 62 35 70 L34 77 L39 74 L43 64 Z',
  ] },
  { muscleId: 'biceps', view: 'front', mirror: true, paths: [
    'M32 83 C34 79 36 79 36 86 L32 103 L27 112 L24 108 L26 97 Z',
  ] },
  { muscleId: 'triceps', view: 'back', mirror: true, paths: [
    'M32 81 L38 77 L35 95 L30 108 L26 112 L24 106 L27 91 Z',
  ] },
  { muscleId: 'forearms', view: 'front', mirror: true, paths: [
    'M24 114 L29 115 C28 124 24 139 21 146 L16 145 L18 131 Z',
  ] },
  { muscleId: 'forearms', view: 'back', mirror: true, paths: [
    'M24 114 L29 115 C28 124 24 139 21 146 L16 145 L18 131 Z',
  ] },
  { muscleId: 'serratus_anterior', view: 'front', mirror: true, paths: [
    'M39 79 L46 83 L44 88 L39 84 Z',
    'M40 87 L47 91 L45 96 L40 92 Z',
    'M41 95 L47 99 L46 104 L41 101 Z',
  ] },
  { muscleId: 'abdominals', view: 'front', mirror: true, paths: [
    'M50 84 L58 83 L58 96 L49 96 Z',
    'M49 99 L58 99 L58 110 L49 110 Z',
    'M49 113 L58 113 L58 124 L50 124 Z',
    'M50 127 L58 127 L58 140 L53 138 Z',
  ] },
  { muscleId: 'obliques', view: 'front', mirror: true, paths: [
    'M40 104 L46 107 L47 127 L50 137 L40 130 L38 119 Z',
  ] },
  { muscleId: 'hip_flexors', view: 'front', mirror: true, paths: [
    'M40 135 L49 141 L56 151 L54 160 L49 154 L40 145 Z',
  ] },
  { muscleId: 'hip_adductors', view: 'front', mirror: true, paths: [
    'M49 158 L55 164 L54 184 L49 205 L45 202 L46 182 Z',
  ] },
  { muscleId: 'quadriceps', view: 'front', mirror: true, paths: [
    'M38 151 L45 156 L43 181 L43 198 L46 208 L39 211 L35 201 L33 178 L34 162 Z',
    'M48 179 L48 192 L45 206 L43 199 L44 189 Z',
  ] },
  { muscleId: 'hip_abductors', view: 'back', mirror: true, paths: [
    'M40 131 C35 133 33 141 33 150 L38 152 L43 140 L48 135 Z',
  ] },
  { muscleId: 'gluteus_maximus', view: 'back', mirror: true, paths: [
    'M49 137 C44 136 41 142 39 149 L36 155 C40 166 49 170 58 163 L58 143 Z',
  ] },
  { muscleId: 'hamstrings', view: 'back', mirror: true, paths: [
    'M35 165 C41 170 48 172 54 168 L52 188 L47 209 L41 210 L37 199 L34 180 Z',
  ] },
  { muscleId: 'calves', view: 'back', mirror: true, paths: [
    'M38 220 L43 219 L46 224 L47 234 L43 249 L39 254 L35 244 L34 232 Z',
  ] },
  { muscleId: 'latissimus_dorsi', view: 'back', mirror: true, paths: [
    'M39 79 L45 82 L52 92 L53 104 L51 124 L44 129 L40 116 L39 100 Z',
  ] },
  { muscleId: 'upper_back', view: 'back', mirror: true, paths: [
    'M55 44 L58 44 L58 94 L53 91 L46 80 L42 68 L43 56 L50 52 Z',
  ] },
  { muscleId: 'spinal_erectors', view: 'back', mirror: true, paths: [
    'M56 96 L59 97 L59 135 L55 137 L53 127 L55 115 Z',
  ] },
];

export function muscleRole(muscleId: string, primaryIds: readonly string[], supportingIds: readonly string[]) {
  if (primaryIds.includes(muscleId)) return 'primary';
  if (supportingIds.includes(muscleId)) return 'supporting';
  return 'neutral';
}

export function muscleRoleLabels(mode: string, zh: boolean) {
  const areas = mode === 'mobility' || mode === 'cardio';
  return {
    primary: areas ? (zh ? '主要涉及区域' : 'Areas involved') : (zh ? '主要肌群' : 'Primary muscles'),
    supporting: areas ? (zh ? '辅助涉及区域' : 'Supporting areas') : (zh ? '辅助肌群' : 'Supporting muscles'),
  };
}
