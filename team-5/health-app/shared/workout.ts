import { exerciseCatalog, findExercise, type TrainingMode, type EnergyReference } from './exercises';
import { loadEquipmentIds, validateLoadMetadata, type LoadMetadata } from './workout-load';
import type { WorkoutFeedback } from './workout-feedback';

/** A row is either repetitions (optionally loaded) or time. Zero kg means explicitly unloaded. */
export type WorkoutSet = {
  id: string;
  kind: 'warmup' | 'working';
  reps: number | null;
  weightKg: number | null;
  durationSeconds: number | null;
  restSeconds: number;
  completed: boolean;
  load?: LoadMetadata | null;
  /** User-reported response; absent/null means unknown, including on an unfinished set. */
  feedback?: WorkoutFeedback | null;
};
export type WorkoutExercise = {
  id: string;
  exerciseId: string | null;
  catalogVersion: string | null;
  name: string;
  trainingMode: TrainingMode;
  note: string;
  /** Measured movement time; excludes explicit pause and the rest timer. */
  activeSeconds: number;
  energyReferenceId: string | null;
  sets: WorkoutSet[];
};
export type WorkoutRoutine = {
  id: string; user_id: string; title: string; note: string; version: number;
  exercises: WorkoutExercise[]; deleted_at: string | null; created_at: string; updated_at: string;
};
export type WorkoutRoutineDraft = Pick<WorkoutRoutine, 'id' | 'title' | 'note' | 'exercises'> & { expectedVersion: number };
export type WorkoutSummary = {
  completedSets: number;
  completedWorkingSets: number;
  completedWarmupSets: number;
  completedExercises: number;
  totalExercises: number;
  /** Only completed working repetitions with a known external load, never body mass. */
  workingVolumeKg: number;
  movementSeconds: number;
  cardioSeconds: number;
  timedSetSeconds: number;
  kcal: number | null;
  energyStatus: 'estimated' | 'missing_body_mass' | 'unconfirmed_reference' | 'missing_reference' | 'no_movement';
  energyMethod: 'gross_met_body_mass_movement_seconds';
  energyReferences: { exerciseRowId: string; referenceId: string; sourceId: string; met: number; seconds: number }[];
};
export type FinishedWorkoutSession = {
  id: string; user_id: string; routine_id: string | null; routine_version: number | null;
  plan_id: string | null; plan_version: number | null; title: string; note: string;
  started_at: string; finished_at: string; active_seconds: number; body_mass_kg: number | null;
  energy_reference_confirmed: boolean; exercises: WorkoutExercise[]; summary: WorkoutSummary;
  activity_id: string; created_at: string;
  plan_item_map?: Record<string, number> | null; plan_local_date?: string | null;
  plan_progress_sync?: 'updated' | 'source_changed' | 'no_completed_items' | null;
};

export type WorkoutEnergyReference = EnergyReference & { sourceUrl: string; referenceVersion: string };
/** Separate, versioned workout scenarios; never mutate the published exercise catalog release. */
export const workoutStrengthEnergyReferences: WorkoutEnergyReference[] = [
  { id: 'workout_v1_resistance_varied', sourceId: 'compendium_conditioning', activityCode: '02054', met: 3.5,
    descriptionEn: 'Varied resistance · 8–15 repetitions', descriptionZh: '多种阻力训练 · 每组 8–15 次',
    conditionsEn: 'Multiple weight-training exercises, each with 8–15 repetitions at varied resistance. This session-level population reference is a rough proxy for tracked movement, excluding rest; it is not a per-repetition measurement.',
    conditionsZh: '多种负重动作，每组 8–15 次、阻力有所变化。这是人群训练活动参考值，仅粗略估算已计时的动作阶段，不含休息，也不是每次重复的实测热量。',
    sourceUrl: 'https://pacompendium.com/conditioning-exercise/', referenceVersion: 'workout-energy-v1', scope: 'activity_session', population: 'adults_19_59', estimateNotMeasurement: true },
  { id: 'workout_v1_resistance_vigorous', sourceId: 'compendium_conditioning', activityCode: '02050', met: 6,
    descriptionEn: 'Vigorous weight training', descriptionZh: '高强度负重训练',
    conditionsEn: 'Vigorous free-weight or resistance-machine powerlifting/bodybuilding. Choose only when actual effort matches. This session-level population reference is a rough proxy for tracked movement, excluding rest.',
    conditionsZh: '高强度自由重量或配重器械的力量举／健美训练，仅在实际强度相符时选择。这是人群训练活动参考值，仅粗略估算已计时的动作阶段，不含休息。',
    sourceUrl: 'https://pacompendium.com/conditioning-exercise/', referenceVersion: 'workout-energy-v1', scope: 'activity_session', population: 'adults_19_59', estimateNotMeasurement: true },
];

