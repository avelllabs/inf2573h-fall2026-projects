import { validateWorkoutExercises, validateWorkoutSet, workoutEnergyReferences, type WorkoutExercise, type WorkoutRoutine, type WorkoutSet } from '../../../shared/workout';
import { findExercise, type Exercise, type TrainingMode } from '../../../shared/exercises';
import { loadEquipmentIds, validateLoadMetadata } from '../../../shared/workout-load';
import { validateWorkoutFeedback, type WorkoutFeedback, type WorkoutFeedbackInput } from '../../../shared/workout-feedback';
import type { Plan } from './api';

export const MAX_WORKOUT_MS = 14_400_000;
export type WorkoutPlanSource = { planId: string; planVersion: number; planItemMap?: Record<string, number>; localDate?: string };
export type WorkoutSessionDraft = {
  schemaVersion: 1; id: string; userId: string; title: string; note: string;
  routineId: string | null; routineVersion: number | null; planId: string | null; planVersion: number | null;
  startedAt: string; finishedAt: string | null; status: 'active' | 'paused' | 'review';
  activeMs: number; lastTick: number; selectedExerciseId: string | null;
  bodyMassKg: number | null; energyReferenceConfirmed: boolean; submissionPending: boolean;
  exercises: WorkoutExercise[]; exerciseActiveMs: Record<string, number>;
  rest: { exerciseId: string; setId: string; remainingMs: number } | null;
  /** Stable source identity: never infer a plan item from a label or current list position. */
  planItemMap?: Record<string, number>; planLocalDate?: string;
};
export function blankRoutine(id: string, userId: string, title = ''): WorkoutRoutine {
  return { id, user_id: userId, title, note: '', version: 0, exercises: [], deleted_at: null, created_at: '', updated_at: '' };
}

/** Catalog moves tracked by time unless a plan gives repetitions: non-strength moves and holds. */
export const timedByDefault = (exercise: Pick<Exercise, 'id' | 'trainingMode'>) => exercise.trainingMode !== 'strength' || /plank|hang|hold/.test(exercise.id);

/** Plans are prescriptions. Copy only explicitly selected items, never all days implicitly. */
export function routineFromPlanItems(id: string, userId: string, title: string, items: NonNullable<Plan['structured_payload']>['items'], makeId: () => string): WorkoutRoutine {
  if (items.length > 30) throw new Error('Choose up to 30 movements for one workout.');
  return { ...blankRoutine(id, userId, title), exercises: items.slice(0, 30).map(item => {
    const prescription = item.exercise;
    const catalog = prescription ? findExercise(prescription.exercise_id, prescription.catalog_version) : undefined;
    const timed = prescription?.reps != null ? false : !catalog || timedByDefault(catalog);
    const mode: TrainingMode = catalog?.trainingMode ?? 'mixed';
    return { id: makeId(), exerciseId: catalog?.id ?? null, catalogVersion: catalog ? prescription!.catalog_version : null,
      name: item.label.slice(0, 160).replace(/[\uD800-\uDBFF]$/, ''), trainingMode: mode, note: item.details.slice(0, 1000), activeSeconds: 0, energyReferenceId: null,
      sets: Array.from({ length: Math.min(20, Math.max(1, prescription?.sets ?? 1)) }, () => ({ id: makeId(), kind: 'working' as const,
        reps: timed ? null : prescription?.reps ?? null, weightKg: timed ? null : prescription?.load_kg ?? null,
        ...(!timed && prescription?.load !== undefined ? { load: prescription.load && { ...prescription.load } } : {}),
        durationSeconds: timed && item.minutes && item.minutes > 0 ? Math.max(1, Math.floor(item.minutes * 60 / Math.max(1, prescription?.sets ?? 1))) : null,
        restSeconds: prescription?.rest_seconds ?? 0, completed: false })) };
  }) };
}

/** Starting or copying a set copies its target, never its previous confirmation as actual. */
function plannedWorkoutSet(set: WorkoutSet): WorkoutSet {
  const { feedback: _feedback, ...target } = set;
  return { ...target, completed: false,
    ...(set.load?.source === 'user' ? { load: { ...set.load, source: 'coach_estimate' as const,
      guidance: 'Planned setting only. Confirm the weight and equipment you actually use in this session.' } } : {}) };
}

