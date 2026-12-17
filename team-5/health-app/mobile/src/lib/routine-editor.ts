import type { Exercise } from '../../../shared/exercises';
import { workoutEnergyReferences, type WorkoutExercise, type WorkoutRoutine, type WorkoutSet } from '../../../shared/workout';

export type RoutineSetDraft = Omit<WorkoutSet, 'reps' | 'weightKg' | 'durationSeconds' | 'restSeconds'> & {
  tracking: 'reps' | 'duration' | 'conflict';
  reps: string;
  weightKg: string;
  duration: string;
  restSeconds: string;
};
export type RoutineExerciseDraft = Omit<WorkoutExercise, 'sets'> & { sets: RoutineSetDraft[] };
export type RoutineEditorDraft = { title: string; note: string; exercises: RoutineExerciseDraft[] };
export type RoutineEditorErrorCode = 'title' | 'note' | 'exercise' | 'sets' | 'tracking' | 'reps' | 'weight' | 'duration' | 'rest' | 'template';
export class RoutineEditorError extends Error {
  constructor(public code: RoutineEditorErrorCode, public exerciseIndex?: number, public setIndex?: number) { super(code); }
}
const text = (value: number | null) => value === null ? '' : String(value);

/** A bare value is whole minutes; m:ss preserves every stored second on a round trip. */
export function formatRoutineDuration(seconds: number | null): string {
  if (seconds === null) return '';
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
export function parseRoutineDuration(value: string): number {
  const trimmed = value.trim();
  const match = /^(\d{1,3})(?::([0-5]\d))?$/.exec(trimmed);
  if (!match) throw new RoutineEditorError('duration');
  const seconds = Number(match[1]) * 60 + Number(match[2] ?? 0);
  if (seconds < 1 || seconds > 14400) throw new RoutineEditorError('duration');
  return seconds;
}
function number(value: string, code: RoutineEditorErrorCode, min: number, max: number, optional = false, decimal = false): number | null {
  const trimmed = value.trim();
  if (optional && !trimmed) return null;
  if (!(decimal ? /^\d+(?:\.\d{1,2})$/ : /^\d+$/).test(trimmed) && !(decimal && /^\d+$/.test(trimmed))) throw new RoutineEditorError(code);
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) throw new RoutineEditorError(code);
  return parsed;
}

export function routineSetToDraft(set: WorkoutSet, fallback: 'reps' | 'duration' = 'reps'): RoutineSetDraft {
  return { ...set, tracking: set.durationSeconds !== null && (set.reps !== null || set.weightKg !== null) ? 'conflict' : set.durationSeconds !== null ? 'duration' : set.reps !== null ? 'reps' : fallback,
    reps: text(set.reps), weightKg: text(set.weightKg), duration: formatRoutineDuration(set.durationSeconds), restSeconds: text(set.restSeconds) };
}
export function routineToEditorDraft(routine: WorkoutRoutine): RoutineEditorDraft {
  return { title: routine.title, note: routine.note, exercises: routine.exercises.map(exercise => ({ ...exercise,
    sets: exercise.sets.map(set => routineSetToDraft(set, exercise.trainingMode === 'cardio' || exercise.trainingMode === 'mobility' ? 'duration' : 'reps')) })) };
}
export function newRoutineSetDraft(id: string, tracking: 'reps' | 'duration', restSeconds = '0'): RoutineSetDraft {
  return { id, kind: 'working', reps: '', weightKg: '', duration: '', restSeconds, completed: false, tracking };
}
export function exerciseToRoutineDraft(exercise: Exercise, catalogVersion: string, language: 'en' | 'zh', makeId: () => string): RoutineExerciseDraft {
  return { id: makeId(), exerciseId: exercise.id, catalogVersion, name: language === 'zh' ? exercise.nameZh : exercise.nameEn,
    trainingMode: exercise.trainingMode, note: '', activeSeconds: 0, energyReferenceId: null,
    sets: [newRoutineSetDraft(makeId(), exercise.trainingMode === 'cardio' || exercise.trainingMode === 'mobility' ? 'duration' : 'reps')] };
}
export function moveRoutineRow<T>(rows: T[], index: number, direction: -1 | 1): T[] {
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || index >= rows.length || nextIndex >= rows.length) return rows;
  const result = [...rows];
  [result[index], result[nextIndex]] = [result[nextIndex], result[index]];
  return result;
}
/** Changing tracking is an explicit choice; inactive draft fields remain recoverable until Save. */
export function routineSetFromDraft(set: RoutineSetDraft): WorkoutSet {
  if (set.completed) throw new RoutineEditorError('template');
  if (set.tracking === 'conflict') throw new RoutineEditorError('tracking');
  const { id, kind, completed } = set;
  return { id, kind, completed,
    ...(set.load !== undefined ? { load: set.tracking === 'reps' ? set.load : null } : {}),
    reps: set.tracking === 'reps' ? number(set.reps, 'reps', 1, 100) : null,
    weightKg: set.tracking === 'reps' ? number(set.weightKg, 'weight', 0, 500, true, true) : null,
    durationSeconds: set.tracking === 'duration' ? parseRoutineDuration(set.duration) : null,
    restSeconds: number(set.restSeconds, 'rest', 0, 600)! };
}
export function editorDraftToRoutine(draft: RoutineEditorDraft, original: WorkoutRoutine): WorkoutRoutine {
  if (!draft.title.trim() || draft.title.length > 120) throw new RoutineEditorError('title');
  if (draft.note.length > 2000) throw new RoutineEditorError('note');
  if (!draft.exercises.length || draft.exercises.length > 30) throw new RoutineEditorError('exercise');
  const exercises = draft.exercises.map((exercise, exerciseIndex): WorkoutExercise => {
    if (!exercise.name.trim() || exercise.name.length > 160 || exercise.note.length > 1000) throw new RoutineEditorError('exercise', exerciseIndex);
    if (exercise.activeSeconds !== 0) throw new RoutineEditorError('template', exerciseIndex);
    if (!exercise.sets.length || exercise.sets.length > 20) throw new RoutineEditorError('sets', exerciseIndex);
    const result: WorkoutExercise = { ...exercise, name: exercise.name.trim(), sets: exercise.sets.map((set, setIndex) => {
      try { return routineSetFromDraft(set); }
      catch (error) { if (error instanceof RoutineEditorError) throw new RoutineEditorError(error.code, exerciseIndex, setIndex); throw error; }
    }) };
    // Target edits can invalidate a previously selected scenario. Never substitute a different one.
    if (result.energyReferenceId !== null && !workoutEnergyReferences(result).some(reference => reference.id === result.energyReferenceId)) result.energyReferenceId = null;
    return result;
  });
  return { ...original, title: draft.title.trim(), note: draft.note, exercises };
}