export function workoutEnergyReferences(exercise: WorkoutExercise): WorkoutEnergyReference[] {
  const entry = exercise.exerciseId && exercise.catalogVersion ? findExercise(exercise.exerciseId, exercise.catalogVersion) : undefined;
  if (!entry) return [];
  const references = exerciseCatalog.energyReferences.filter(reference => entry.energyReferenceIds.includes(reference.id)).map(reference => ({ ...reference, sourceUrl: exerciseCatalog.sources.find(source => source.id === reference.sourceId)?.url ?? '', referenceVersion: exercise.catalogVersion! }));
  const weightedEquipment = exerciseCatalog.equipment.some(item => entry.equipmentIds.includes(item.id) && ['free_weight', 'cable', 'machine'].includes(item.category));
  const loadedRepetitions = exercise.sets.length > 0 && exercise.sets.every(set => set.reps !== null && set.durationSeconds === null) && exercise.sets.some(set => set.weightKg !== null && set.weightKg > 0);
  if (entry.trainingMode === 'strength' && weightedEquipment && loadedRepetitions) {
    if (exercise.sets.every(set => set.reps! >= 8 && set.reps! <= 15)) references.push(workoutStrengthEnergyReferences[0]);
    references.push(workoutStrengthEnergyReferences[1]);
  }
  return references;
}

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, min: number, max: number): value is string => typeof value === 'string' && value.trim().length >= min && value.length <= max;
const integer = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const keys = (value: Record<string, unknown>, expected: string[]) => Object.keys(value).length === expected.length && expected.every(key => Object.hasOwn(value, key));
const id = (value: unknown) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value);
const uuid = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function validateWorkoutSet(value: unknown, routine = false): value is WorkoutSet {
  if (!record(value) || !keys(value, ['id', 'kind', 'reps', 'weightKg', 'durationSeconds', 'restSeconds', 'completed', ...('load' in value ? ['load'] : []), ...('feedback' in value ? ['feedback'] : [])])) return false;
  if (value.feedback != null && (routine || typeof value.feedback !== 'string' || !['too_light', 'about_right', 'too_heavy', 'pain'].includes(value.feedback))) return false;
  if (value.load != null && !validateLoadMetadata(value.load, value.weightKg)) return false;
  if (!id(value.id) || !['warmup', 'working'].includes(String(value.kind)) || typeof value.completed !== 'boolean' || (routine && value.completed)) return false;
  if (!integer(value.restSeconds, 0, 600)) return false;
  if (value.reps !== null && !integer(value.reps, 1, 100)) return false;
  if (value.durationSeconds !== null && !integer(value.durationSeconds, 1, 14400)) return false;
  if ((value.reps === null) === (value.durationSeconds === null)) return false;
  if (value.weightKg !== null && (typeof value.weightKg !== 'number' || !Number.isFinite(value.weightKg) || value.weightKg < 0 || value.weightKg > 500 || Math.abs(value.weightKg * 100 - Math.round(value.weightKg * 100)) > 1e-7 || value.reps === null)) return false;
  return true;
}