export function createWorkout(routine: WorkoutRoutine, id: string, userId: string, now: number, source?: WorkoutPlanSource): WorkoutSessionDraft {
  if (routine.user_id !== userId) throw new Error('This routine belongs to another account.');
  const targets = routine.exercises.map(exercise => ({ ...exercise, sets: exercise.sets.map(set => { const { feedback: _feedback, ...target } = set; return target; }) }));
  if (!routine.title.trim() || !validateWorkoutExercises(targets, { routine: true })) throw new Error('Check every exercise and set before starting.');
  // A confirmed plan/template setting is still a target, not confirmation of this session's actual load.
  const exercises = targets.map(exercise => ({ ...exercise, activeSeconds: 0, sets: exercise.sets.map(plannedWorkoutSet) }));
  return { schemaVersion: 1, id, userId, title: routine.title, note: routine.note, routineId: routine.version ? routine.id : null,
    routineVersion: routine.version || null, planId: source?.planId ?? null, planVersion: source?.planVersion ?? null,
    startedAt: new Date(now).toISOString(), finishedAt: null, status: 'active', activeMs: 0, lastTick: now,
    selectedExerciseId: exercises[0]?.id ?? null, bodyMassKg: null, energyReferenceConfirmed: false, submissionPending: false, exercises,
    exerciseActiveMs: Object.fromEntries(exercises.map(exercise => [exercise.id, 0])), rest: null,
    ...(source?.planItemMap && source.localDate ? { planItemMap: Object.fromEntries(Object.entries(source.planItemMap).filter(([key]) => exercises.some(exercise => exercise.id === key))), planLocalDate: source.localDate } : {}) };
}

/** Timestamp projection survives background suspension. Renders never accumulate time themselves. */
export function advanceWorkout(draft: WorkoutSessionDraft, now: number): WorkoutSessionDraft {
  if (!Number.isFinite(now) || now <= draft.lastTick) return draft;
  if (draft.status !== 'active') return { ...draft, lastTick: now };
  const delta = Math.min(now - draft.lastTick, MAX_WORKOUT_MS - draft.activeMs);
  const rested = Math.min(delta, draft.rest?.remainingMs ?? 0);
  const remainingMs = Math.max(0, (draft.rest?.remainingMs ?? 0) - delta);
  const movement = draft.selectedExerciseId ? delta - rested : 0;
  const exerciseActiveMs = { ...draft.exerciseActiveMs };
  if (draft.selectedExerciseId) exerciseActiveMs[draft.selectedExerciseId] = (exerciseActiveMs[draft.selectedExerciseId] ?? 0) + movement;
  const activeMs = draft.activeMs + delta;
  return { ...draft, activeMs, lastTick: now, exerciseActiveMs,
    exercises: draft.exercises.map(exercise => ({ ...exercise, activeSeconds: Math.floor((exerciseActiveMs[exercise.id] ?? 0) / 1000) })),
    rest: draft.rest && remainingMs > 0 ? { ...draft.rest, remainingMs } : null,
    status: activeMs >= MAX_WORKOUT_MS ? 'paused' : 'active' };
}

export function changeWorkoutStatus(draft: WorkoutSessionDraft, status: WorkoutSessionDraft['status'], now: number): WorkoutSessionDraft {
  const settled = advanceWorkout(draft, now);
  const timestamp = Math.max(now, settled.lastTick, Date.parse(settled.startedAt));
  if (status === 'active' && settled.activeMs >= MAX_WORKOUT_MS) throw new Error('This session has reached the four-hour limit. Review and save it.');
  return { ...settled, status, lastTick: timestamp, finishedAt: status === 'review' ? new Date(timestamp).toISOString() : null };
}

