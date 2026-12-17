import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { privateDeviceStorage } from './private-device-storage';
import { migratePrivateItem } from './sensitive-storage';
import * as Crypto from 'expo-crypto';
import { useSession } from './session';
import { advanceWorkout, applyWorkoutFeedback, confirmWorkoutLoadAdjustment, workoutFeedbackInput, workoutSetSnapshot, createWorkout, decodeWorkoutDraft, type WorkoutLoadAdjustment, type WorkoutSessionDraft, type WorkoutPlanSource } from './workout-engine';
import { finishWorkout, loadWorkoutHistory, saveWorkoutFeedback, WorkoutSaveError } from './workouts-api';
import { validateWorkoutFeedbackInput, type WorkoutFeedback, type WorkoutFeedbackInput } from '../../../shared/workout-feedback';
import { flushAnalytics } from './product-analytics';
import type { FinishedWorkoutSession, WorkoutRoutine } from '../../../shared/workout';
import { errorText } from '../components/ui';
import { useProfile } from './profile';
import { answersFromProfile } from './onboarding-profile';
import { mergeWorkoutHistory, withAutomaticEnergyReferences, workoutBodyDefaults } from './workout-defaults';
import { healthPrivacy } from '../../../shared/health-privacy';

export type WorkoutPreparation = { routine: WorkoutRoutine; source?: WorkoutPlanSource; startAfterEdit: boolean };
export type PendingWorkoutFeedback = { input: WorkoutFeedbackInput; setSnapshot: string };
const MAX_PENDING_FEEDBACK = 40, MAX_FEEDBACK_CHARS = 64000;
/** Independent of the active draft: discarding a workout never drops an unsent pain report. */
export function decodePendingWorkoutFeedback(raw: string, userId: string): PendingWorkoutFeedback[] {
  if (raw.length > MAX_FEEDBACK_CHARS) throw new Error('Feedback recovery data is too large.');
  const value = JSON.parse(raw);
  if (!value || value.schemaVersion !== 1 || value.userId !== userId || !Array.isArray(value.entries) || value.entries.length > MAX_PENDING_FEEDBACK ||
    value.entries.some((entry: PendingWorkoutFeedback) => !entry || !validateWorkoutFeedbackInput(entry.input) || typeof entry.setSnapshot !== 'string' || entry.setSnapshot.length > 4000) ||
    new Set(value.entries.map((entry: PendingWorkoutFeedback) => entry.input.eventId)).size !== value.entries.length) throw new Error('Feedback recovery data is invalid.');
  return value.entries;
}
type WorkoutContextValue = {
  draft: WorkoutSessionDraft | null; ready: boolean; busy: boolean; error: string; storageError: string;
  preparation: WorkoutPreparation | null; receipt: FinishedWorkoutSession | null;
  loadHistory: FinishedWorkoutSession[];
  healthStorageAllowed: boolean;
  prepare: (input: WorkoutPreparation | null) => void;
  begin: (routine: WorkoutRoutine, source?: WorkoutPreparation['source']) => Promise<void>;
  update: (fn: (draft: WorkoutSessionDraft, now: number) => WorkoutSessionDraft) => boolean;
  pendingFeedback: PendingWorkoutFeedback[]; feedbackReady: boolean; feedbackBusy: boolean; feedbackError: string;
  submitFeedback: (exerciseRowId: string, setId: string, feedback: WorkoutFeedback) => Promise<boolean>;
  retryFeedback: (eventId: string) => Promise<boolean>;
  confirmLoadAdjustment: (proposal: WorkoutLoadAdjustment) => boolean;
  discard: () => Promise<void>; save: () => Promise<void>; clearError: () => void;
};
const Context = createContext<WorkoutContextValue | null>(null);
const deviceQueues = new Map<string, Promise<void>>();
const retiredAccounts = new Set<string>();
const retirementListeners = new Map<string, Set<() => void>>();
function queueDevice<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const task = (deviceQueues.get(key) ?? Promise.resolve()).catch(() => {}).then(operation);
  deviceQueues.set(key, task.then(() => {}, () => {})); return task;
}
async function removeRecovery(key: string) {
  // Both attempts run even if either store is unavailable; cleanup remains retryable.
  const results = await Promise.allSettled([privateDeviceStorage.removeItem(key + '.secure.v1'), AsyncStorage.removeItem(key)]);
  if (results.some(result => result.status === 'rejected')) throw new Error('DEVICE_CLEANUP_PENDING');
}
async function writeRecovery(key: string, payload: string) {
  await privateDeviceStorage.setItem(key + '.secure.v1', payload);
  await AsyncStorage.removeItem(key);
}
/** Stops checkpoints before clearing the final queued recovery write for this owner. */
export async function clearWorkoutForDeletedAccount(userId: string) {
  retiredAccounts.add(userId);
  retirementListeners.get(userId)?.forEach(notify => notify());
  await Promise.all([`form.workout.draft.v1.${userId}`, `form.workout.feedback.v1.${userId}`].map(async key => {
    await queueDevice(key, () => removeRecovery(key));
  }));
}
export function useWorkout() { const value = useContext(Context); if (!value) throw new Error('Workout provider is missing.'); return value; }
/** For presentational screens that can also run outside the provider; null there. */
export function useOptionalWorkout() { return useContext(Context); }

