import { makeWatchPlan, parseWatchPlan, parseWatchResult, watchAck, watchCanonical, watchJson, watchUuid, type WatchPlan } from '../../../shared/watch';
import type { FinishedWorkoutSession, WorkoutRoutine } from '../../../shared/workout';
import type { WorkoutPlanSource, WorkoutSessionDraft } from './workout-engine';

type WatchPlanSource = Required<WorkoutPlanSource>;
export type WatchDispatch = { plan: WatchPlan; createdAt: number; routineId: string | null; routineVersion: number | null; resultJson: string | null; saved: boolean; ackQueued?: boolean;
  /** Phone-only trusted provenance. Never accepted from a watch message. */
  planSource?: WatchPlanSource; preparationId?: string; planProgressSync?: FinishedWorkoutSession['plan_progress_sync'];
};
export type WatchPhoneRecord = { version: 1; ownerId: string; pairingId: string; dispatch: WatchDispatch | null; revoking?: boolean };
export type WatchPhoneState = { pairingId: string | null; dispatch: { sessionId: string; title: string; preparationId?: string } | null; savedSessionId: string | null; planProgressSync?: FinishedWorkoutSession['plan_progress_sync'] };

/** Fail closed on damaged source links; never downgrade an uncertain linked save. */
function planSourceSnapshot(source: WorkoutPlanSource, rows: WatchPlan['exercises']): WatchPlanSource {
  const invalid = () => new Error('The prepared plan links could not be verified. Reopen this workout from Train.');
  if (!source || typeof source !== 'object' || Array.isArray(source) || Object.keys(source).some(key => !['planId', 'planVersion', 'planItemMap', 'localDate'].includes(key))
    || !watchUuid(source.planId) || !Number.isSafeInteger(source.planVersion) || source.planVersion < 1
    || typeof source.localDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(source.localDate) || source.localDate < '1900-01-01' || source.localDate > '2100-12-31'
    || !Number.isFinite(Date.parse(`${source.localDate}T12:00:00Z`)) || new Date(`${source.localDate}T12:00:00Z`).toISOString().slice(0, 10) !== source.localDate
    || !source.planItemMap || typeof source.planItemMap !== 'object' || Array.isArray(source.planItemMap)) throw invalid();
  const entries = Object.entries(source.planItemMap);
  if (entries.length < 1 || entries.length > 30 || new Set(entries.map(([, index]) => index)).size !== entries.length
    || entries.some(([id, index]) => !rows.some(row => row.id === id) || !Number.isInteger(index) || index < 0 || index >= 30)) throw invalid();
  return { planId: source.planId, planVersion: source.planVersion, localDate: source.localDate, planItemMap: Object.fromEntries(entries) };
}
type Dependencies = {
  read(owner: string): Promise<WatchPhoneRecord | null>; write(owner: string, record: WatchPhoneRecord | null): Promise<void>;
  assertOwner(owner: string): Promise<void>;
  uuid(): string; now(): number;
  sendPlan(json: string): Promise<void>; sendAck(json: string): Promise<void>; revoke(json: string): Promise<void>; clearResult(id: string): Promise<void>;
  finish(draft: WorkoutSessionDraft): Promise<FinishedWorkoutSession>;
};
const view = (r: WatchPhoneRecord | null): WatchPhoneState => ({ pairingId: r?.pairingId ?? null,
  dispatch: r?.dispatch && !r.dispatch.ackQueued ? { sessionId: r.dispatch.plan.sessionId, title: r.dispatch.plan.title, preparationId: r.dispatch.preparationId } : null,
  savedSessionId: r?.dispatch?.saved ? r.dispatch.plan.sessionId : null, planProgressSync: r?.dispatch?.planProgressSync });