export function updateWorkoutSet(draft: WorkoutSessionDraft, exerciseId: string, setId: string, patch: Partial<WorkoutSet>, now: number): WorkoutSessionDraft {
  const settled = advanceWorkout(draft, now);
  const { feedback: _feedback, ...fields } = patch;
  return { ...settled, exercises: settled.exercises.map(exercise => exercise.id !== exerciseId ? exercise : clearIneligibleEnergy({ ...exercise, sets: exercise.sets.map(set => {
    if (set.id !== setId || set.completed) return set;
    const updated = { ...set, ...fields, id: set.id, completed: set.completed,
      ...('feedback' in set ? { feedback: null } : {}),
      ...((patch.weightKg !== undefined && patch.weightKg !== set.weightKg || patch.durationSeconds != null) && patch.load === undefined && set.load !== undefined ? { load: null } : {}) };
    const fallback = { ...updated, completed: false };
    return validateWorkoutSet(updated) ? updated : fallback;
  }) })) };
}

export function clearIneligibleEnergy(exercise: WorkoutExercise): WorkoutExercise {
  return exercise.energyReferenceId && !workoutEnergyReferences(exercise).some(reference => reference.id === exercise.energyReferenceId) ? { ...exercise, energyReferenceId: null } : exercise;
}

export function toggleWorkoutSet(draft: WorkoutSessionDraft, exerciseId: string, setId: string, now: number): WorkoutSessionDraft {
  const settled = advanceWorkout(draft, now);
  if (settled.status !== 'active') throw new Error('Resume the workout before completing a set.');
  const exercise = settled.exercises.find(row => row.id === exerciseId);
  const set = exercise?.sets.find(row => row.id === setId);
  if (!set || !validateWorkoutSet(set)) throw new Error('Enter valid repetitions or duration before completing this set.');
  const completed = !set.completed;
  const exercises = settled.exercises.map(row => row.id === exerciseId ? { ...row, sets: row.sets.map(item => item.id === setId ? { ...item, completed, ...(!completed && 'feedback' in item ? { feedback: null } : {}) } : item) } : row);
  const allDone = exercises.find(row => row.id === exerciseId)!.sets.every(row => row.completed);
  return { ...settled, exercises,
    selectedExerciseId: completed ? allDone ? null : exerciseId : settled.selectedExerciseId,
    rest: completed ? set.restSeconds > 0 ? { exerciseId, setId, remainingMs: set.restSeconds * 1000 } : null
      : settled.rest?.setId === setId && settled.rest.exerciseId === exerciseId ? null : settled.rest };
}

/** Whole-exercise completion is a deliberate user action, never inferred from elapsed time. */
export function completeWorkoutExercise(draft: WorkoutSessionDraft, exerciseId: string, now: number): WorkoutSessionDraft {
  const settled = advanceWorkout(draft, now);
  const exercise = settled.exercises.find(row => row.id === exerciseId);
  if (settled.status !== 'active' || !exercise || !exercise.sets.every(set => validateWorkoutSet(set))) throw new Error('Resume and check all sets before marking this exercise complete.');
  const last = [...exercise.sets].reverse().find(set => !set.completed);
  if (!last) return settled;
  return { ...settled, selectedExerciseId: null, exercises: settled.exercises.map(row => row.id !== exerciseId ? row : { ...row, sets: row.sets.map(set => ({ ...set, completed: true })) }),
    rest: last.restSeconds ? { exerciseId, setId: last.id, remainingMs: last.restSeconds * 1000 } : null };
}

/** A new row may reuse the preceding target; it must earn its own actual confirmation. */
export function addWorkoutSet(draft: WorkoutSessionDraft, exerciseId: string, kind: WorkoutSet['kind'], now: number, makeId: () => string): WorkoutSessionDraft {
  const settled = advanceWorkout(draft, now);
  const exercise = settled.exercises.find(row => row.id === exerciseId);
  if (settled.status === 'review' || !exercise) throw new Error('Resume the workout before adding a set.');
  if (exercise.sets.length >= 20) throw new Error('Up to 20 sets per exercise.');
  const next = plannedWorkoutSet({ ...exercise.sets[exercise.sets.length - 1], id: makeId(), kind });
  return { ...settled, exercises: settled.exercises.map(row => row.id !== exerciseId ? row : clearIneligibleEnergy({ ...row, sets: [...row.sets, next] })) };
}