export function WorkoutProvider({ children }: { children: React.ReactNode }) {
  const { session } = useSession(); const userId = session?.user.id ?? '';
  return <AccountWorkoutProvider key={userId} userId={userId}>{children}</AccountWorkoutProvider>;
}
function AccountWorkoutProvider({ children, userId }: { children: React.ReactNode; userId: string }) {
  const { profile: savedProfile } = useProfile();
  const healthStorageAllowed = savedProfile?.user_id === userId && healthPrivacy(savedProfile).healthStorage;
  const recentHistory = useRef<FinishedWorkoutSession[]>([]);
  const [loadHistory, setLoadHistory] = useState<FinishedWorkoutSession[]>([]);
  const key = `form.workout.draft.v1.${userId}`;
  const feedbackKey = `form.workout.feedback.v1.${userId}`;
  const feedbackQueue = useRef<PendingWorkoutFeedback[]>([]), feedbackSending = useRef(false);
  const reportedPain = useRef(new Set<string>());
  const [pendingFeedback, setPendingFeedback] = useState<PendingWorkoutFeedback[]>([]);
  const [feedbackReady, setFeedbackReady] = useState(false), [feedbackBusy, setFeedbackBusy] = useState(false), [feedbackError, setFeedbackError] = useState('');
  const current = useRef<WorkoutSessionDraft | null>(null);
  const [stored, setStored] = useState<WorkoutSessionDraft | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const [ready, setReady] = useState(false); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [storageError, setStorageError] = useState('');
  const [preparation, prepare] = useState<WorkoutPreparation | null>(null);
  const [receipt, setReceipt] = useState<FinishedWorkoutSession | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve()); const mounted = useRef(true); const operating = useRef(false);
  const write = useCallback((value: WorkoutSessionDraft | null): Promise<void> => {
    if (retiredAccounts.has(userId)) return Promise.resolve();
    const payload = value ? JSON.stringify(value) : null;
    const task = queueDevice(key, async () => { if (!retiredAccounts.has(userId)) await (payload === null ? removeRecovery(key) : writeRecovery(key, payload)); });
    queue.current = task;
    return task.then(() => { if (mounted.current) setStorageError(''); }).catch(reason => {
      if (mounted.current) setStorageError('This workout could not be backed up on this device. Keep this screen open and try saving again.');
      throw reason;
    });
  }, [key, userId]);
  const commit = useCallback((value: WorkoutSessionDraft | null) => { if (value && retiredAccounts.has(userId)) return; current.current = value; setStored(value); setClock(Date.now()); }, [userId]);
  const writeFeedback = useCallback(async (entries: PendingWorkoutFeedback[]) => {
    const payload = JSON.stringify({ schemaVersion: 1, userId, entries });
    if (entries.length > MAX_PENDING_FEEDBACK || payload.length > MAX_FEEDBACK_CHARS) throw new Error('Sync pending feedback before recording more.');
    await queueDevice(feedbackKey, async () => { if (!retiredAccounts.has(userId)) await (entries.length ? writeRecovery(feedbackKey, payload) : removeRecovery(feedbackKey)); });
  }, [feedbackKey, userId]);
  useEffect(() => {
    const retire = () => { current.current = null; recentHistory.current = []; feedbackQueue.current = []; setPendingFeedback([]); setFeedbackError(''); setFeedbackReady(false); setLoadHistory([]); setStored(null); prepare(null); setReceipt(null); setError(''); setStorageError(''); };
    const listeners = retirementListeners.get(userId) ?? new Set(); listeners.add(retire); retirementListeners.set(userId, listeners);
    if (retiredAccounts.has(userId)) retire();
    return () => { listeners.delete(retire); if (!listeners.size) retirementListeners.delete(userId); };
  }, [userId]);
  useEffect(() => {
    let active = true;
    void queueDevice(feedbackKey, async () => retiredAccounts.has(userId) || !userId ? null : migratePrivateItem(feedbackKey, privateDeviceStorage, AsyncStorage, raw => decodePendingWorkoutFeedback(raw, userId))).then(raw => {
      if (!active || retiredAccounts.has(userId)) return;
      const entries = raw ? decodePendingWorkoutFeedback(raw, userId) : [];
      feedbackQueue.current = entries; setPendingFeedback(entries); setFeedbackReady(true);
    }).catch(() => { if (active) setFeedbackError('Saved feedback could not be restored. Reopen this screen to retry; the recovery copy has been kept.'); });
    return () => { active = false; };
  }, [feedbackKey, userId]);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void loadWorkoutHistory().then(rows => { if (active && !retiredAccounts.has(userId)) { recentHistory.current = mergeWorkoutHistory(userId, recentHistory.current, rows); setLoadHistory(recentHistory.current); } }).catch(() => {});
    return () => { active = false; };
  }, [userId]);
  useEffect(() => {
    let active = true;
    mounted.current = true;
    void queueDevice(key, async () => retiredAccounts.has(userId) || !userId ? null : migratePrivateItem(key, privateDeviceStorage, AsyncStorage, raw => decodeWorkoutDraft(raw, userId))).then(raw => {
      if (!active || retiredAccounts.has(userId)) return;
      if (raw) { const restored = decodeWorkoutDraft(raw, userId); commit(advanceWorkout(restored, Date.now())); }
      setReady(true);
    }).catch(() => { if (active) { setStorageError('The saved workout could not be restored. Retry reopening, or discard the device draft to start again.'); setReady(true); } });
    return () => { active = false; mounted.current = false; };
  }, [commit, key, userId]);
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000);
    const checkpoint = () => { if (!current.current || operating.current) return; const value = advanceWorkout(current.current, Date.now()); commit(value); void write(value).catch(() => {}); };
    const backup = setInterval(checkpoint, 15000);
    const subscription = AppState.addEventListener('change', () => { checkpoint(); setClock(Date.now()); });
    return () => { clearInterval(timer); clearInterval(backup); subscription.remove(); };
  }, [commit, write]);
  const update = useCallback((fn: (draft: WorkoutSessionDraft, now: number) => WorkoutSessionDraft) => {
    if (!current.current || current.current.submissionPending || operating.current || !ready || !mounted.current || retiredAccounts.has(userId)) return false;
    try { const value = fn(current.current, Date.now()); if (value === current.current) return false;
      if (!healthStorageAllowed && ((value.bodyMassKg !== current.current.bodyMassKg && value.bodyMassKg !== null) || (!current.current.energyReferenceConfirmed && value.energyReferenceConfirmed))) throw new Error('Enable optional health storage in Privacy before entering body details. You can train without them.');
      commit(value); setError(''); void write(value).catch(() => {}); return true; }
    catch (reason) { setError(errorText(reason)); return false; }
  }, [commit, ready, write, userId, healthStorageAllowed]);
  const confirmLoadAdjustment = useCallback((proposal: WorkoutLoadAdjustment) => update((draft, now) => {
    if (!feedbackReady) throw new Error('Wait for saved feedback to load before adjusting a weight.');
    if (reportedPain.current.has(proposal.sessionId + ':' + proposal.exerciseRowId) || feedbackQueue.current.some(row => row.input.sessionId === proposal.sessionId && row.input.exerciseRowId === proposal.exerciseRowId && row.input.feedback === 'pain')) throw new Error('Pain was reported for this movement. Stop this movement; a weight adjustment is unavailable.');
    return confirmWorkoutLoadAdjustment(draft, proposal, now);
  }), [feedbackReady, update]);
  const retryFeedback = useCallback(async (eventId: string): Promise<boolean> => {
    const entry = feedbackQueue.current.find(row => row.input.eventId === eventId);
    if (!entry || !feedbackReady || feedbackSending.current || !mounted.current || retiredAccounts.has(userId)) return false;
    feedbackSending.current = true; setFeedbackBusy(true); setFeedbackError(''); let saved = false, backedUp = false;
    try {
      await writeFeedback(feedbackQueue.current); backedUp = true;
      if (!mounted.current || retiredAccounts.has(userId)) return false;
      await saveWorkoutFeedback(entry.input, userId); saved = true;
      if (!mounted.current || retiredAccounts.has(userId)) return false;
      void flushAnalytics(userId).catch(() => {});
      if (current.current && !operating.current) {
        const next = applyWorkoutFeedback(current.current, entry.input, entry.setSnapshot);
        if (next !== current.current) { commit(next); void write(next).catch(() => {}); }
      }
      const remaining = feedbackQueue.current.filter(row => row.input.eventId !== eventId);
      await writeFeedback(remaining);
      if (!mounted.current || retiredAccounts.has(userId)) return false;
      feedbackQueue.current = remaining; setPendingFeedback(remaining); return true;
    } catch {
      if (mounted.current && !retiredAccounts.has(userId)) setFeedbackError(saved ? 'Feedback saved. Retry to safely clear its device recovery copy.' : backedUp ? 'Feedback is waiting to sync. Retry the same feedback; future plans do not yet have a confirmed record.' : 'Feedback could not be backed up or sent. Keep this screen open and retry before leaving.');
      return saved;
    } finally { feedbackSending.current = false; if (mounted.current) setFeedbackBusy(false); }
  }, [commit, feedbackReady, userId, write, writeFeedback]);
  const submitFeedback = useCallback(async (exerciseRowId: string, setId: string, feedback: WorkoutFeedback): Promise<boolean> => {
    if (!current.current || !ready || !feedbackReady || feedbackSending.current || operating.current || !mounted.current || retiredAccounts.has(userId)) return false;
    try {
      if (feedback === 'pain') reportedPain.current.add(current.current.id + ':' + exerciseRowId);
      const pending = feedbackQueue.current.find(row => row.input.sessionId === current.current!.id && row.input.exerciseRowId === exerciseRowId && row.input.setId === setId);
      if (pending) { if (pending.input.feedback !== feedback) throw new Error('Retry the waiting feedback before choosing another response.'); return await retryFeedback(pending.input.eventId); }
      if (feedbackQueue.current.length >= MAX_PENDING_FEEDBACK) throw new Error('Sync pending feedback before recording more.');
      const input = workoutFeedbackInput(current.current, exerciseRowId, setId, feedback, Crypto.randomUUID());
      const set = current.current.exercises.find(row => row.id === exerciseRowId)!.sets.find(row => row.id === setId)!;
      const entries = [...feedbackQueue.current, { input, setSnapshot: workoutSetSnapshot(set) }];
      if (JSON.stringify({ schemaVersion: 1, userId, entries }).length > MAX_FEEDBACK_CHARS) throw new Error('Sync pending feedback before recording more.');
      feedbackQueue.current = entries; setPendingFeedback(entries);
      return await retryFeedback(input.eventId);
    } catch (reason) { setFeedbackError(errorText(reason)); return false; }
  }, [feedbackReady, ready, retryFeedback, userId]);
  const begin = useCallback(async (routine: WorkoutRoutine, source?: WorkoutPreparation['source']) => {
    if (!ready || operating.current || retiredAccounts.has(userId)) return;
    if (current.current || storageError) throw new Error('Resume or discard your current device workout before starting another.');
    // Reuse owned context already loaded by the app; starting a timer never waits on the network.
    operating.current = true; setBusy(true);
    try {
      const profile = savedProfile?.user_id === userId ? savedProfile : null;
      const prepared = withAutomaticEnergyReferences(routine);
      const safeSource = source?.planItemMap && preparation ? { ...source, planItemMap: Object.fromEntries(Object.entries(source.planItemMap).filter(([id]) => {
        const before = preparation.routine.exercises.find(row => row.id === id), after = prepared.exercises.find(row => row.id === id);
        return before && after && before.exerciseId === after.exerciseId && before.catalogVersion === after.catalogVersion && (after.exerciseId !== null || before.name === after.name);
      })) } : source;
      const value = { ...createWorkout(prepared, Crypto.randomUUID(), userId, Date.now(), safeSource), ...(healthStorageAllowed ? workoutBodyDefaults(answersFromProfile(profile)) : { bodyMassKg: null, energyReferenceConfirmed: false }) };
      // Save the initial anchor before exposing a running workout.
      await write(value); if (mounted.current && !retiredAccounts.has(userId)) { reportedPain.current.clear(); commit(value); prepare(null); setReceipt(null); setError(''); }
    }
    finally { operating.current = false; if (mounted.current) setBusy(false); }
  }, [commit, preparation, ready, savedProfile, storageError, userId, write, healthStorageAllowed]);
  const discard = useCallback(async () => {
    if (operating.current || current.current?.submissionPending) return; operating.current = true; setBusy(true);
    try { await write(null); if (mounted.current) { commit(null); setError(''); setReceipt(null); } }
    catch (reason) { if (mounted.current) setError(errorText(reason)); }
    finally { operating.current = false; if (mounted.current) setBusy(false); }
  }, [commit, write]);
  const save = useCallback(async () => {
    if (!current.current || operating.current) return;
    if (!current.current.submissionPending && !healthStorageAllowed && (current.current.bodyMassKg !== null || current.current.energyReferenceConfirmed)) { setError('Optional health storage is off. Enable it in Privacy, or return to the workout and remove body details before saving.'); return; }
    const snapshot = { ...current.current, submissionPending: true };
    if (snapshot.status !== 'review') return;
    operating.current = true; setBusy(true); setError('');
    try {
      // Freeze the exact UUID and payload for a network-uncertain retry.
      await write(snapshot);
      if (!mounted.current || retiredAccounts.has(userId)) return;
      commit(snapshot);
      const result = await finishWorkout(snapshot);
      if (!mounted.current || retiredAccounts.has(userId)) return;
      void flushAnalytics(userId).catch(() => {});
      recentHistory.current = mergeWorkoutHistory(userId, [result], recentHistory.current);
      setLoadHistory(recentHistory.current);
      setReceipt(result); commit(null); prepare(null);
      try { await write(null); } catch { setStorageError('Workout saved to your account; the device recovery copy could not be cleared. Reopening and saving it again will not duplicate it.'); }
    } catch (reason) { if (mounted.current) {
      if (reason instanceof WorkoutSaveError && reason.definitive) { const retryable = { ...snapshot, submissionPending: false }; commit(retryable); void write(retryable).catch(() => {}); }
      setError(errorText(reason));
    } }
    finally { operating.current = false; if (mounted.current) setBusy(false); }
  }, [commit, userId, write, healthStorageAllowed]);
  const draft = stored ? advanceWorkout(stored, clock) : null;
  const value = { draft, ready, busy, error, storageError, preparation, receipt, loadHistory, healthStorageAllowed, prepare, begin, update, discard, save, pendingFeedback, feedbackReady, feedbackBusy, feedbackError, submitFeedback, retryFeedback, confirmLoadAdjustment, clearError: () => setError('') };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