/** One serialized queue covers the physical watch binding, even across account changes. */
export function createWatchSync(deps: Dependencies) {
  let queue: Promise<unknown> = Promise.resolve();
  const retired = new Set<string>();
  const assertOwner = async (owner: string) => {
    if (retired.has(owner)) throw new Error('This account has been removed from this device.');
    await deps.assertOwner(owner);
    if (retired.has(owner)) throw new Error('This account has been removed from this device.');
  };
  const serial = <T>(operation: () => Promise<T>): Promise<T> => {
    const next = queue.catch(() => undefined).then(operation); queue = next; return next;
  };
  const read = async (owner: string) => {
    if (!watchUuid(owner)) throw new Error('Sign in to use a watch.');
    await assertOwner(owner);
    const stored = await deps.read(owner);
    if (stored && (stored.version !== 1 || stored.ownerId !== owner || !watchUuid(stored.pairingId))) throw new Error('The saved watch pairing could not be verified.');
    if (stored?.dispatch) {
      const p = parseWatchPlan(watchJson(stored.dispatch.plan));
      if (p.ownerId !== owner || p.pairingId !== stored.pairingId || !Number.isSafeInteger(stored.dispatch.createdAt) || typeof stored.dispatch.saved !== 'boolean') throw new Error('The saved watch session could not be verified.');
      if (stored.dispatch.planSource !== undefined) stored.dispatch.planSource = planSourceSnapshot(stored.dispatch.planSource, p.exercises);
    }
    await assertOwner(owner); return stored;
  };
  const prepared = async (owner: string, raw: string) => {
    const stored = await read(owner), dispatch = stored?.dispatch;
    if (!stored || !dispatch || stored.revoking) throw new Error('Reconnect from the account that sent this workout.');
    const result = parseWatchResult(raw, dispatch.plan, deps.now());
    if (result.startedAtMs < dispatch.createdAt - 300_000) throw new Error('The watch clock is earlier than the prepared session. Check the device clocks.');
    if (dispatch.resultJson && watchCanonical(result) !== watchCanonical(parseWatchResult(dispatch.resultJson, dispatch.plan, deps.now()))) throw new Error('This workout is already frozen for saving. Retry the original result.');
    return { stored, dispatch, result };
  };
  return {
    retire: (owner: string) => {
      retired.add(owner);
      return serial(async () => { await deps.write(owner, null); });
    },
    load: (owner: string) => serial(async () => view(await read(owner))),
    dispatch: (owner: string, routine: WorkoutRoutine, source?: WorkoutPlanSource) => {
      // Capture before entering the async queue so later UI edits cannot change an approved dispatch.
      const target = JSON.parse(JSON.stringify(routine)) as WorkoutRoutine;
      const planSource = source === undefined ? undefined : planSourceSnapshot(source, target.exercises);
      return serial(async () => {
        const old = await read(owner);
        if (old?.revoking) throw new Error('Finish disconnecting the previous watch pairing first.');
        if (old?.dispatch && !old.dispatch.ackQueued) throw new Error('Finish or disconnect the current watch session before sending another.');
        const pairingId = old?.pairingId ?? deps.uuid();
        const plan = makeWatchPlan(target, owner, pairingId, deps.uuid());
        const next: WatchPhoneRecord = { version: 1, ownerId: owner, pairingId, dispatch: { plan, createdAt: deps.now(), routineId: target.version > 0 ? target.id : null,
          routineVersion: target.version > 0 ? target.version : null, preparationId: target.id, ...(planSource ? { planSource } : {}), resultJson: null, saved: false } };
        await deps.write(owner, next); await assertOwner(owner);
        await deps.sendPlan(watchJson(plan)); await assertOwner(owner); return view(next);
      });
    },
    retryDispatch: (owner: string) => serial(async () => {
      const r = await read(owner);
      if (!r?.dispatch || r.revoking) throw new Error('There is no prepared workout to resend.');
      if (r.dispatch.saved) {
        await deps.sendAck(watchJson(watchAck(r.dispatch.plan))); await assertOwner(owner);
        r.dispatch.ackQueued = true; await deps.write(owner, r); await assertOwner(owner);
        await deps.clearResult(r.dispatch.plan.sessionId);
      } else await deps.sendPlan(watchJson(r.dispatch.plan));
      await assertOwner(owner); return view(r);
    }),
    review: (owner: string, raw: string) => serial(async () => {
      const { dispatch, result } = await prepared(owner, raw);
      return { sessionId: result.sessionId, title: dispatch.plan.title, completedSets: result.exercises.reduce((n, r) => n + r.sets.filter(s => s.completed).length, 0),
        activeSeconds: Math.floor(result.activeMs / 1000), movementSeconds: result.exercises.reduce((n, r) => n + r.activeSeconds, 0) };
    }),
    save: (owner: string, raw: string) => serial(async () => {
      const { stored, dispatch, result } = await prepared(owner, raw);
      const frozen = { ...dispatch, resultJson: watchJson(result) };
      await deps.write(owner, { ...stored, dispatch: frozen }); await assertOwner(owner);
      if (!frozen.saved) {
        // Only ordinary sets/time are sent. Optional body/energy fields stay absent;
        // the existing server consent contract governs any future sensitive fields.
        await assertOwner(owner);
        const draft: WorkoutSessionDraft = { schemaVersion: 1, id: result.sessionId, userId: owner, title: dispatch.plan.title, note: '',
          routineId: dispatch.routineId, routineVersion: dispatch.routineVersion, planId: dispatch.planSource?.planId ?? null, planVersion: dispatch.planSource?.planVersion ?? null,
          ...(dispatch.planSource ? { planItemMap: { ...dispatch.planSource.planItemMap }, planLocalDate: dispatch.planSource.localDate } : {}),
          startedAt: new Date(result.startedAtMs).toISOString(), finishedAt: new Date(result.finishedAtMs).toISOString(), status: 'review',
          activeMs: result.activeMs, lastTick: result.finishedAtMs, selectedExerciseId: null, bodyMassKg: null, energyReferenceConfirmed: false,
          submissionPending: true, exercises: result.exercises, exerciseActiveMs: Object.fromEntries(result.exercises.map(r => [r.id, r.activeSeconds * 1000])), rest: null };
        const receipt = await deps.finish(draft); await assertOwner(owner);
        // finishWorkout verifies the entire payload/summary. This guard also protects injected adapters.
        if (receipt.id !== result.sessionId || receipt.user_id !== owner || receipt.activity_id !== result.sessionId) throw new Error('Cloud confirmation did not match this workout.');
        frozen.saved = true; frozen.planProgressSync = receipt.plan_progress_sync; await deps.write(owner, { ...stored, dispatch: frozen });
      }
      await assertOwner(owner); await deps.sendAck(watchJson(watchAck(dispatch.plan)));
      await assertOwner(owner); frozen.ackQueued = true;
      await deps.write(owner, { ...stored, dispatch: frozen }); await assertOwner(owner);
      await deps.clearResult(result.sessionId); return view({ ...stored, dispatch: frozen });
    }),
    disconnect: (owner: string) => serial(async () => {
      const stored = await read(owner); if (!stored) return;
      await deps.write(owner, { ...stored, revoking: true }); await assertOwner(owner);
      await deps.revoke(watchJson({ schemaVersion: 1, kind: 'revoke', pairingId: stored.pairingId, ownerId: owner }));
      await assertOwner(owner); await deps.write(owner, null);
    }),
  };
}