/** Only unfinished sets are deleted, and never the last one; a deleted row is gone from the saved session. */
export function removeWorkoutSet(draft: WorkoutSessionDraft, exerciseId: string, setId: string, now: number): WorkoutSessionDraft {
  const settled = advanceWorkout(draft, now);
  const exercise = settled.exercises.find(row => row.id === exerciseId);
  const set = exercise?.sets.find(row => row.id === setId);
  if (!exercise || !set) throw new Error('This set is no longer in the workout.');
  if (set.completed) throw new Error('Uncheck this set before deleting it.');
  if (exercise.sets.length <= 1) throw new Error('Keep at least one set in each exercise.');
  return { ...settled, rest: settled.rest?.exerciseId === exerciseId && settled.rest.setId === setId ? null : settled.rest,
    exercises: settled.exercises.map(row => row.id !== exerciseId ? row : clearIneligibleEnergy({ ...row, sets: row.sets.filter(item => item.id !== setId) })) };
}

/** Undo puts the same unfinished set back at its old position. A scenario cleared by the deletion returns only if it is eligible again. */
export function restoreWorkoutSet(draft: WorkoutSessionDraft, exerciseId: string, set: WorkoutSet, index: number, now: number, energyReferenceId: string | null = null): WorkoutSessionDraft {
  const settled = advanceWorkout(draft, now);
  const exercise = settled.exercises.find(row => row.id === exerciseId);
  if (settled.status === 'review' || !exercise || exercise.sets.length >= 20 || exercise.sets.some(row => row.id === set.id)) throw new Error('This set can no longer be restored.');
  const sets = [...exercise.sets];
  sets.splice(Math.max(0, Math.min(Math.floor(index), sets.length)), 0, { ...set, completed: false });
  const restored = { ...exercise, sets };
  const reference = restored.energyReferenceId ?? (energyReferenceId && workoutEnergyReferences(restored).some(row => row.id === energyReferenceId) ? energyReferenceId : null);
  return { ...settled, exercises: settled.exercises.map(row => row.id === exerciseId ? { ...restored, energyReferenceId: reference } : row) };
}

/**
 * Swap move, for this session only: the routine or plan it came from is untouched.
 * Completed sets keep their original movement identity and time. Only remaining targets move
 * to the replacement, with no inherited load confirmation or feedback. A changed movement is
 * detached from automatic plan completion so a shorter retained row cannot mark a plan done.
 */
export function swapWorkoutExercise(draft: WorkoutSessionDraft, exerciseId: string, replacement: Pick<Exercise, 'id'>, catalogVersion: string, name: string, now: number, makeId: () => string): WorkoutSessionDraft {
  const settled = advanceWorkout(draft, now);
  const row = settled.exercises.find(item => item.id === exerciseId);
  if (settled.status === 'review' || !row) throw new Error('Exercise is not in this workout.');
  const completed = row.sets.filter(set => set.completed);
  const remaining = row.sets.filter(set => !set.completed);
  if (completed.length && settled.exercises.length >= 30) throw new Error('This session already has 30 movements. Keep the completed sets and finish this session first.');
  const entry = findExercise(replacement.id, catalogVersion);
  if (!entry || settled.exercises.some(item => item.exerciseId === entry.id) || !name.trim()) throw new Error('Choose another movement that is not already in this session.');
  const timed = timedByDefault(entry);
  const id = makeId();
  const templates = remaining.length ? remaining : [row.sets[row.sets.length - 1]];
  const sets = templates.map(set => ({ ...plannedWorkoutSet(set), id: makeId(), reps: null, weightKg: null, ...(set.load !== undefined ? { load: null } : {}), durationSeconds: timed ? set.durationSeconds : null, completed: false }));
  const exerciseActiveMs = { ...settled.exerciseActiveMs };
  if (!completed.length) delete exerciseActiveMs[exerciseId];
  exerciseActiveMs[id] = 0;
  const planItemMap = settled.planItemMap ? { ...settled.planItemMap } : undefined;
  if (planItemMap) delete planItemMap[exerciseId];
  const next: WorkoutExercise = { id, exerciseId: entry.id, catalogVersion, name: name.trim().slice(0, 160), trainingMode: entry.trainingMode, note: '', activeSeconds: 0, energyReferenceId: null, sets };
  return { ...settled, ...(planItemMap ? { planItemMap } : {}), exerciseActiveMs, selectedExerciseId: settled.selectedExerciseId === exerciseId || settled.selectedExerciseId === null ? id : settled.selectedExerciseId,
    rest: settled.rest?.exerciseId === exerciseId && !completed.some(set => set.id === settled.rest?.setId) ? null : settled.rest,
    exercises: settled.exercises.flatMap(item => item.id !== exerciseId ? [item] : completed.length ? [{ ...item, sets: completed }, next] : [next]) };
}

