import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Message, Page, errorText } from '../components/ui';
import { useSession } from '../lib/session';
import { useAppTheme } from '../theme';
import { loadRoutines } from '../lib/workouts-api';
import { loadDescription } from '../lib/workout-load-presentation';
import { validateWorkoutExercises, type WorkoutExercise, type WorkoutRoutine } from '../../../shared/workout';
import { useWorkout } from '../lib/workout-context';
import type { WatchResult } from '../../../shared/watch';
import { getWatchNativeState, setWatchActiveOwner, subscribeWatchMessages, subscribeWatchStatus, type WatchNativeState } from '../lib/watch-native';
import { disconnectWatch, dispatchRoutineToWatch, loadWatchState, retryWatchDispatch, reviewWatchResult, saveWatchResult, type WatchPhoneState } from '../lib/watch-sync';

type ReviewedResult = Awaited<ReturnType<typeof reviewWatchResult>> & { raw: string; exercises: WorkoutExercise[] };
const unavailable: WatchNativeState = { supported: false, activated: false, reachable: false, paired: false, bindingPairingId: null, pendingResults: [] };

export default function WatchScreen() {
  const { session, ready } = useSession();
  const { styles } = useAppTheme();
  if (!ready || !session) return <SafeAreaView style={styles.safe}><Page><Message text="Sign in to manage your watch workouts."/></Page></SafeAreaView>;
  return <WatchOwnerScreen key={session.user.id} ownerId={session.user.id}/>;
}

