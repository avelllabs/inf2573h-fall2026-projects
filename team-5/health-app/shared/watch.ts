import { validateWorkoutExercises, type WorkoutExercise, type WorkoutRoutine } from './workout';

export const WATCH_MAX_BYTES = 90_000;
export const WATCH_MAX_ACTIVE_MS = 14_400_000;
export type WatchPlan = {
  schemaVersion: 1; kind: 'plan'; pairingId: string; ownerId: string; sessionId: string;
  title: string; exercises: WorkoutExercise[];
};
export type WatchResult = {
  schemaVersion: 1; kind: 'result'; pairingId: string; ownerId: string; sessionId: string;
  startedAtMs: number; finishedAtMs: number; activeMs: number; exercises: WorkoutExercise[];
};
export type WatchAck = Pick<WatchPlan, 'schemaVersion' | 'pairingId' | 'ownerId' | 'sessionId'> & { kind: 'ack' };
export const watchUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const integer = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
export function watchCanonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(watchCanonical).join(',')}]`;
  return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${watchCanonical((value as Record<string, unknown>)[k])}`).join(',')}}`;
}
export function watchJson(value: unknown): string {
  const raw = JSON.stringify(value);
  if (new TextEncoder().encode(raw).length > WATCH_MAX_BYTES) throw new Error('This workout is too large for the watch. Choose a smaller routine.');
  return raw;
}
function decode(raw: string): Record<string, unknown> {
  if (typeof raw !== 'string' || raw.length > WATCH_MAX_BYTES || new TextEncoder().encode(raw).length > WATCH_MAX_BYTES) throw new Error('The watch message is too large.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('The watch message could not be read.'); }
  if (!record(value) || value.schemaVersion !== 1 || !watchUuid(value.pairingId) || !watchUuid(value.ownerId) || !watchUuid(value.sessionId)) throw new Error('The watch message identity is invalid.');
  return value;
}
export function parseWatchPlan(raw: string): WatchPlan {
  const v = decode(raw);
  if (!exact(v, ['schemaVersion', 'kind', 'pairingId', 'ownerId', 'sessionId', 'title', 'exercises']) || v.kind !== 'plan' || typeof v.title !== 'string' || !v.title.trim() || v.title.length > 120 || !validateWorkoutExercises(v.exercises, { routine: true })) throw new Error('The watch plan is invalid.');
  for (const row of v.exercises) {
    if (row.note !== '' || row.energyReferenceId !== null || row.sets.some(s => s.feedback != null || s.load?.source === 'user' || s.load?.source === 'completed_history' || s.load?.historySessionId != null)) throw new Error('The watch plan contains unsupported private context.');
  }
  return v as WatchPlan;
}
/** Copy prescriptions only. Sending a routine does not certify its weight as actual history. */
export function makeWatchPlan(routine: WorkoutRoutine, ownerId: string, pairingId: string, sessionId: string): WatchPlan {
  if (routine.user_id !== ownerId || routine.deleted_at || !validateWorkoutExercises(routine.exercises, { routine: true })) throw new Error('Reload this account’s routine before sending it.');
  const plan: WatchPlan = { schemaVersion: 1, kind: 'plan', pairingId, ownerId, sessionId, title: routine.title,
    exercises: routine.exercises.map(row => ({ ...row, note: '', activeSeconds: 0, energyReferenceId: null,
      sets: row.sets.map(set => ({ id: set.id, kind: set.kind, reps: set.reps, weightKg: set.weightKg, durationSeconds: set.durationSeconds, restSeconds: set.restSeconds, completed: false,
        ...(set.load ? { load: { ...set.load, source: set.weightKg === null ? set.load.source : 'coach_estimate', historySessionId: null,
          guidance: 'Planned setting. Review the weight and equipment before completing a set.' } } : {}) })) })),
  };
  return parseWatchPlan(watchJson(plan));
}
/** Only the prepared session may return. The watch cannot add source links, health data or load authority. */
export function parseWatchResult(raw: string, plan: WatchPlan, now = Date.now()): WatchResult {
  const v = decode(raw);
  if (!exact(v, ['schemaVersion', 'kind', 'pairingId', 'ownerId', 'sessionId', 'startedAtMs', 'finishedAtMs', 'activeMs', 'exercises']) || v.kind !== 'result'
    || v.ownerId !== plan.ownerId || v.pairingId !== plan.pairingId || v.sessionId !== plan.sessionId
    || !integer(v.startedAtMs, Date.UTC(2020, 0, 1), now + 300_000) || !integer(v.finishedAtMs, v.startedAtMs, now + 300_000)
    || v.finishedAtMs - v.startedAtMs > 30 * 86_400_000 || !integer(v.activeMs, 1000, Math.min(WATCH_MAX_ACTIVE_MS, v.finishedAtMs - v.startedAtMs))
    || !validateWorkoutExercises(v.exercises) || v.exercises.length !== plan.exercises.length) throw new Error('The completed workout does not match the prepared watch session.');
  let completed = 0, movement = 0;
  v.exercises.forEach((row, i) => {
    const target = plan.exercises[i];
    for (const field of ['id', 'exerciseId', 'catalogVersion', 'name', 'trainingMode', 'note', 'energyReferenceId'] as const) {
      if (row[field] !== target[field]) throw new Error('A watch movement identity changed. Keep the original workout and reconnect.');
    }
    if (row.sets.length !== target.sets.length) throw new Error('The watch set list changed.');
    movement += row.activeSeconds;
    row.sets.forEach((set, j) => {
      const prescribed = target.sets[j];
      if (set.id !== prescribed.id || set.kind !== prescribed.kind || set.restSeconds !== prescribed.restSeconds || (set.reps === null) !== (prescribed.reps === null)
        || set.feedback != null || (set.load != null && (set.weightKg !== prescribed.weightKg || watchCanonical(set.load) !== watchCanonical(prescribed.load)))) throw new Error('A watch set contains unsupported changes.');
      if (set.completed) completed++;
    });
  });
  if (!completed || movement > Math.floor(v.activeMs / 1000)) throw new Error('Check the completed sets and recorded workout time.');
  return v as WatchResult;
}
export function watchAck(plan: WatchPlan): WatchAck {
  return { schemaVersion: 1, kind: 'ack', pairingId: plan.pairingId, ownerId: plan.ownerId, sessionId: plan.sessionId };
}