export function selectWorkoutExercise(draft: WorkoutSessionDraft, exerciseId: string, now: number): WorkoutSessionDraft {
  const settled = advanceWorkout(draft, now);
  if (!settled.exercises.some(row => row.id === exerciseId)) throw new Error('Exercise is not in this workout.');
  return { ...settled, selectedExerciseId: exerciseId, rest: null };
}

export function adjustWorkoutRest(draft: WorkoutSessionDraft, seconds: number, now: number): WorkoutSessionDraft {
  const settled = advanceWorkout(draft, now);
  if (!settled.rest) return settled;
  const remainingMs = Math.max(0, Math.min(600_000, settled.rest.remainingMs + seconds * 1000));
  return { ...settled, rest: remainingMs ? { ...settled.rest, remainingMs } : null };
}

/** Strict envelope, owner and shape checks before restoring a device draft. No cross-account fallback. */
export function decodeWorkoutDraft(raw: string, userId: string): WorkoutSessionDraft {
  if (raw.length > 240000) throw new Error('Saved workout is too large to restore.');
  const value = JSON.parse(raw) as WorkoutSessionDraft;
  if (!value || value.schemaVersion !== 1 || value.userId !== userId || !/^[0-9a-f-]{36}$/i.test(value.id) || !['active', 'paused', 'review'].includes(value.status)
    || typeof value.title !== 'string' || !value.title.trim() || value.title.length > 120 || typeof value.note !== 'string' || value.note.length > 2000
    || !Number.isFinite(Date.parse(value.startedAt)) || !Number.isFinite(value.lastTick) || !Number.isFinite(value.activeMs) || value.activeMs < 0 || value.activeMs > MAX_WORKOUT_MS
    || typeof value.energyReferenceConfirmed !== 'boolean' || typeof value.submissionPending !== 'boolean' || (value.submissionPending && value.status !== 'review') || (value.bodyMassKg !== null && (!Number.isFinite(value.bodyMassKg) || value.bodyMassKg < 20 || value.bodyMassKg > 400))
    || !value.exerciseActiveMs || typeof value.exerciseActiveMs !== 'object' || !Array.isArray(value.exercises)) throw new Error('Saved workout could not be restored.');
  // An unfinished newly-added set may still have both input columns empty.
  const check = value.exercises.map(exercise => ({ ...exercise, sets: Array.isArray(exercise.sets) ? exercise.sets.map(set => !set.completed && set.reps === null && set.durationSeconds === null ? { ...set, reps: 1 } : set) : exercise.sets }));
  const validSource = (id: string | null, version: number | null) => id === null ? version === null : /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) && Number.isInteger(version) && version! > 0;
  const start = Date.parse(value.startedAt);
  if (!validSource(value.routineId, value.routineVersion) || !validSource(value.planId, value.planVersion) || value.lastTick < start || value.activeMs > value.lastTick - start + 1
    || (value.finishedAt !== null && (!Number.isFinite(Date.parse(value.finishedAt)) || Date.parse(value.finishedAt) < start))
    || (value.status !== 'review' && value.finishedAt !== null) || Array.isArray(value.exerciseActiveMs)
    || Object.keys(value.exerciseActiveMs).length !== value.exercises.length) throw new Error('Saved workout source or clock is invalid.');
  if (!validateWorkoutExercises(check) || value.exercises.some(exercise => !Number.isFinite(value.exerciseActiveMs[exercise.id]) || value.exerciseActiveMs[exercise.id] < 0 || exercise.activeSeconds !== Math.floor(value.exerciseActiveMs[exercise.id] / 1000))
    || Object.values(value.exerciseActiveMs).reduce((sum, ms) => sum + ms, 0) > value.activeMs + 1
    || (value.selectedExerciseId !== null && !value.exercises.some(row => row.id === value.selectedExerciseId))) throw new Error('Saved workout data is invalid.');
  if (value.rest && (!Number.isFinite(value.rest.remainingMs) || value.rest.remainingMs <= 0 || value.rest.remainingMs > 600000 || !value.exercises.some(exercise => exercise.id === value.rest!.exerciseId && exercise.sets.some(set => set.id === value.rest!.setId)))) throw new Error('Saved rest timer is invalid.');
  if (value.status === 'review' && (!value.finishedAt || !Number.isFinite(Date.parse(value.finishedAt)))) throw new Error('Saved finish time is invalid.');
  if (value.planItemMap !== undefined) {
    const entries = Object.entries(value.planItemMap ?? {});
    const date = value.planLocalDate ?? '';
    if (!value.planId || !value.planItemMap || Array.isArray(value.planItemMap) || typeof value.planItemMap !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || !Number.isFinite(Date.parse(`${date}T12:00:00Z`)) || new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date
      || entries.length > 30 || new Set(entries.map(([, index]) => index)).size !== entries.length
      || entries.some(([key, index]) => !value.exercises.some(exercise => exercise.id === key) || !Number.isInteger(index) || index < 0 || index >= 30)) throw new Error('Saved plan item links are invalid.');
  } else if (value.planLocalDate !== undefined) throw new Error('Saved plan item links are invalid.');
  return value;
}