export function validateWorkoutExercises(value: unknown, options: { routine?: boolean } = {}): value is WorkoutExercise[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 30 || JSON.stringify(value).length > 160000) return false;
  const seen = new Set<string>();
  for (const exercise of value) {
    if (!record(exercise) || !keys(exercise, ['id', 'exerciseId', 'catalogVersion', 'name', 'trainingMode', 'note', 'activeSeconds', 'energyReferenceId', 'sets'])) return false;
    if (!id(exercise.id) || seen.has(String(exercise.id)) || !text(exercise.name, 1, 160) || !text(exercise.note, 0, 1000) || !['strength', 'cardio', 'mobility', 'mixed'].includes(String(exercise.trainingMode))) return false;
    seen.add(String(exercise.id));
    if (!integer(exercise.activeSeconds, 0, 14400) || (options.routine && exercise.activeSeconds !== 0)) return false;
    if (exercise.exerciseId === null) {
      if (exercise.catalogVersion !== null || exercise.energyReferenceId !== null) return false;
    } else {
      if (typeof exercise.exerciseId !== 'string' || typeof exercise.catalogVersion !== 'string') return false;
      const entry = findExercise(exercise.exerciseId, exercise.catalogVersion);
      if (!entry || entry.trainingMode !== exercise.trainingMode) return false;
    }
    if (!Array.isArray(exercise.sets) || exercise.sets.length < 1 || exercise.sets.length > 20) return false;
    const setIds = new Set<string>();
    for (const set of exercise.sets) {
      if (!validateWorkoutSet(set, options.routine) || setIds.has(set.id)) return false;
      if (set.load) {
        const entry = typeof exercise.exerciseId === 'string' && typeof exercise.catalogVersion === 'string' ? findExercise(exercise.exerciseId, exercise.catalogVersion) : undefined;
        if (!entry || !loadEquipmentIds(entry).includes(set.load.equipmentId)) return false;
      }
      setIds.add(set.id);
    }
    if (exercise.energyReferenceId !== null && (typeof exercise.energyReferenceId !== 'string' || !workoutEnergyReferences(exercise as WorkoutExercise).some(reference => reference.id === exercise.energyReferenceId))) return false;
  }
  return true;
}

export function validateWorkoutRoutineDraft(value: unknown): value is WorkoutRoutineDraft {
  return record(value) && keys(value, ['id', 'title', 'note', 'exercises', 'expectedVersion']) && uuid(value.id) && text(value.title, 1, 120) && text(value.note, 0, 2000) && integer(value.expectedVersion, 0, 2147483646) && validateWorkoutExercises(value.exercises, { routine: true });
}

/** Mirrors the database summary. Unknown movement never becomes a zero-calorie estimate. */
export function summarizeWorkout(exercises: WorkoutExercise[], bodyMassKg: number | null, energyReferenceConfirmed: boolean): WorkoutSummary {
  const summary: WorkoutSummary = { completedSets: 0, completedWorkingSets: 0, completedWarmupSets: 0, completedExercises: 0, totalExercises: exercises.length, workingVolumeKg: 0, movementSeconds: 0, cardioSeconds: 0, timedSetSeconds: 0, kcal: null, energyStatus: 'no_movement', energyMethod: 'gross_met_body_mass_movement_seconds', energyReferences: [] };
  let energyNumerator = 0;
  let workingVolumeCents = 0;
  let missingReference = false;
  for (const exercise of exercises) {
    if (exercise.sets.every(set => set.completed)) summary.completedExercises++;
    summary.movementSeconds += exercise.activeSeconds;
    if (exercise.trainingMode === 'cardio') summary.cardioSeconds += exercise.activeSeconds;
    for (const set of exercise.sets.filter(row => row.completed)) {
      summary.completedSets++;
      if (set.kind === 'working') {
        summary.completedWorkingSets++;
        if (set.reps !== null && set.weightKg !== null) workingVolumeCents += set.reps * Math.round(set.weightKg * 100);
      } else summary.completedWarmupSets++;
      summary.timedSetSeconds += set.durationSeconds ?? 0;
    }
    if (!exercise.activeSeconds) continue;
    const reference = workoutEnergyReferences(exercise).find(ref => ref.id === exercise.energyReferenceId);
    if (!reference) missingReference = true;
    else {
      summary.energyReferences.push({ exerciseRowId: exercise.id, referenceId: reference.id, sourceId: reference.sourceId, met: reference.met, seconds: exercise.activeSeconds });
      // Validated loads/body mass and the immutable MET scenarios have at most two decimals.
      // Integer hundredths avoid floating-point half-tenth errors before PostgreSQL-style rounding.
      energyNumerator += Math.round(reference.met * 100) * Math.round((bodyMassKg ?? 0) * 100) * exercise.activeSeconds;
    }
  }
  summary.workingVolumeKg = workingVolumeCents / 100;
  summary.energyStatus = summary.movementSeconds === 0 ? 'no_movement' : bodyMassKg === null || !Number.isFinite(bodyMassKg) || bodyMassKg < 20 || bodyMassKg > 400 ? 'missing_body_mass' : !energyReferenceConfirmed ? 'unconfirmed_reference' : missingReference ? 'missing_reference' : 'estimated';
  if (summary.energyStatus === 'estimated') summary.kcal = Math.floor((energyNumerator + 1_800_000) / 3_600_000) / 10;
  return summary;
}
