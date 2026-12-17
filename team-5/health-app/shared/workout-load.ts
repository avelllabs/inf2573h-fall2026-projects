import { exerciseCatalog, findExercise, type Exercise } from './exercises.ts';
import type { WorkoutFeedback } from './workout-feedback.ts';

export type LoadBasis = 'per_dumbbell' | 'total_external' | 'machine_stack';
export type LoadMetadata = {
  basis: LoadBasis;
  source: 'user' | 'completed_history' | 'coach_estimate' | 'minimum_setting' | 'clarification';
  equipmentId: string;
  equipmentInstance: string | null;
  historySessionId: string | null;
  guidance: string;
};
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const uuid = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function externalLoadEquipment(equipmentIds: string[]): string | undefined {
  return equipmentIds.find(id => exerciseCatalog.equipment.some(e => e.id === id && ['free_weight', 'cable', 'machine'].includes(e.category)));
}

/** Optional loading is an explicit prescription capability, not a change to catalog requirements. */
export function loadEquipmentIds(exercise: Pick<Exercise, 'id' | 'equipmentIds'>): string[] {
  const ids = exercise.equipmentIds.filter(id => id !== 'weight_plates' || !exercise.equipmentIds.includes('barbell'));
  return exercise.id === 'reverse_lunge' ? [...new Set([...ids, 'dumbbells'])] : ids;
}

/** Metadata is optional for legacy/manual rows. When present it must explain the scalar exactly. */
export function validateLoadMetadata(value: unknown, weightKg: unknown): value is LoadMetadata {
  if (!record(value) || Object.keys(value).length !== 6 || !['basis', 'source', 'equipmentId', 'equipmentInstance', 'historySessionId', 'guidance'].every(key => key in value)) return false;
  // Six fields are intentional; reject extra provider/client properties.
  return validateLoadFields(value, weightKg);
}

function validateLoadFields(value: Record<string, unknown>, weightKg: unknown): value is LoadMetadata {
  if (!['per_dumbbell', 'total_external', 'machine_stack'].includes(String(value.basis)) ||
      !['user', 'completed_history', 'coach_estimate', 'minimum_setting', 'clarification'].includes(String(value.source))) return false;
  const equipment = exerciseCatalog.equipment.find(e => e.id === value.equipmentId);
  if (!equipment || !['free_weight', 'cable', 'machine'].includes(equipment.category)) return false;
  if (value.basis === 'per_dumbbell' && equipment.id !== 'dumbbells') return false;
  if ((value.basis === 'machine_stack') !== ['cable', 'machine'].includes(equipment.category)) return false;
  if (value.equipmentInstance !== null && (typeof value.equipmentInstance !== 'string' || !value.equipmentInstance.trim() || value.equipmentInstance.length > 120)) return false;
  if (typeof value.guidance !== 'string' || !value.guidance.trim() || value.guidance.length > 600) return false;
  if (value.source === 'completed_history' ? !uuid(value.historySessionId) : value.historySessionId !== null) return false;
  if (value.source === 'minimum_setting' || value.source === 'clarification') return weightKg === null;
  return typeof weightKg === 'number' && Number.isFinite(weightKg) && weightKg >= 0 && weightKg <= 500 && Math.abs(weightKg * 100 - Math.round(weightKg * 100)) < 1e-7;
}

export type LoadHistorySet = { id: string; completed: boolean; kind: 'warmup' | 'working'; reps: number | null; durationSeconds: number | null; weightKg: number | null; load?: LoadMetadata | null; feedback?: WorkoutFeedback | null };
export function eligibleWorkingLoad(set: LoadHistorySet): boolean {
  return set.completed && set.kind === 'working' && set.reps !== null && set.durationSeconds === null &&
    (set.feedback == null || set.feedback === 'about_right') &&
    validateLoadMetadata(set.load, set.weightKg) && set.load.source === 'user' &&
    (set.load.basis !== 'machine_stack' || !!set.load.equipmentInstance);
}

export type CompletedLoad = {
  sessionId: string; finishedAt: string; exerciseId: string; catalogVersion: string; setId: string;
  reps: number; weightKg: number; load: LoadMetadata; feedback?: WorkoutFeedback | null; exerciseRowId?: string;
};
export type LoadHistorySession = { id: string; user_id: string; finished_at: string; started_at?: string;
  exercises: { id?: string; exerciseId: string | null; catalogVersion: string | null; sets: LoadHistorySet[] }[] };

/** Bounded factual evidence only. It never chooses a progression or declares present suitability. */
export function completedLoadHistory(sessions: LoadHistorySession[], options: { userId: string; now?: number; maxSets?: number }): CompletedLoad[] {
  const now = options.now ?? Date.now(), oldest = now - 90 * 86400000;
  const limit = Math.min(80, Math.max(0, options.maxSets ?? 80));
  const result: CompletedLoad[] = [];
  const eligible = sessions.filter(s => s.user_id === options.userId && uuid(s.id) && Number.isFinite(Date.parse(s.finished_at)) && Date.parse(s.finished_at) >= oldest && Date.parse(s.finished_at) <= now)
    .sort((a, b) => Date.parse(b.finished_at) - Date.parse(a.finished_at)).slice(0, 20);
  for (const session of eligible) for (const exercise of session.exercises) {
    const entry = exercise.exerciseId && exercise.catalogVersion ? findExercise(exercise.exerciseId, exercise.catalogVersion) : undefined;
    if (!entry) continue;
    for (const set of exercise.sets) {
      if (result.length >= limit) return result;
      if (!eligibleWorkingLoad(set) || !loadEquipmentIds(entry).includes(set.load!.equipmentId)) continue;
      result.push({ sessionId: session.id, finishedAt: session.finished_at, exerciseId: entry.id, catalogVersion: exercise.catalogVersion!, setId: set.id,
        reps: set.reps!, weightKg: set.weightKg!, load: { ...set.load! }, ...(set.feedback != null ? { feedback: set.feedback } : {}),
        ...(exercise.id ? { exerciseRowId: exercise.id } : {}) });
    }
  }
  return result;
}

/** Whole factual records only; never duplicate long free-text set guidance into Coach context. */
export function projectCoachLoadHistory(rows: CompletedLoad[], maxBytes = 12000): CompletedLoad[] {
  const budget = Number.isFinite(maxBytes) ? Math.min(12000, Math.max(0, Math.floor(maxBytes))) : 12000;
  const result: CompletedLoad[] = [], encoder = new TextEncoder();
  let bytes = 2; // JSON array brackets
  for (const row of rows.slice(0, 80)) {
    const projected: CompletedLoad = { ...row, load: { ...row.load, guidance: 'User-confirmed completed working set.' } };
    const size = encoder.encode(JSON.stringify(projected)).length + (result.length ? 1 : 0);
    if (bytes + size > budget) break;
    result.push(projected); bytes += size;
  }
  return result;
}