export function workoutReadyToFinish(draft: WorkoutSessionDraft): boolean {
  return draft.activeMs >= 1000 && validateWorkoutExercises(draft.exercises) && draft.exercises.some(exercise => exercise.sets.some(set => set.completed));
}

/** Feedback describes this exact set, not a template or an automatic completion. */
export function workoutFeedbackInput(draft: WorkoutSessionDraft, exerciseRowId: string, setId: string, feedback: WorkoutFeedback, eventId: string): WorkoutFeedbackInput {
  const exercise = draft.exercises.find(row => row.id === exerciseRowId), set = exercise?.sets.find(row => row.id === setId);
  if (!validateWorkoutFeedback(feedback) || draft.status === 'review' || draft.submissionPending || !exercise || !set || (!set.completed && feedback !== 'pain')) throw new Error('Complete this set before giving load feedback. Pain can be reported without completing it.');
  return { eventId, sessionId: draft.id, exerciseRowId, setId, exerciseId: exercise.exerciseId, catalogVersion: exercise.catalogVersion, feedback };
}

export function workoutSetSnapshot(set: WorkoutSet): string {
  return JSON.stringify([set.id, set.kind, set.reps, set.weightKg, set.durationSeconds, set.restSeconds, set.completed, set.load ?? null, set.feedback ?? null]);
}

/** Only a verified journal receipt may annotate a live set; changed or frozen drafts stay untouched. */
export function applyWorkoutFeedback(draft: WorkoutSessionDraft, input: WorkoutFeedbackInput, snapshot: string): WorkoutSessionDraft {
  if (draft.id !== input.sessionId || draft.submissionPending || draft.status === 'review') return draft;
  return { ...draft, exercises: draft.exercises.map(exercise => exercise.id !== input.exerciseRowId || exercise.exerciseId !== input.exerciseId || exercise.catalogVersion !== input.catalogVersion ? exercise : {
    ...exercise, sets: exercise.sets.map(set => set.id === input.setId && workoutSetSnapshot(set) === snapshot ? { ...set, feedback: input.feedback } : set),
  }) };
}

