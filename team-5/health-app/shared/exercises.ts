import rawCatalog from '../data/exercises/catalog.json' with { type: 'json' };

export type LocalizedCue = { en: string; zh: string };
export type TrainingMode = 'strength' | 'cardio' | 'mobility' | 'mixed';
export type Exercise = {
  id: string; nameEn: string; nameZh: string; trainingMode: TrainingMode;
  movementPattern: string; difficulty: 'beginner' | 'intermediate' | 'advanced';
  equipmentIds: string[]; primaryMuscleIds: string[]; secondaryMuscleIds: string[];
  techniqueCues: LocalizedCue[]; safetyCues: LocalizedCue[];
  sourceIds: string[]; energyReferenceIds: string[]; reviewStatus: 'editorial_reviewed';
  sourceNotes?: { sourceId: string; scope: string; noteEn: string; noteZh: string }[];
};
export type Equipment = {
  id: string; nameEn: string; nameZh: string; category: string;
  setupCues: LocalizedCue[]; sourceIds: string[];
};
export type Muscle = { id: string; nameEn: string; nameZh: string };
export type EnergyReference = {
  id: string; sourceId: string; activityCode: string; met: number;
  descriptionEn: string; conditionsEn: string; descriptionZh?: string; conditionsZh?: string; scope: 'activity_session';
  population: 'adults_19_59'; estimateNotMeasurement: true;
};
export type ExerciseSource = { id: string; title: string; url: string; [key: string]: unknown };
export type ExerciseCatalog = {
  schemaVersion: 1; catalogVersion: string; checkedOn: string;
  exercises: Exercise[]; equipment: Equipment[]; muscles: Muscle[];
  energyReferences: EnergyReference[]; sources: ExerciseSource[];
};
export const exerciseCatalog = rawCatalog as ExerciseCatalog;

/** Releases are immutable: unresolved historical releases never fall back to a newer exercise. */
export function findExercise(id: string, version = exerciseCatalog.catalogVersion): Exercise | undefined {
  if (version !== exerciseCatalog.catalogVersion) return undefined;
  return exerciseCatalog.exercises.find(exercise => exercise.id === id);
}

function interleave(groups: Exercise[][], limit = Infinity): Exercise[] {
  const results: Exercise[] = [];
  const rounds = Math.max(0, ...groups.map(group => group.length));
  for (let index = 0; index < rounds; index++) {
    for (const group of groups) {
      if (group[index]) results.push(group[index]);
      if (results.length >= limit) return results;
    }
  }
  return results;
}

export function searchExercises(filters: {
  query?: string; equipmentId?: string; muscleId?: string; trainingMode?: string; limit?: number;
} = {}): Exercise[] {
  const terms = (filters.query ?? '').trim().toLocaleLowerCase().slice(0, 160).split(/\s+/).filter(Boolean);
  const limit = Math.min(100, Math.max(1, Math.floor(Number.isFinite(filters.limit) ? filters.limit! : 12)));
  const matches = exerciseCatalog.exercises.filter(exercise => {
    if (filters.trainingMode && exercise.trainingMode !== filters.trainingMode) return false;
    if (filters.equipmentId === 'bodyweight' && exercise.equipmentIds.length) return false;
    if (filters.equipmentId && filters.equipmentId !== 'bodyweight' && !exercise.equipmentIds.includes(filters.equipmentId)) return false;
    if (filters.muscleId && ![...exercise.primaryMuscleIds, ...exercise.secondaryMuscleIds].includes(filters.muscleId)) return false;
    const related = [
      ...exerciseCatalog.equipment.filter(item => exercise.equipmentIds.includes(item.id)),
      ...exerciseCatalog.muscles.filter(item => [...exercise.primaryMuscleIds, ...exercise.secondaryMuscleIds].includes(item.id)),
    ];
    const text = [exercise.id.replaceAll('_', ' '), exercise.nameEn, exercise.nameZh, exercise.movementPattern,
      ...related.flatMap(item => [item.nameEn, item.nameZh])].join(' ').toLocaleLowerCase();
    return terms.every(term => text.includes(term));
  });
  // Rotate through modes first so numerous strength-machine families cannot crowd out other modes.
  // Within each mode, rotate through equipment families before returning another exercise from one family.
  const modes = new Map<TrainingMode, Map<string, Exercise[]>>();
  for (const exercise of matches) {
    let equipment = modes.get(exercise.trainingMode);
    if (!equipment) { equipment = new Map(); modes.set(exercise.trainingMode, equipment); }
    const family = exercise.equipmentIds[0] ?? 'bodyweight';
    const group = equipment.get(family);
    if (group) group.push(exercise);
    else equipment.set(family, [exercise]);
  }
  return interleave([...modes.values()].map(equipment => interleave([...equipment.values()])), limit);
}

/** Gross activity-session estimate using the Compendium's 1 MET = 1 kcal/kg/hour convention. */
export function estimateEnergy(met: number, weightKg: number, minutes: number): number | null {
  if (![met, weightKg, minutes].every(Number.isFinite) || met <= 0 || met > 30 ||
      weightKg < 20 || weightKg > 400 || minutes <= 0 || minutes > 240) return null;
  return Math.round(met * weightKg * minutes / 60 * 10) / 10;
}
