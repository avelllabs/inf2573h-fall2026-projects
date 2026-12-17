import { workoutEnergyReferences, type FinishedWorkoutSession, type WorkoutRoutine, type WorkoutExercise } from '../../../shared/workout';
import { completedLoadHistory, type CompletedLoad, type LoadMetadata } from '../../../shared/workout-load';

export type LoadUnit = 'kg' | 'lbs';
const KG_PER_LB = 0.45359237;
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export const displayLoad = (kg: number | null, unit: LoadUnit): number | null => kg === null ? null : unit === 'kg' ? kg : round(kg / KG_PER_LB);
export const storedLoad = (value: number | null, unit: LoadUnit): number | null => value === null ? null : unit === 'kg' ? value : round(value * KG_PER_LB);
export const maximumLoad = (unit: LoadUnit) => unit === 'kg' ? 500 : 1102.31;

/** Keep confirmed local receipts when an older history request finishes later. */
export function mergeWorkoutHistory(userId: string, current: FinishedWorkoutSession[], incoming: FinishedWorkoutSession[]): FinishedWorkoutSession[] {
  const owned = new Map<string, FinishedWorkoutSession>();
  for (const row of [...current, ...incoming]) {
    if (row.user_id === userId && !owned.has(row.id)) owned.set(row.id, row);
  }
  return [...owned.values()].sort((a, b) => Date.parse(b.finished_at) - Date.parse(a.finished_at) || b.id.localeCompare(a.id)).slice(0, 20);
}

/** A comparison requires explicit compatible semantics; legacy numbers are not evidence. */
export function previousWorkoutLoadSuggestion(history: FinishedWorkoutSession[], userId: string, exerciseId: string, catalogVersion: string,
  load: Pick<LoadMetadata, 'basis' | 'equipmentId' | 'equipmentInstance'> | null | undefined, now = Date.now()): CompletedLoad | null {
  if (!load || load.basis === 'machine_stack' && !load.equipmentInstance) return null;
  const matches = completedLoadHistory(history, { userId, now }).filter(row => row.exerciseId === exerciseId && row.catalogVersion === catalogVersion &&
    row.load.basis === load.basis && row.load.equipmentId === load.equipmentId && row.load.equipmentInstance === load.equipmentInstance);
  const latest = matches[0]?.sessionId;
  return matches.filter(row => row.sessionId === latest).at(-1) ?? null;
}

export function previousWorkoutLoad(history: FinishedWorkoutSession[], userId: string, exerciseId: string, catalogVersion: string,
  load?: Pick<LoadMetadata, 'basis' | 'equipmentId' | 'equipmentInstance'> | null, now = Date.now()): number | null {
  return previousWorkoutLoadSuggestion(history, userId, exerciseId, catalogVersion, load, now)?.weightKg ?? null;
}

/** Compatibility entry point: history is now an explicit, visible user choice. */
export function fillWorkoutLoads(routine: WorkoutRoutine, _history: FinishedWorkoutSession[]): WorkoutRoutine {
  return routine;
}

export function appliedHistoryLoad(previous: CompletedLoad): LoadMetadata {
  return { ...previous.load, source: 'completed_history', historySessionId: previous.sessionId,
    guidance: `Previously completed ${previous.reps} repetitions on ${previous.finishedAt.slice(0, 10)}. Use only if today's equipment and restrictions still match; confirm the weight you actually use.` };
}

/** Exact saved age only; an adult acknowledgement alone does not establish 19–59 eligibility. */
export function workoutBodyDefaults(answers: { age: string; weight_kg: string }) {
  const mass = /^\d+(?:\.\d+)?$/.test(answers.weight_kg.trim()) ? Number(answers.weight_kg) : NaN;
  const age = /^\d+$/.test(answers.age.trim()) ? Number(answers.age) : NaN;
  return { bodyMassKg: Number.isFinite(mass) && mass >= 20 && mass <= 400 ? round(mass) : null,
    energyReferenceConfirmed: Number.isInteger(age) && age >= 19 && age <= 59 };
}

/** Named assumptions, shown in the session. Never silently select vigorous intensity. */
export function withAutomaticEnergyReferences<T extends { exercises: WorkoutExercise[] }>(routine: T): T {
  const resistanceCount = routine.exercises.filter(exercise => workoutEnergyReferences(exercise).some(ref => ref.id === 'workout_v1_resistance_varied')).length;
  return { ...routine, exercises: routine.exercises.map(exercise => {
    if (exercise.energyReferenceId) return exercise;
    const references = workoutEnergyReferences(exercise);
    const reference = references.find(ref => ref.id === 'workout_v1_resistance_varied' && resistanceCount >= 2)
      ?? (references.length === 1 && references[0].id !== 'workout_v1_resistance_vigorous' ? references[0] : undefined);
    return reference ? { ...exercise, energyReferenceId: reference.id } : exercise;
  }) };
}
