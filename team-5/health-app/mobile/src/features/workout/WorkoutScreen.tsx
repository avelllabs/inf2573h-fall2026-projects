import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Crypto from 'expo-crypto';
import type { WorkoutExercise } from '../../../../shared/workout';
import { summarizeWorkout } from '../../../../shared/workout';
import { useWorkout } from '../../lib/workout-context';
import { addWorkoutSet, advanceWorkout, adjustWorkoutRest, changeWorkoutStatus, removeWorkoutSet, completeWorkoutExercise, selectWorkoutExercise, toggleWorkoutSet, updateWorkoutSet, workoutReadyToFinish } from '../../lib/workout-engine';
import { recordAnalyticsEvent } from '../../lib/product-analytics';
import { RoutineEditor } from '../../components/RoutineEditor';
import { WorkoutPreparation } from '../../components/WorkoutPreparation';
import { WorkoutSessionScreen } from '../../components/WorkoutSessionScreen';
import { Button, Card, Message, errorText } from '../../components/ui';
import { useI18n } from '../../lib/i18n';
import { useAppTheme } from '../../theme';
import { withAutomaticEnergyReferences } from '../../lib/workout-defaults';

export default function WorkoutScreen() {
  const workout = useWorkout(); const { t } = useI18n(); const { styles, colors } = useAppTheme();
  const [editPreparation, setEditPreparation] = useState(false);
  const [libraryError, setLibraryError] = useState('');
  const [removing, setRemoving] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const leave = () => router.canGoBack() ? router.back() : router.replace('/today');
  const active = workout.draft; const summary = active ? summarizeWorkout(active.exercises, active.bodyMassKg, active.energyReferenceConfirmed) : null;
  async function action(task: () => Promise<void>) { if (busy) return; setBusy(true); setLibraryError(''); try { await task(); } catch (reason) { setLibraryError(errorText(reason)); } finally { setBusy(false); } }
  const updateExercise = (id: string, patch: Partial<WorkoutExercise>) => workout.update((draft, now) => {
    const next = advanceWorkout(draft, now); return { ...next, exercises: next.exercises.map(exercise => exercise.id === id ? { ...exercise, ...patch, id: exercise.id } : exercise) };
  });
  const panel = active?.submissionPending ? <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}><Card>
    <Text style={styles.title}>{t('Confirming your saved workout', '正在确认训练保存结果')}</Text>
    <Text style={styles.body}>{active.title}</Text><Text style={styles.footnote}>{t('The last save has not been confirmed. Retry the same workout to check its result without creating a duplicate.', '上次保存结果尚未确认。重试会核对同一份训练，不会重复生成记录。')}</Text>
    <Message error text={workout.error} /><Button title={t('Retry save', '重试保存')} disabled={workout.busy} onPress={() => void workout.save()} /><Button title={t('Back to today', '返回今天')} secondary onPress={leave} />
  </Card></ScrollView> : active ? <WorkoutSessionScreen session={active} healthStorageAllowed={workout.healthStorageAllowed} elapsedSeconds={Math.floor(active.activeMs / 1000)} restRemainingSeconds={Math.ceil((active.rest?.remainingMs ?? 0) / 1000)} estimatedKcal={summary?.kcal ?? null} busy={workout.busy} error={workout.error || workout.storageError}
    onFeedback={workout.submitFeedback} pendingFeedback={workout.pendingFeedback} feedbackBusy={workout.feedbackBusy} feedbackReady={workout.feedbackReady}
    onConfirmLoadAdjustment={proposal => {
      const applied = workout.confirmLoadAdjustment(proposal);
      if (applied) void recordAnalyticsEvent('form_workout_load_adjustment_confirmed', proposal.userId).catch(() => {});
      return applied;
    }}
    onUpdateSet={(exercise, set, patch) => workout.update((draft, now) => withAutomaticEnergyReferences(updateWorkoutSet(draft, exercise, set, patch, now)))}
    onToggleSet={(exercise, set) => workout.update((draft, now) => toggleWorkoutSet(draft, exercise, set, now))}
    onCompleteExercise={exercise => workout.update((draft, now) => completeWorkoutExercise(draft, exercise, now))}
    onSelectExercise={exercise => workout.update((draft, now) => selectWorkoutExercise(draft, exercise, now))}
    onAddSet={(id, kind) => workout.update((draft, now) => addWorkoutSet(draft, id, kind, now, Crypto.randomUUID))}
    onRemoveSet={(exerciseId, setId) => workout.update((draft, now) => removeWorkoutSet(draft, exerciseId, setId, now))}
    onExerciseNoteChange={(id, note) => updateExercise(id, { note })}
    onEnergyReferenceChange={(id, energyReferenceId) => updateExercise(id, { energyReferenceId })}
    onBodyMassChange={bodyMassKg => workout.update((draft, now) => ({ ...advanceWorkout(draft, now), bodyMassKg }))}
    onEnergyReferenceConfirmedChange={energyReferenceConfirmed => workout.update((draft, now) => ({ ...advanceWorkout(draft, now), energyReferenceConfirmed }))}
    onSessionNoteChange={note => workout.update((draft, now) => ({ ...advanceWorkout(draft, now), note }))}
    onAdjustRest={seconds => workout.update((draft, now) => adjustWorkoutRest(draft, seconds, now))}
    onSkipRest={() => workout.update((draft, now) => ({ ...advanceWorkout(draft, now), rest: null }))}
    onPauseResume={() => workout.update((draft, now) => changeWorkoutStatus(draft, draft.status === 'active' ? 'paused' : 'active', now))}
    onReview={() => workout.update((draft, now) => { const next = advanceWorkout(draft, now); if (!workoutReadyToFinish(next)) throw new Error(t('Complete at least one valid set and fill or remove any unfinished inputs before reviewing.', '请完成至少一组，并补全或移除尚未填写的组，再查看总结。')); return changeWorkoutStatus(next, 'review', now); })}
    onResume={() => workout.update((draft, now) => changeWorkoutStatus(draft, 'active', now))}
    onSave={() => void workout.save()} onDiscard={() => void workout.discard()} onMinimize={leave}
  /> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 18, gap: 14, maxWidth: 720, width: '100%', alignSelf: 'center', paddingBottom: 32 }}>
    <View style={[styles.row, { justifyContent: 'space-between' }]}><Text style={styles.title}>{t('Your training', '你的训练')}</Text><Button title={t('Back', '返回')} secondary onPress={leave} /></View>
    <Message error text={libraryError || workout.error || workout.storageError} />
    {!workout.ready && <ActivityIndicator color={colors.accent} />}
    {Boolean(workout.storageError) && <Button title={t('Discard unreadable device draft', '清除无法恢复的本机草稿')} secondary onPress={() => setRemoving('device-draft')} />}
    {removing === 'device-draft' && <Card><Text style={styles.body}>{t('Discard the device recovery copy? Saved account workouts stay unchanged.', '清除本机恢复草稿？账户内已保存的训练不会改变。')}</Text><Button title={t('Confirm discard', '确认清除')} onPress={() => { void workout.discard(); setRemoving(null); }} /><Button title={t('Keep', '保留')} secondary onPress={() => setRemoving(null)} /></Card>}
    {workout.receipt && !workout.preparation && <Card><Text style={styles.title}>{t('Workout saved', '训练已保存')}</Text><Text style={styles.body}>{workout.receipt.title}</Text><Text style={styles.body}>{t(`${workout.receipt.summary.completedWorkingSets} working sets · ${workout.receipt.summary.completedWarmupSets} warm-up sets`, `${workout.receipt.summary.completedWorkingSets} 组正式组 · ${workout.receipt.summary.completedWarmupSets} 组热身组`)}</Text><Text style={styles.footnote}>{workout.receipt.plan_progress_sync === 'updated' ? t('Today now reflects the linked exercises you completed. Partly finished exercises stay partial.', '今天已同步对应动作的完成状态，部分完成的动作仍显示为部分完成。') : workout.receipt.plan_progress_sync === 'source_changed' ? t('Your workout is saved. The plan changed while you trained, so its new checklist was kept unchanged.', '训练已保存。训练期间计划发生了变化，新版清单未被修改。') : t('Your actual training is saved in your Journal under Me.', '实际训练已记入“我”里的日志。')}</Text><Button title={t('Back to Today', '返回今天')} onPress={() => router.replace('/today')} /><Button title={t('View journal', '查看日志')} secondary onPress={() => router.replace('/me')} /></Card>}
    {workout.preparation ? editPreparation ? <RoutineEditor key={`${workout.preparation.routine.id}:${workout.preparation.routine.version}`} initial={workout.preparation.routine} busy={busy || workout.busy} mode="session"
      submitLabel={t('Start workout', '开始训练')} onCancel={() => setEditPreparation(false)} onSave={routine => void action(async () => { await workout.begin(routine, workout.preparation?.source); setEditPreparation(false); })}/>
      : <WorkoutPreparation routine={workout.preparation.routine} busy={busy || workout.busy} onEdit={() => setEditPreparation(true)} onCancel={() => { workout.prepare(null); setEditPreparation(false); leave(); }} onSendToWatch={() => router.push('/watch')} onStart={() => void action(async () => { if (workout.preparation) await workout.begin(workout.preparation.routine, workout.preparation.source); })}/>
      : !workout.receipt && <Card><Text style={styles.title}>{t('Your next session', '下一次训练')}</Text><Text style={styles.body}>{t('Choose today’s workout, or make a plan with ForMe.', '打开今天的训练，或和 ForMe 制定计划。')}</Text><Button title={t('Open training', '打开训练页')} onPress={() => router.replace('/train')}/><Button title={t('Plan with ForMe', '和 ForMe 制定计划')} secondary onPress={() => router.replace({ pathname: '/', params: { draft: 'Help me plan a workout.', launch: Crypto.randomUUID() } })}/></Card>}
  </ScrollView>;
  return <SafeAreaView style={styles.safe}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    {(Boolean(workout.pendingFeedback?.length) || Boolean(workout.feedbackError)) && <View style={{ padding: 12, gap: 8 }}>
      <Text style={styles.label}>Workout feedback</Text>
      {!!workout.pendingFeedback?.length && <Text style={styles.footnote}>{workout.pendingFeedback.length} feedback {workout.pendingFeedback.length === 1 ? 'record is' : 'records are'} waiting for sync confirmation. Discarding a workout keeps these records. Future plans may not include them yet.</Text>}
      <Message error text={workout.feedbackError} />
      {!!workout.pendingFeedback?.length && <Button secondary title={workout.feedbackBusy ? 'Saving feedback…' : 'Retry feedback'} disabled={workout.feedbackBusy || !workout.feedbackReady}
        onPress={() => void workout.retryFeedback(workout.pendingFeedback[0].input.eventId)} />}
    </View>}
    {panel}</KeyboardAvoidingView></SafeAreaView>;
}
