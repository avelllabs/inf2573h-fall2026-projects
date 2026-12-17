import { summarizeWorkout, validateWorkoutExercises, type FinishedWorkoutSession, type WorkoutRoutine } from '../../../shared/workout';
import type { WorkoutSessionDraft } from './workout-engine';
import { validateWorkoutFeedbackInput, verifyWorkoutFeedbackReceipt, type WorkoutFeedbackInput, type WorkoutFeedbackRecord } from '../../../shared/workout-feedback';
import { supabase } from './supabase';
import { healthPrivacy } from '../../../shared/health-privacy';

export class WorkoutSaveError extends Error { constructor(message: string, readonly definitive: boolean) { super(message); } }
function stable(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(',')}}`;
}
function verifiedSummary(value: unknown, draft: WorkoutSessionDraft): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const received = value as Record<string, unknown>;
  const expected = summarizeWorkout(draft.exercises, draft.bodyMassKg, draft.energyReferenceConfirmed);
  for (const [key, item] of Object.entries(expected)) {
    if (typeof item === 'number' && (typeof received[key] !== 'number' || !Number.isFinite(received[key]))) return false;
    if (item === null && received[key] !== null) return false;
  }
  return stable(received) === stable(expected);
}

async function client() {
  if (!supabase) throw new Error('The service is not configured.');
  const { data: local, error: sessionError } = await supabase.auth.getSession();
  const token = local.session?.access_token;
  if (sessionError || !token) throw new Error('Sign in again to access your workouts.');
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user || data.user.is_anonymous) throw new Error('Sign in again to access your workouts.');
  return { db: supabase, userId: data.user.id, token };
}
async function stillAccount(userId: string) {
  const { data } = await supabase!.auth.getSession();
  if (data.session?.user.id !== userId) throw new Error('Your account changed. Reopen your workouts.');
}
function fail(error: { code?: string; message: string } | null) {
  if (!error) return;
  if (error.code === '40001') throw new Error('This routine changed on another device. Reload it before saving.');
  if (['PGRST202', '42P01', 'PGRST205'].includes(error.code ?? '')) throw new Error('Workout cloud storage is not available yet. Your active workout stays on this device.');
  throw new Error(error.message);
}
export async function loadRoutines(): Promise<WorkoutRoutine[]> {
  const { db, userId, token } = await client();
  const { data, error } = await db.from('workout_routines').select('*').eq('user_id', userId).is('deleted_at', null).order('updated_at', { ascending: false }).order('id').limit(201).setHeader('Authorization', `Bearer ${token}`);
  await stillAccount(userId);
  fail(error);
  if ((data?.length ?? 0) > 200) throw new Error('More than 200 routines are saved. Narrowing this library is not supported yet.');
  return data as WorkoutRoutine[];
}
export async function saveRoutine(routine: WorkoutRoutine): Promise<WorkoutRoutine> {
  const { db, userId, token } = await client();
  if (routine.user_id !== userId) throw new Error('Your account changed. Open this routine again.');
  const { data, error } = await db.rpc('save_workout_routine', { p_id: routine.id, p_title: routine.title, p_note: routine.note, p_exercises: routine.exercises, p_expected_version: routine.version }).setHeader('Authorization', `Bearer ${token}`);
  await stillAccount(userId);
  fail(error); return data as WorkoutRoutine;
}
export async function deleteRoutine(routine: WorkoutRoutine): Promise<void> {
  const { db, userId, token } = await client();
  if (routine.user_id !== userId) throw new Error('Your account changed. Open this routine again.');
  const { error } = await db.rpc('delete_workout_routine', { p_id: routine.id, p_expected_version: routine.version }).setHeader('Authorization', `Bearer ${token}`);
  await stillAccount(userId);
  fail(error);
}
export async function finishWorkout(draft: WorkoutSessionDraft): Promise<FinishedWorkoutSession> {
  const { db, userId, token } = await client();
  if (draft.userId !== userId || draft.status !== 'review' || !draft.finishedAt) throw new Error('Review your workout before saving.');
  const linked = Boolean(draft.planItemMap && Object.keys(draft.planItemMap).length && draft.planLocalDate);
  if (draft.bodyMassKg !== null || draft.energyReferenceConfirmed) {
    const consent = await db.from('wellness_profiles').select('user_id,considerations').eq('user_id', userId).maybeSingle().setHeader('Authorization', `Bearer ${token}`);
    await stillAccount(userId); fail(consent.error);
    if (consent.data?.user_id !== userId || !healthPrivacy(consent.data).healthStorage) {
      // A withdrawn choice cannot turn an uncertain retry into a new body upload.
      // Read an already-saved receipt by exact identity; never alter the frozen draft.
      if (draft.submissionPending) {
        const saved = await db.from('workout_sessions').select('*').eq('user_id', userId).eq('id', draft.id).maybeSingle().setHeader('Authorization', `Bearer ${token}`);
        await stillAccount(userId); fail(saved.error);
        if (saved.data) return verifiedWorkoutReceipt(saved.data, draft, userId, linked);
      }
      throw new WorkoutSaveError('Optional health storage is off. Enable it in Privacy before saving body details. Any pending workout is kept unchanged; retry can check an already-saved record.', !draft.submissionPending);
    }
  }
  const { data, error } = await db.rpc(linked ? 'finish_workout_session_with_progress' : 'finish_workout_session', {
    p_id: draft.id, p_routine_id: draft.routineId, p_routine_version: draft.routineVersion,
    p_plan_id: draft.planId, p_plan_version: draft.planVersion, p_title: draft.title, p_note: draft.note,
    p_started_at: draft.startedAt, p_finished_at: draft.finishedAt, p_active_seconds: Math.floor(draft.activeMs / 1000),
    p_body_mass_kg: draft.bodyMassKg, p_energy_reference_confirmed: draft.energyReferenceConfirmed,
    p_exercises: draft.exercises, p_confirmed: true,
    ...(linked ? { p_plan_item_map: draft.planItemMap, p_plan_local_date: draft.planLocalDate } : {}),
  }).setHeader('Authorization', `Bearer ${token}`);
  await stillAccount(userId);
  if (error) throw new WorkoutSaveError(['PGRST202', 'PGRST205', '42P01', '42883'].includes(error.code ?? '') ? 'Workout syncing is not ready yet. Your session is kept on this device; try saving again after the service is updated.' : error.message, /^(22|23)/.test(error.code ?? '') || ['42501','40001','42883','42P01','PGRST202','PGRST205','PGRST301'].includes(error.code ?? ''));
  return verifiedWorkoutReceipt(data, draft, userId, linked);
}
function verifiedWorkoutReceipt(data: FinishedWorkoutSession | null, draft: WorkoutSessionDraft, userId: string, linked: boolean): FinishedWorkoutSession {
  if (!data || data.id !== draft.id || data.activity_id !== draft.id || data.user_id !== userId || data.title !== draft.title || data.note !== draft.note || !validateWorkoutExercises(data.exercises) || data.active_seconds !== Math.floor(draft.activeMs / 1000)
    || Date.parse(data.started_at) !== Date.parse(draft.startedAt) || Date.parse(data.finished_at) !== Date.parse(draft.finishedAt ?? '')
    || data.routine_id !== draft.routineId || data.routine_version !== draft.routineVersion || data.plan_id !== draft.planId || data.plan_version !== draft.planVersion
    || data.body_mass_kg !== draft.bodyMassKg || data.energy_reference_confirmed !== draft.energyReferenceConfirmed || stable(data.exercises) !== stable(draft.exercises)
    || !verifiedSummary(data.summary, draft)
    || (linked && (stable(data.plan_item_map) !== stable(draft.planItemMap) || data.plan_local_date !== draft.planLocalDate || !['updated', 'source_changed', 'no_completed_items'].includes(data.plan_progress_sync ?? '')))) throw new WorkoutSaveError('The save receipt could not be verified. Retry the same workout.', false);
  return data as FinishedWorkoutSession;
}
export async function loadWorkoutHistory(): Promise<FinishedWorkoutSession[]> {
  const { db, userId, token } = await client();
  const { data, error } = await db.from('workout_sessions').select('*').eq('user_id', userId).order('finished_at', { ascending: false }).order('id').limit(20).setHeader('Authorization', `Bearer ${token}`);
  await stillAccount(userId);
  fail(error); return data as FinishedWorkoutSession[];
}

/** A journal receipt is independent of workout completion, including unfinished pain reports. */
export async function saveWorkoutFeedback(input: WorkoutFeedbackInput, expectedUserId: string): Promise<WorkoutFeedbackRecord> {
  if (!validateWorkoutFeedbackInput(input)) throw new Error('Check this feedback before saving.');
  const { db, userId, token } = await client();
  if (userId !== expectedUserId) throw new Error('Your account changed. Retry feedback from the original account.');
  const { data, error } = await db.rpc('record_workout_feedback', {
    p_event_id: input.eventId, p_session_id: input.sessionId, p_exercise_row_id: input.exerciseRowId, p_set_id: input.setId,
    p_exercise_id: input.exerciseId, p_catalog_version: input.catalogVersion, p_feedback: input.feedback,
  }).setHeader('Authorization', `Bearer ${token}`);
  await stillAccount(userId);
  if (error) throw new Error('Feedback has not been confirmed saved. Retry this same feedback when connected.');
  return verifyWorkoutFeedbackReceipt(data, input, userId);
}

/** Complete local-date review, independent of the latest-20 convenience preview. */
export async function loadWorkoutHistoryRange(fromDate: string, toDate: string): Promise<FinishedWorkoutSession[]> {
  const parse = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split('-').map(Number), date = new Date(year, month - 1, day);
    return year >= 1900 && year <= 2100 && date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  };
  const first = parse(fromDate), last = parse(toDate);
  if (!first || !last || fromDate > toDate) throw new Error('Choose a valid workout date range.');
  const afterLast = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
  const { db, userId, token } = await client(), rows: FinishedWorkoutSession[] = [];
  for (let offset = 0; ;) {
    const { data, error } = await db.from('workout_sessions').select('*').eq('user_id', userId)
      .gte('finished_at', first.toISOString()).lt('finished_at', afterLast.toISOString())
      .order('finished_at', { ascending: true }).order('id').range(offset, offset + 499)
      .setHeader('Authorization', `Bearer ${token}`);
    await stillAccount(userId);
    fail(error);
    if (!data?.length) return rows;
    rows.push(...data as FinishedWorkoutSession[]);
    offset += data.length;
    if (offset > 100000) throw new Error('Choose a shorter date range to load these workouts.');
  }
}