export type WorkoutLoadAdjustment = {
  sessionId: string; userId: string; exerciseRowId: string; exerciseId: string; catalogVersion: string;
  sourceSetId: string; targetSetId: string; sourceSnapshot: string; targetSnapshot: string; weightKg: number;
};

/** Select only the next unfinished working repetition row after this observed set. */
export function nextWorkoutLoadTarget(draft: WorkoutSessionDraft, exerciseRowId: string, sourceSetId: string): WorkoutSet | null {
  if (draft.status === 'review' || draft.submissionPending) return null;
  const exercise = draft.exercises.find(row => row.id === exerciseRowId);
  const index = exercise?.sets.findIndex(row => row.id === sourceSetId) ?? -1, source = exercise?.sets[index];
  if (!exercise || !source || !validateWorkoutSet(source) || !source.completed || source.kind !== 'working' || source.durationSeconds !== null || source.reps === null ||
    !['too_light', 'too_heavy'].includes(source.feedback ?? '') || exercise.sets.some(row => row.feedback === 'pain')) return null;
  const entry = exercise.exerciseId && exercise.catalogVersion ? findExercise(exercise.exerciseId, exercise.catalogVersion) : undefined;
  if (!entry || !validateLoadMetadata(source.load, source.weightKg) || !loadEquipmentIds(entry).includes(source.load.equipmentId) || source.load.basis === 'machine_stack' && !source.load.equipmentInstance) return null;
  const target = exercise.sets.slice(index + 1).find(row => !row.completed && row.kind === 'working' && row.durationSeconds === null && row.reps !== null);
  if (!target || !validateWorkoutSet(target) || !validateLoadMetadata(target.load, target.weightKg) ||
    target.load.basis !== source.load.basis || target.load.equipmentId !== source.load.equipmentId || target.load.equipmentInstance !== source.load.equipmentInstance) return null;
  return target;
}

export function proposeWorkoutLoadAdjustment(draft: WorkoutSessionDraft, exerciseRowId: string, sourceSetId: string, weightKg: number): WorkoutLoadAdjustment {
  const exercise = draft.exercises.find(row => row.id === exerciseRowId), source = exercise?.sets.find(row => row.id === sourceSetId);
  const target = nextWorkoutLoadTarget(draft, exerciseRowId, sourceSetId);
  if (!exercise || !source || !target || !Number.isFinite(weightKg) || weightKg < 0 || weightKg > 500 || Math.abs(weightKg * 100 - Math.round(weightKg * 100)) > 1e-7 ||
    weightKg === target.weightKg || (source.feedback === 'too_light' ? weightKg <= source.weightKg! : weightKg >= source.weightKg!)) throw new Error('Enter an available weight in the direction of your feedback. Keep the current weight if no suitable setting is available.');
  return { sessionId: draft.id, userId: draft.userId, exerciseRowId, exerciseId: exercise.exerciseId!, catalogVersion: exercise.catalogVersion!,
    sourceSetId, targetSetId: target.id, sourceSnapshot: workoutSetSnapshot(source), targetSnapshot: workoutSetSnapshot(target), weightKg };
}

/** Compare the exact offered rows again; never retarget a stale confirmation or change actual completed work. */
export function confirmWorkoutLoadAdjustment(draft: WorkoutSessionDraft, proposal: WorkoutLoadAdjustment, now: number): WorkoutSessionDraft {
  const fresh = proposeWorkoutLoadAdjustment(draft, proposal.exerciseRowId, proposal.sourceSetId, proposal.weightKg);
  if (Object.keys(fresh).some(key => fresh[key as keyof WorkoutLoadAdjustment] !== proposal[key as keyof WorkoutLoadAdjustment])) throw new Error('This set changed. Review a new weight adjustment before confirming.');
  const target = nextWorkoutLoadTarget(draft, proposal.exerciseRowId, proposal.sourceSetId)!;
  return updateWorkoutSet(draft, proposal.exerciseRowId, target.id, { weightKg: proposal.weightKg,
    load: { ...target.load!, source: 'user', historySessionId: null, guidance: 'You confirmed this weight is available on the same equipment. Mark the set completed only after performing it.' } }, now);
}