function WatchOwnerScreen({ ownerId }: { ownerId: string }) {
  const { colors, styles } = useAppTheme();
  const { preparation, draft, prepare } = useWorkout();
  const currentPreparation = useRef(preparation);
  useEffect(() => { currentPreparation.current = preparation; }, [preparation]);
  const [showSaved, setShowSaved] = useState(false);
  const [nativeState, setNativeState] = useState<WatchNativeState>(unavailable);
  const [phoneState, setPhoneState] = useState<WatchPhoneState | null>(null);
  const [routines, setRoutines] = useState<WorkoutRoutine[]>([]);
  const [reviewed, setReviewed] = useState<ReviewedResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const generation = useRef(0);
  const mounted = useRef(true);
  const pending = useRef(false);
  const consumeSentPreparation = useCallback((state: WatchPhoneState) => {
    // A lost native send can still have durably reserved this exact session for the watch.
    // Consume only its matching preparation; a different newly opened plan stays untouched.
    if (state.dispatch?.preparationId && state.dispatch.preparationId === currentPreparation.current?.routine.id) prepare(null);
  }, [prepare]);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; generation.current += 1; }; }, []);
  const reload = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setError('');
    try {
      // Wait for account retirement before inspecting the native inbox, including direct links.
      await setWatchActiveOwner(ownerId);
      const results = await Promise.allSettled([getWatchNativeState(), loadWatchState(ownerId), loadRoutines()]);
      if (!mounted.current || request !== generation.current) return;
      const [connection, phone, templates] = results;
      if (connection.status === 'fulfilled') setNativeState(connection.value);
      if (phone.status === 'fulfilled') { setPhoneState(phone.value); consumeSentPreparation(phone.value); }
      if (templates.status === 'fulfilled') setRoutines(templates.value);
      const failed = results.filter(result => result.status === 'rejected');
      if (failed.length) setError(failed.map(result => result.status === 'rejected' ? errorText(result.reason) : '').join(' '));
    } catch (reason) {
      if (mounted.current && request === generation.current) { setNativeState(unavailable); setPhoneState(null); setError(errorText(reason)); }
    } finally { if (mounted.current && request === generation.current) setLoading(false); }
  }, [ownerId, consumeSentPreparation]);

  useFocusEffect(useCallback(() => {
    void reload();
    const stopMessages = subscribeWatchMessages(() => { if (!pending.current) void reload(); });
    const stopStatus = subscribeWatchStatus(state => { if (mounted.current) setNativeState(state); });
    return () => { stopMessages(); stopStatus(); generation.current += 1; };
  }, [reload]));

  async function act(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true); setError(''); setNotice('');
    try { await action(); }
    catch (reason) { if (mounted.current) setError(errorText(reason)); }
    finally {
      // A failed send/save can still have persisted a plan or cloud receipt. Show that state for retry.
      if (mounted.current) {
        const [connection, phone] = await Promise.allSettled([getWatchNativeState(), loadWatchState(ownerId)]);
        if (mounted.current) {
          if (connection.status === 'fulfilled') setNativeState(connection.value);
          if (phone.status === 'fulfilled') { setPhoneState(phone.value); consumeSentPreparation(phone.value); }
        }
      }
      pending.current = false; if (mounted.current) setBusy(false);
    }
  }
  const disabled = busy || loading;
  const pairingInactive = nativeState.supported && !!phoneState?.pairingId && nativeState.bindingPairingId !== phoneState.pairingId;
  const canSend = nativeState.supported && nativeState.activated && nativeState.paired && !!phoneState && !phoneState.dispatch && !pairingInactive && !draft;
  const current = preparation?.routine.user_id === ownerId ? preparation : null;
  const currentReady = !!current?.routine.title.trim() && validateWorkoutExercises(current.routine.exercises, { routine: true });
  const watchName = Platform.OS === 'ios' ? 'Apple Watch' : 'Wear OS';
  const status = !nativeState.supported ? 'Watch connection unavailable' : !nativeState.activated ? 'Starting connection' : nativeState.reachable ? 'Watch reachable' : 'Waiting for your watch';

  return <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.safe}><Page>
    <Button secondary title="Back to settings" onPress={() => router.navigate({ pathname: '/preferences', params: { category: 'health' } })}/>
    <Text accessibilityRole="header" style={styles.title}>Training, on your wrist.</Text>
    <Text style={styles.body}>Train on {watchName}. Review and save here.</Text>
    <Card>
      <Text accessibilityRole="header" style={styles.label}>{status}</Text>
      <Text style={styles.footnote}>{Platform.OS === 'web' ? 'Watch pairing needs a native iPhone or Android build. Device Studio cannot connect to a watch.' : !nativeState.supported ? 'Install a Forme build with watch support, then open Forme on your paired watch.' : nativeState.reachable ? 'The connection is available. A queued transfer still needs to reach the watch.' : 'Keep the devices paired. Saved results remain on the watch while disconnected.'}</Text>
      {nativeState.error && <Message text={nativeState.error} error/>}
      <Button secondary title={loading ? 'Refreshing…' : 'Refresh connection'} disabled={disabled} onPress={() => void reload()}/>
    </Card>
    {loading && <ActivityIndicator color={colors.accent} accessibilityLabel="Loading watch connection"/>}
    <Message text={error} error/><Message text={notice}/>
    {pairingInactive && <Card>
      <Text style={styles.label}>Pairing needs reconnecting</Text>
      <Text style={styles.body}>This phone still holds the previous session, but its watch pairing is no longer active. Signing out or switching accounts ends a pairing.</Text>
      <Text style={styles.footnote}>Reset this pairing below before sending another workout. Unsaved work will not be uploaded.</Text>
    </Card>}

    {reviewed ? <Card>
      <Text accessibilityRole="header" style={styles.title}>Review your workout</Text>
      <Text style={styles.label}>{reviewed.title}</Text>
      <Text style={styles.body}>{reviewed.completedSets} completed sets · {Math.floor(reviewed.activeSeconds / 60)} min {reviewed.activeSeconds % 60} sec</Text>
      {reviewed.exercises.map(exercise => <View key={exercise.id} style={{ gap: 6, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line }}>
        <Text style={styles.label}>{exercise.name}</Text>
        {exercise.sets.filter(set => set.completed).map((set, index) => <Text key={set.id} style={styles.body}>
          {index + 1}. {set.kind === 'warmup' ? 'Warm-up · ' : ''}{set.reps !== null ? `${set.reps} reps · ${loadDescription(set.weightKg, set.load)}` : `${set.durationSeconds} sec`}
        </Text>)}
        {!exercise.sets.some(set => set.completed) && <Text style={styles.footnote}>No completed sets</Text>}
      </View>)}
      <Text style={styles.footnote}>Only your confirmed sets count. Rest is included in session time. Live heart rate stays on the watch and is not sent to your account or AI.</Text>
      <Button title={phoneState?.savedSessionId === reviewed.sessionId ? busy ? 'Confirming…' : 'Retry watch confirmation' : busy ? 'Saving…' : 'Save workout to Forme'} disabled={disabled || pairingInactive} onPress={() => void act(async () => {
        const result = await saveWatchResult(ownerId, reviewed.raw);
        if (!mounted.current) return;
        setPhoneState(result); setReviewed(null); setNotice(result.planProgressSync === 'source_changed' ? 'Workout saved. Your plan changed, so its new checklist stays unchanged.' : result.planProgressSync === 'updated' ? 'Workout saved. Today reflects your completed sets.' : 'Workout saved to Journal. Watch confirmation queued.');
        const connection = await getWatchNativeState();
        if (mounted.current) setNativeState(connection);
      })}/>
      <Button secondary title="Back without saving" disabled={busy} onPress={() => setReviewed(null)}/>
    </Card> : nativeState.pendingResults.length > 0 && <View style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={styles.title}>Ready to review</Text>
      {nativeState.pendingResults.map((raw, index) => <Button key={index} title={`Review completed workout${nativeState.pendingResults.length > 1 ? ` ${index + 1}` : ''}`} disabled={disabled} onPress={() => void act(async () => {
        const result = await reviewWatchResult(ownerId, raw);
        // reviewWatchResult has validated this exact JSON against the frozen prepared session.
        if (mounted.current) setReviewed({ ...result, raw, exercises: (JSON.parse(raw) as WatchResult).exercises });
      })}/>)}
    </View>}

    {phoneState?.dispatch ? <Card>
      <Text accessibilityRole="header" style={styles.label}>{phoneState.dispatch.title}</Text>
      <Text style={styles.body}>{phoneState.savedSessionId ? 'Saved to Forme' : pairingInactive ? 'Previous watch session' : 'Prepared for wrist training'}</Text>
      <Text style={styles.footnote}>{phoneState.savedSessionId ? 'Your cloud record is saved. Retry the confirmation so the watch can clear its pending result.' : 'Check the watch before starting. This session belongs to the watch until you save its result or disconnect. Resending keeps the same session.'}</Text>
      <Button secondary title={phoneState.savedSessionId ? 'Retry watch confirmation' : 'Resend same workout'} disabled={disabled || !nativeState.supported || pairingInactive} onPress={() => void act(async () => {
        const result = await retryWatchDispatch(ownerId);
        if (mounted.current) { setPhoneState(result); setNotice(phoneState.savedSessionId ? 'Watch confirmation queued.' : 'The same workout is queued for the watch.'); }
      })}/>
    </Card> : !reviewed && <View style={{ gap: 16 }}>
      {draft ? <Card><Text style={styles.label}>A phone workout is in progress</Text><Button secondary title="Resume phone workout" onPress={() => router.navigate('/workout')}/></Card> : current ? <Card>
        <Text accessibilityRole="header" style={styles.label}>{current.routine.title}</Text>
        <Text style={styles.footnote}>{current.routine.exercises.length} movements · {current.routine.exercises.reduce((sum, row) => sum + row.sets.length, 0)} sets</Text>
        {currentReady ? <Button title="Send this workout to watch" disabled={disabled || !canSend} onPress={() => void act(async () => {
          const result = await dispatchRoutineToWatch(ownerId, current.routine, current.source);
          if (mounted.current) { setPhoneState(result); consumeSentPreparation(result); setNotice('Workout queued. Open Forme on your watch to start.'); }
        })}/> : <Button title="Finish session setup" secondary onPress={() => router.navigate('/workout')}/>}
        <Button title="Review on phone" secondary disabled={busy} onPress={() => router.navigate('/workout')}/>
      </Card> : <Card><Text style={styles.label}>Your next workout</Text><Text style={styles.footnote}>Open a workout in Train, then choose Send to watch.</Text><Button title="Open training" secondary onPress={() => router.navigate('/train')}/></Card>}
      {routines.length > 0 && <Card><Button title={showSaved ? 'Hide saved workouts' : 'Previously saved workouts'} secondary onPress={() => setShowSaved(value => !value)}/>
      {showSaved && routines.map(routine => <View key={routine.id} style={{ gap: 8, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.line }}>
        <Text style={styles.label}>{routine.title}</Text>
        <Text style={styles.footnote}>{routine.exercises.length} movements · {routine.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0)} sets</Text>
        <Button title="Send to watch" disabled={disabled || !canSend} onPress={() => void act(async () => {
          const result = await dispatchRoutineToWatch(ownerId, routine);
          if (mounted.current) { setPhoneState(result); setNotice('Workout queued. Open Forme on the watch to start.'); }
        })}/>
      </View>)}</Card>}
    </View>}

    {phoneState?.pairingId && <View style={{ gap: 12, paddingTop: 20 }}>
      <Text style={styles.footnote}>Disconnecting stops this pairing and removes its phone inbox. An unsaved workout will not be uploaded. Switching accounts also disconnects the old pairing.</Text>
      {confirmDisconnect && <Message text={pairingInactive ? 'Reset the previous pairing and remove its local session? An unsaved workout will not be uploaded.' : 'Save any completed workout first. Disconnect this watch pairing?'}/>}
      <Button secondary title={confirmDisconnect ? 'Confirm disconnect' : pairingInactive ? 'Reset watch pairing' : 'Disconnect watch'} disabled={disabled} onPress={() => {
        if (!confirmDisconnect) { setConfirmDisconnect(true); return; }
        void act(async () => {
          await disconnectWatch(ownerId);
          if (!mounted.current) return;
          const [state, connection] = await Promise.all([loadWatchState(ownerId), getWatchNativeState()]);
          if (!mounted.current) return;
          setPhoneState(state); setNativeState(connection); setReviewed(null); setConfirmDisconnect(false); setNotice('Watch pairing disconnected.');
        });
      }}/>
      {confirmDisconnect && <Button secondary title="Keep pairing" disabled={busy} onPress={() => setConfirmDisconnect(false)}/>}
    </View>}
  </Page></SafeAreaView>;
}
