import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MotionPressable as Pressable } from '../components/MotionPressable';
import { AmbientBackground } from '../components/AmbientBackground';
import { NextMilestoneCard, BadgeCollection } from '../components/WorkoutMilestones';
import { AccountCategories } from '../components/AccountCategories';
import { useWorkoutMilestones } from '../lib/use-workout-milestones';
import { NavigationSymbol } from '../components/navigation/NavigationSymbol';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { checkIn, history, loadDashboard, loadPlan, loadSchedules, removePlan, savePlan, saveSchedule, type Dashboard, type Plan, type Revision } from '../lib/api';
import { clearProgress, loadProfile, loadProgress, loadSleep, saveProgress, saveSleep, type PlanProgress, type ProgressInput, type SleepInput, type SleepRecord, type WellnessProfile } from '../lib/wellness';
import { daySummary, planForEditing, scheduledItems, type DayItem, type ItemSchedule } from '../lib/plan-dashboard';
import { localDate, parseLocalDate } from '../lib/journal-data';
import type { MealSlot } from '../lib/meal-slots';
import { useI18n } from '../lib/i18n';
import { useProfile } from '../lib/profile';
import { answersFromProfile } from '../lib/onboarding-profile';
import { healthPrivacy } from '../../../shared/health-privacy';
import { Button, Card, Message, errorText } from '../components/ui';
import { PlanOverview } from '../components/PlanOverview';
import { PlanProgressView } from '../components/PlanProgress';
import { JournalCalendar } from '../components/JournalCalendar';
import { JournalCard } from '../components/JournalCard';
import { SleepBoard, SleepLogForm } from '../components/SleepBoard';
import { WorkoutPlanEditor } from '../components/WorkoutPlanEditor';
import { MealPlanEditor } from '../components/MealPlanEditor';
import { TodayHome } from '../components/TodayHome';
import { CheckInCard } from '../components/CheckInCard';
import { CheckInHistory } from '../components/CheckInHistory';
import { RecoverySupport } from '../components/RecoverySupport';
import { isRestDayItem } from '../lib/workout-day-state';
import { currentDayMark } from '../lib/daily-rhythm';
import { TrainHome } from '../components/TrainHome';
import { MealsHome } from '../components/MealsHome';
import { PlanScheduleEditor } from '../components/PlanScheduleEditor';
import { MealRecipeDetails } from '../components/MealRecipeDetails';
import { PlanExerciseDetails } from '../components/PlanExerciseDetails';
import { typography, useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { useAppleDesign } from '../lib/apple-design';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';

import { RecordForm as LogForm } from '../components/RecordForm';
import { useWorkout } from '../lib/workout-context';
import { useSession } from '../lib/session';
import { requestReminderResync } from '../lib/notifications';
import { routineFromPlanItems } from '../lib/workout-engine';
import { WorkoutLaunchCard } from '../components/WorkoutLaunchCard';
import {CoachActivity} from '../components/CoachActivity';
import { addShoppingItems } from '../lib/nutrition-api';
import { preparePlannedMealIntake, savePlannedMealIntake, type PlannedMealIntake } from '../lib/planned-meal-intake';
import { loadCheckInHistory, loadCheckInSummary, type CheckInSummary } from '../lib/check-in';

export type WorkspaceTab = 'today' | 'meals' | 'train' | 'me';
/** Today = one day; Meals and Train = the Mon–Sun week for food and movement; Me = the month (Journal), rewards and settings. */
export default function Workspace({ tab, initialForm = null, selectedPlanId, initialSection, initialDate }: { tab: WorkspaceTab; initialForm?: 'meal' | 'activity' | null; selectedPlanId?: string; initialSection?: string; initialDate?: string }) {
 const { colors, styles } = useAppTheme();
 const ui = useThemeStyles(createUiStyles);

  const { t, locale } = useI18n();
  const workout = useWorkout(); const { session } = useSession();
  const milestones = useWorkoutMilestones(session?.user.id, workout.receipt);
  const [journalOpen,setJournalOpen]=useState(Boolean(initialDate || initialSection==='journal'));
  const { isAppleDesign, reducedMotion } = useAppleDesign();
  const [data, setData] = useState<Dashboard | null>(null);
  const [loadedProfile, setProfile] = useState<WellnessProfile | null>(null);
  const { profile: sharedProfile, save: savePreferences } = useProfile();
  const profile = !loadedProfile || (sharedProfile && sharedProfile.updated_at >= loadedProfile.updated_at) ? sharedProfile : loadedProfile;
  const healthStorage = healthPrivacy(sharedProfile).healthStorage;
  const savedMass = healthStorage ? Number(answersFromProfile(profile).weight_kg) : NaN;
  const bodyMassKg = Number.isFinite(savedMass) && savedMass >= 20 && savedMass <= 400 ? savedMass : null;
  const [sleep, setSleep] = useState<SleepRecord[]>([]);
  const [progress, setProgress] = useState<PlanProgress[]>([]);
  const [schedules, setSchedules] = useState<ItemSchedule[]>([]);
  const [schedulesReady, setSchedulesReady] = useState(false);
  const [scheduleError, setScheduleError] = useState('');
  const [wellnessReady, setWellnessReady] = useState(false);
  const [wellnessError, setWellnessError] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const kind: Plan['kind'] | null = tab === 'meals' ? 'meal' : tab === 'train' ? 'workout' : null;
  const [manager, setManager] = useState(Boolean(selectedPlanId));
  const [editor, setEditor] = useState<Plan | null>(null);
  const [mealEditorSlot, setMealEditorSlot] = useState<MealSlot | undefined>(undefined);
  const [scheduling, setScheduling] = useState<Plan | null>(null);
  const [expanded, setExpanded] = useState<string | null>(selectedPlanId ?? null);
  const [progressReview, setProgressReview] = useState<string | null>(initialSection === 'progress' ? selectedPlanId ?? null : null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [detail, setDetail] = useState<DayItem | null>(null);
  const [date, setDate] = useState(() => initialDate && parseLocalDate(initialDate) ? initialDate : localDate());
  const [today, setToday] = useState(localDate);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [form, setForm] = useState<'meal' | 'activity' | null>(initialForm);
  const [revisions, setRevisions] = useState<Revision[] | null>(null);
  const [checkIns, setCheckIns] = useState<CheckInSummary | null>(null);
  const [checkInHistoryOpen, setCheckInHistoryOpen] = useState(false);
  const loadCheckInMonth = useCallback((month: string) => loadCheckInHistory(session?.user.id ?? '', month), [session?.user.id]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [recordFeedback,setRecordFeedback]=useState(0);
  const requestGeneration = useRef(0);
  const operation = useRef(false);
  const editRequestHandled = useRef(false);
  const shoppingBatches = useRef(new Map<string,string>());
  const mealIntents = useRef(new Map<string,PlannedMealIntake>());
  const [shoppingAdded,setShoppingAdded] = useState<string[]>([]);
  const loadRecords = useCallback(async () => {
    const records = await loadDashboard();
    if (selectedPlanId && !records.plans.some(plan => plan.id === selectedPlanId)) {
      const target = await loadPlan(selectedPlanId);
      if (target) records.plans = [target, ...records.plans];
    }
    return records;
  }, [selectedPlanId]);
  const reload = useCallback(async () => {
    const generation = ++requestGeneration.current; setLoading(true);
    const referenceTime = new Date(); setToday(localDate(referenceTime));
    const [base, wellness, calendar, checkInResult] = await Promise.allSettled([loadRecords(), Promise.all([loadProfile(), loadSleep(), loadProgress()]), loadSchedules(), tab === 'today' || tab === 'me' ? loadCheckInSummary(referenceTime) : Promise.resolve(null)]);
    if (generation !== requestGeneration.current) return;
    if (base.status === 'fulfilled') {
      setData(base.value); setLoadError('');
      if (!editRequestHandled.current && initialSection === 'edit' && selectedPlanId && calendar.status === 'fulfilled') {
        const target = base.value.plans.find(plan => plan.id === selectedPlanId && plan.kind === kind && !plan.deleted_at);
        if (target) { editRequestHandled.current = true; setEditor(planForEditing(target, calendar.value)); }
      }
    }
    else { setData(null); setLoadError(errorText(base.reason)); }
    if (wellness.status === 'fulfilled') { setProfile(wellness.value[0]); setSleep(wellness.value[1]); setProgress(wellness.value[2]); setWellnessReady(true); setWellnessError(''); }
    else { setWellnessReady(false); setWellnessError(errorText(wellness.reason)); }
    if (calendar.status === 'fulfilled') { setSchedules(calendar.value); setSchedulesReady(true); setScheduleError(''); }
    else { setSchedulesReady(false); setScheduleError(errorText(calendar.reason)); }
    setCheckIns(checkInResult.status === 'fulfilled' ? checkInResult.value : null);
    setLoading(false);
    if (base.status === 'rejected') throw base.reason;
  }, [loadRecords, tab, initialSection, selectedPlanId, kind]);
  useFocusEffect(useCallback(() => { void reload().catch(() => {}); return () => { requestGeneration.current++; }; }, [reload]));
  useEffect(() => {
    if (tab !== 'today') return;
    const timer = setInterval(() => setToday(localDate()), 30000);
    return () => clearInterval(timer);
  }, [tab]);
  async function action(task: () => Promise<void|string>, success: string): Promise<boolean> {
    if (operation.current) return false;
    operation.current = true; setBusy(true); setMessage(''); setFailed(false); setRecordFeedback(0);
    try { const confirmedNotice = await task(); setMessage(confirmedNotice ?? success); return true; }
    catch (error) { setMessage(errorText(error)); setFailed(true); return false; }
    finally { operation.current = false; setBusy(false); }
  }
  async function saved(task: () => Promise<void>, close: () => void) {
    await task(); requestReminderResync(); setRecordFeedback(v=>v+1); close(); setRefreshKey(value => value + 1);
    try { await reload(); } catch { return t('Saved successfully. The latest records could not refresh; pull down to see them when you reconnect.', '已保存成功。最新记录暂时无法刷新，请恢复网络后下拉查看。'); }
  }
  const updateProgress = (input: ProgressInput) => action(async () => {
    const receipt = await saveProgress(input); requestReminderResync(); setProgress(current => [...current.filter(row => row.id !== receipt.id), receipt]); setRefreshKey(value => value + 1);
  }, t('Progress saved. Nice work showing up.', '完成状态已保存。谢谢你为自己付出的努力。'));
  const removeProgress = (input: Pick<ProgressInput, 'plan_id' | 'plan_version' | 'item_index'>) => action(async () => {
    await clearProgress(input); requestReminderResync(); setProgress(current => current.filter(row => row.plan_id !== input.plan_id || row.plan_version !== input.plan_version || row.item_index !== input.item_index)); setRefreshKey(value => value + 1);
  }, t('Plan status cleared.', '计划状态已清除。'));
  const recordSleep = (input: SleepInput) => action(async () => {
    if (!healthPrivacy(sharedProfile).healthStorage) throw new Error('Enable optional health storage in Privacy & data before recording sleep.');
    const receipt = await saveSleep(input); setSleep(current => [...current.filter(row => row.id !== receipt.id), receipt].sort((a, b) => b.local_date.localeCompare(a.local_date))); setRefreshKey(value => value + 1);
  }, t('Sleep record saved.', '睡眠记录已保存。'));
  const recordCheckIn = (energy: number) => action(async () => {
    if (!healthPrivacy(sharedProfile).healthStorage) throw new Error('Enable optional health storage in Privacy & data before recording a check-in.');
    await checkIn(energy);
    requestReminderResync();
    // Keep the card mounted for its confirmed-success acknowledgement. A full
    // dashboard reload switches Today to its loading view and interrupts it.
    setCheckIns(current => current ? { ...current, todayEnergy: energy } : current);
    setRefreshKey(value => value + 1);
  }, '');
  const blocked = busy || loading;
  const plans = data?.plans ?? [];
  const items = scheduledItems(plans, schedulesReady ? schedules : [], wellnessReady ? progress : []);
  const currentTraining = daySummary(items.filter(row => !isRestDayItem(row.item)), today);
  const remainingTraining = currentTraining.workout.filter(row => !['done', 'skipped'].includes(currentDayMark(row, today)?.status ?? ''));
  const detailMark = detail ? currentDayMark(detail, detail.date ?? today) : undefined;
  const detailIsHistory = Boolean(detail && ((detail.date && detail.date < today) || detailMark?.status === 'done' || detailMark?.status === 'skipped'));
  const unscheduled = items.filter(item => !item.date && item.plan.kind === kind).length;
  const visiblePlans = (selectedPlanId ? [...plans.filter(plan => plan.id === selectedPlanId), ...plans.filter(plan => plan.id !== selectedPlanId)] : plans).filter(plan => plan.kind === kind);
  function newPlan(planKind: Plan['kind'], slot?: MealSlot) { setManager(true); setRevisions(null); setScheduling(null); setMealEditorSlot(slot); setEditor({ id: Crypto.randomUUID(), title: '', instructions: '', kind: planKind, version: 0, updated_at: '' }); }
  /** A plan is edited on the tab that owns its kind: food in Meals, movement in Train. */
  function editPlan(plan: Plan) { setDetail(null); if (plan.kind !== kind) { router.navigate({ pathname: plan.kind === 'meal' ? '/meals' : '/train', params: { plan_id: plan.id, section: 'edit' } }); return; } setManager(true); setScheduling(null); setRevisions(null); setMealEditorSlot(undefined); setEditor(planForEditing(plan, schedules)); }
  function closeEditor() { setEditor(null); if (initialSection === 'edit') router.replace(kind === 'meal' ? '/meals' : '/train'); }
  function schedulePlan(plan: Plan) { if(!schedulesReady)return; setDetail(null); setManager(true); setEditor(null); setScheduling(plan); }
  const askCoach = (draft: string) => router.navigate({ pathname: '/', params: { draft, intent: '', focus_plan_id: '', launch: Crypto.randomUUID() } });
  const openJournal = (day: string) => router.navigate({ pathname: '/me', params: { section: 'journal', date: day, launch: Crypto.randomUUID() } });
  const adjustWithCoach = (planId: string) => router.navigate({ pathname: '/', params: { focus_plan_id: planId, draft: '', intent: '', launch: Crypto.randomUUID() } });
  const coachIntent = (intent: 'lighter_today' | 'plan_today') => router.navigate({ pathname: '/', params: { intent, draft: '', focus_plan_id: '', launch: Crypto.randomUUID() } });
  const markEaten = (row: DayItem) => action(async () => {
    if (!session) throw new Error('Sign in before recording a meal.');
    const key = `${session.user.id}:${row.plan.id}:${row.plan.version}:${row.index}:${row.date}`;
    let intent = mealIntents.current.get(key);
    if (!intent) { intent = await preparePlannedMealIntake(session.user.id, row, today); mealIntents.current.set(key, intent); }
    const receipt = await savePlannedMealIntake(intent);
    setProgress(current => [...current.filter(item => item.id !== receipt.progress.id), receipt.progress]);
    setDetail(null); setRecordFeedback(value => value + 1); setRefreshKey(value => value + 1); requestReminderResync();
  }, t('Meal recorded as eaten.', '餐食已记录为吃过。'));
  const completeRow = (row: DayItem) => { if (row.progress?.status === 'done') setDetail(row); else if (row.plan.kind === 'meal') void markEaten(row); else if (row.progress) setDetail(row); else void updateProgress({ plan_id: row.plan.id, plan_version: row.plan.version, item_index: row.index, status: 'done', local_date: row.date ?? today }); };
  // Older /plans links carry no kind; once the plan loads, hand a plan of the other kind to its own tab.
  const handoff = selectedPlanId && kind ? plans.find(plan => plan.id === selectedPlanId && plan.kind !== kind) : undefined;
  useEffect(() => { if (handoff) router.replace({ pathname: handoff.kind === 'meal' ? '/meals' : '/train', params: { plan_id: handoff.id, ...(initialSection ? { section: initialSection } : {}) } }); }, [handoff, initialSection]);
  const saveEdited = (plan: Plan) => void action(() => saved(() => savePlan(plan), () => { closeEditor(); setExpanded(plan.id); }), t('Plan saved. Check its calendar dates for this version.', '计划已保存，请确认当前版本的日历日期。'));
  function startWorkout(rows: DayItem[], title: string) {
    const pastRow = rows.find(row => row.date && row.date < today);
    if (pastRow) { setDetail(null); openJournal(pastRow.date!); return; }
    const requestedRows = rows;
    rows = rows.filter(row => row.plan.kind === 'workout' && !row.plan.deleted_at && !isRestDayItem(row.item) && !['done', 'skipped'].includes(currentDayMark(row, row.date ?? today)?.status ?? ''));
    if (!rows.length) { if (requestedRows.some(row => currentDayMark(row, row.date ?? today))) { setDetail(null); openJournal(requestedRows[0]?.date ?? today); } return; }
    if (workout.draft) { router.push('/workout'); return; }
    if (!session || !workout.ready || !rows.length) return;
    try {
      const first = rows[0].plan;
      // Separate saved plans are separate sessions. Keep each launch linked so finishing
      // one session can update its exact rows and the next remains available in Today.
      const sessionRows = rows.filter(row => row.plan.id === first.id && row.plan.version === first.version && row.date === rows[0].date);
      const routine = routineFromPlanItems(Crypto.randomUUID(), session.user.id, (sessionRows.length < rows.length ? first.title : title).slice(0,120), sessionRows.map(row => row.item), Crypto.randomUUID);
      const source = {
        planId: first.id, planVersion: first.version, localDate: today,
        planItemMap: Object.fromEntries(routine.exercises.map((exercise,index) => [exercise.id,sessionRows[index].index])),
      };
      workout.prepare({ routine, source, startAfterEdit: true }); setDetail(null); router.push('/workout');
    } catch (error) { setMessage(errorText(error)); setFailed(true); }
  }
  async function shopFor(row:DayItem) {
    const key=`${row.plan.id}:${row.plan.version}:${row.index}`;
    if(shoppingAdded.includes(key))return;
    if(!shoppingBatches.current.has(key))shoppingBatches.current.set(key,Crypto.randomUUID());
    await action(async()=>{await addShoppingItems({batchId:shoppingBatches.current.get(key)!,sourcePlanId:row.plan.id,sourcePlanVersion:row.plan.version,sourceItemIndex:row.index,items:[]});setShoppingAdded(current=>[...current,key]);},t('Added to your shopping list.','已加入购物清单。'));
  }
  const manageTitle = kind === 'meal' ? t('Manage meal plans', '管理饮食计划') : t('Manage workout plans', '管理训练计划');
  const planManager = kind && <>
    {(selectedPlanId || initialSection === 'nutrition') && !editor && !scheduling && <Button title={kind === 'meal' ? t('Back to this week', '返回本周') : t('Back to Train', '返回训练')} secondary onPress={() => router.replace(kind === 'meal' ? '/meals' : '/train')} />}
    {!editor && !scheduling && unscheduled > 0 && <Pressable accessibilityRole="button" onPress={() => setManager(true)} style={ui.banner}><Text style={ui.bannerText}>{t(`${unscheduled} items need dates · arrange your plans`, `${unscheduled} 项还没安排日期 · 点击排期`)}</Text><NavigationSymbol name="chevronRight" color={colors.accent} size={18}/></Pressable>}
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: manager }} disabled={Boolean(editor || scheduling)} onPress={() => setManager(!manager)} style={ui.managerHeading}><Text style={styles.title}>{manageTitle} <Text style={styles.footnote}>{plans.filter(plan => plan.kind === kind).length}</Text></Text><NavigationSymbol name={manager ? "minus" : "plus"} color={colors.accent} size={18}/></Pressable>
    {manager && <>
      {editor ? editor.kind === 'workout' ? <WorkoutPlanEditor key={editor.id} initial={editor} defaultDate={date} busy={blocked} onCancel={closeEditor} onSave={saveEdited} /> : <MealPlanEditor key={editor.id} initial={editor} defaultDate={date} defaultSlot={mealEditorSlot} busy={blocked} onCancel={closeEditor} onSave={saveEdited} /> : scheduling ? <PlanScheduleEditor key={`${scheduling.id}:${scheduling.version}`} plan={scheduling} schedules={schedules} busy={blocked} onCancel={() => setScheduling(null)} onSave={dates => void action(() => saved(() => saveSchedule(scheduling, dates), () => setScheduling(null)), t('Dates saved to your calendar.', '日期已保存到日历。'))} /> : <>
        <View style={styles.row}><Button title={kind === 'meal' ? t('+ Meal plan', '+ 饮食计划') : t('+ Workout plan', '+ 训练计划')} secondary disabled={blocked} onPress={() => newPlan(kind)} /><Button title={t('Ask coach', '找教练')} secondary disabled={blocked} onPress={() => router.navigate('/')} />{kind === 'workout' && <Button title={t('Routine library', '训练模板库')} secondary onPress={() => router.push('/workout')} />}</View>
        {!loading && selectedPlanId && !plans.some(plan => plan.id === selectedPlanId) && <Message text={t('This plan is no longer available. Your other plans are below.', '这份计划已不可用，下面是其他已保存的计划。')} />}
        {visiblePlans.map(plan => { const planItems = items.filter(row => row.plan.id === plan.id); const hasDates = planItems.length > 0 && planItems.every(row => row.date); return <View key={plan.id} style={[ui.planCard, plan.id === selectedPlanId && { borderColor: colors.accent }]}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === plan.id }} onPress={() => { setExpanded(expanded === plan.id ? null : plan.id); setRemoving(null); }} style={ui.planHeading}><View style={{ flex: 1, gap: 5 }}><Text style={styles.label}>{plan.title}</Text><Text style={styles.footnote}>{plan.kind === 'workout' ? t('Movement', '运动') : t('Meals', '饮食')} · {planItems.length ? t(`${planItems.length} items`, `${planItems.length} 项`) : t('Text plan', '文字计划')} · {hasDates ? t('Scheduled', '已排期') : t('Set dates', '待安排日期')}</Text></View><NavigationSymbol name={expanded === plan.id ? "minus" : "plus"} color={colors.accent} size={18}/></Pressable>
          <View style={ui.planActions}><SmallAction title={t('Edit', '编辑')} disabled={blocked || Boolean(plan.structured_payload && !schedulesReady)} onPress={() => editPlan(plan)} />{plan.structured_payload && <SmallAction title={t('Dates', '日期')} disabled={blocked || !schedulesReady} onPress={() => schedulePlan(plan)} />}<SmallAction title={t('Delete', '删除')} disabled={blocked} onPress={() => setRemoving(removing === plan.id ? null : plan.id)} /></View>
          {removing === plan.id && <View style={ui.deleteBox}><Text style={styles.label}>{t(`Delete “${plan.title}”?`, `删除“${plan.title}”？`)}</Text><Text style={styles.footnote}>{t('It will leave your active plans. Past journal records and plan versions stay available.', '将从当前计划中移除，过去的日志和计划版本会保留。')}</Text><View style={styles.row}><Button title={t('Delete plan', '删除计划')} disabled={blocked} onPress={() => void action(async () => { await removePlan(plan); requestReminderResync(); setData(current => current ? { ...current, plans: current.plans.filter(row => row.id !== plan.id) } : current); setRemoving(null); setRevisions(null); setRefreshKey(value => value + 1); }, t('Plan deleted. Your past progress is preserved.', '计划已删除，过去的完成记录已保留。'))} /><Button title={t('Keep plan', '保留计划')} secondary disabled={blocked} onPress={() => setRemoving(null)} /></View></View>}
          {expanded === plan.id && <View style={{ gap: 14, paddingTop: 12 }}><PlanOverview plan={planForEditing(plan, schedules)} version={plan.version} versionLabel={t('Current version', '当前版本')} /><View style={styles.row}><SmallAction title={t('Adjust with coach', '请教练调整')} disabled={blocked} onPress={() => adjustWithCoach(plan.id)} /><SmallAction title={t('History', '版本历史')} disabled={blocked} onPress={() => void action(async () => setRevisions(await history(plan.id)), '')} />{plan.structured_payload && !plan.deleted_at && <SmallAction title={progressReview === plan.id ? t('Hide completion records', '收起完成记录') : t('Correct completion records', '更正完成记录')} disabled={blocked || !wellnessReady || !schedulesReady} onPress={() => setProgressReview(progressReview === plan.id ? null : plan.id)} />}</View>{progressReview === plan.id && !plan.deleted_at && wellnessReady && schedulesReady && <PlanProgressView plan={planForEditing(plan, schedules)} rows={progress} busy={blocked} onSave={updateProgress} onClear={removeProgress} />}</View>}
        </View>; })}
        {!loading && !visiblePlans.length && <Text style={styles.body}>{t('Create your first plan above, or make one with your coach.', '从上方创建第一份计划，或和教练一起制定。')}</Text>}
      </>}
      {revisions && <Card><Text style={styles.title}>{t('Previous versions', '历史版本')}</Text>{revisions.map(item => <View key={item.version} style={styles.history}><Text style={styles.label}>{t(`Version ${item.version}`, `版本 ${item.version}`)} · {new Date(item.created_at).toLocaleDateString(locale)}</Text><PlanOverview plan={item} />{wellnessReady && <PlanProgressView plan={{ ...item, id: item.plan_id, kind: item.kind ?? plans.find(plan => plan.id === item.plan_id)?.kind ?? 'workout', updated_at: item.created_at }} rows={progress} compact />}</View>)}<Button title={t('Close history', '关闭历史')} secondary onPress={() => setRevisions(null)} /></Card>}
    </>}
  </>;
  const body = <>
    {recordFeedback>0&&message&&!failed?<CoachActivity companion={false} key={recordFeedback} mode="success" label={message}/>:<Message text={message} error={failed}/>}
    {loading && <ActivityIndicator accessibilityLabel={t('Refreshing records', '正在刷新记录')} color={colors.accent} />}
    {Boolean(loadError) && <Message error text={loadError} />}
    {Boolean(scheduleError) && <Message error text={t('Calendar dates could not load. Refresh to see all your scheduled items.', '日历日期暂时无法加载，请刷新以查看完整安排。')} />}
    {Boolean(wellnessError) && <Message error text={t('Progress and sleep could not load. Refresh to try again.', '进度和睡眠暂时无法加载，请刷新重试。')} />}
    {tab === 'today' && <>
      <TodayHome dateLabel={parseLocalDate(today)?.toLocaleDateString(locale,{weekday:'short',month:'short',day:'numeric'})} milestone={<NextMilestoneCard {...milestones}/>} key={`deck:${today}`} items={items} date={today} ready={Boolean(data) && !loading && schedulesReady && wellnessReady} busy={blocked} workoutReady={workout.ready}
        loadFailed={!loading && Boolean(loadError || scheduleError || wellnessError)} onRetry={() => void reload().catch(() => {})}
        goal={answersFromProfile(profile).goal} onGoal={() => router.navigate('/preferences')} onSmallerStep={() => coachIntent('lighter_today')}
        onItem={setDetail} onComplete={completeRow} onStart={rows => startWorkout(rows, t('Today’s workout', '今天的训练'))} onPlan={() => router.navigate('/train')} onAskCoach={() => askCoach(`Help me build my first seven-day plan starting ${today}, using my saved preferences, available time and equipment. Clarify any missing injury restrictions before suggesting affected movements. Include rest days. I will review before confirming.`)} onHistory={openJournal} todayDate={today}
        onLogMeal={() => router.push({ pathname: '/nutrition', params: { section: 'search', context: 'day', date: today } })} onUnplannedWorkout={() => router.push('/workout')}
        activeWorkout={workout.draft ? <WorkoutLaunchCard count={currentTraining.workout.length} /> : undefined}
        checkIn={<>{healthStorage ? <CheckInCard key={today} compact checkedInToday={checkIns ? checkIns.todayEnergy !== null : false} todayEnergy={checkIns ? checkIns.todayEnergy : null} ready={!loading && Boolean(checkIns)} busy={blocked} workout={Boolean(data) && schedulesReady && wellnessReady ? currentTraining.workout.length ? { count: currentTraining.workout.length, minutes: currentTraining.minutes, unknownMinutes: currentTraining.unknownMinutes } : null : undefined} onCheckIn={recordCheckIn} onAskCoach={askCoach} onHistory={() => setCheckInHistoryOpen(true)} /> : <View style={{padding:16,gap:8,borderRadius:16,backgroundColor:colors.card}}><Text accessibilityRole="header" style={styles.title}>Daily check-in</Text><Text style={styles.footnote}>Choose whether to save your energy in Privacy &amp; data.</Text><Button title="Review privacy choices" secondary onPress={() => router.push('/preferences')} /><Button title={t('View check-in history','查看签到历史')} secondary onPress={() => setCheckInHistoryOpen(true)} /></View>}<RecoverySupport energy={!loading ? checkIns?.todayEnergy ?? null : null} date={today} hasTraining={remainingTraining.length > 0} onAskCoach={askCoach} onReminders={() => router.navigate('/reminders')} /></>} />
      <JournalCard onPress={() => openJournal(today)} />
      {sleepOpen && wellnessReady && <SleepLogForm key={today} initialDate={today} fixedDate records={sleep} busy={blocked} onCancel={() => setSleepOpen(false)} onSave={input => recordSleep(input).then(ok => { if (ok) setSleepOpen(false); return ok; })} />}
    </>}    {tab === 'meals' && <>
      {!editor && !scheduling && <MealsHome items={items} date={date} today={today} onDate={setDate} ready={Boolean(data) && !loading && schedulesReady} busy={blocked} refreshKey={refreshKey}
        initialSegment={initialSection === 'shopping' ? 'shopping' : initialSection === 'recipes' ? 'recipes' : 'week'} onItem={setDetail} onMarkEaten={row => void markEaten(row)}
        onPlanMeal={(day, slot) => { setDate(day); newPlan('meal', slot); }} onAddFood={(day, slot) => router.push({ pathname: '/nutrition', params: { section: 'search', context: 'plan', date: day, slot } })}
        onSetTargets={() => router.push({ pathname: '/nutrition', params: { section: 'targets', context: 'plan' } })} onAskCoach={askCoach} onAddToShopping={row => void shopFor(row)} shoppingAdded={shoppingAdded} />}
      {planManager}
    </>}
    {tab === 'train' && <>
      {editor?.kind === 'workout' && <WorkoutPlanEditor key={editor.id} initial={editor} defaultDate={date} busy={blocked} onCancel={closeEditor} onSave={saveEdited} />}
      {!editor && !scheduling && <TrainHome items={items} date={date} onDate={setDate} bodyMassKg={bodyMassKg} ready={Boolean(data) && !loading && schedulesReady && wellnessReady} busy={blocked} workoutReady={workout.ready}
        activeWorkout={workout.draft ? <WorkoutLaunchCard count={currentTraining.workout.length} /> : undefined}
        onStart={rows => startWorkout(rows, t('Today’s workout', '今天的训练'))} onItem={setDetail} onComplete={completeRow} onAskCoach={askCoach} onHistory={openJournal} todayDate={today} />}
    </>}
    {tab === 'me' && <>
      {initialSection==='recovery' && <Card><Text style={styles.title}>Sleep & recovery</Text>{wellnessReady?<SleepBoard planningOnly profile={profile} records={sleep} busy={blocked} onTarget={hours => action(async () => { if (hours !== null && !healthPrivacy(sharedProfile).healthStorage) throw new Error('Enable optional health storage in Privacy & account before setting a sleep target.'); await savePreferences({ sleep_target_hours: hours }); }, 'Sleep target saved.')} onLog={recordSleep}/>:<Text style={styles.footnote}>Loading your saved recovery preferences…</Text>}<Button title="Back to Me" secondary onPress={()=>router.setParams({section:'overview'})}/></Card>}
      <Text style={styles.heroTitle}>Your space.</Text>
      <Text style={styles.footnote}>{answersFromProfile(profile).goal || "One small step at a time."}</Text>
      <BadgeCollection compact {...milestones}/>
      <JournalCard expanded={journalOpen} onPress={()=>setJournalOpen(v=>!v)} />
      {journalOpen&&<JournalCalendar key={initialDate ?? 'current'} initialDate={initialDate} plans={plans} progress={progress} schedules={schedulesReady ? schedules : undefined} progressReady={wellnessReady && Boolean(data)} refreshKey={refreshKey} busy={blocked} onSleep={recordSleep} />}
      <Pressable accessibilityRole="button" onPress={()=>router.push('/subscription')} style={[styles.card,ui.toolRow,{padding:18}]}><NavigationSymbol name="plans" size={24} color={colors.accent}/><View style={{flex:1,gap:4}}><Text style={styles.title}>Plans</Text><Text style={styles.footnote}>Free & Plus · Compare plans</Text></View><NavigationSymbol name="chevronRight" size={18} color={colors.muted}/></Pressable>
      <Text accessibilityRole="header" style={styles.title}>App & account</Text>
      <AccountCategories onOpen={category=>router.push({pathname:'/preferences',params:{category}})}/>
    </>}
    <View style={ui.footer}><SmallAction title={t('Refresh', '刷新')} disabled={blocked} onPress={() => void action(async () => { await reload(); setRefreshKey(value => value + 1); }, t('Records refreshed.', '记录已刷新。'))} /></View>
  </>;
  return <>
    <AmbientBackground/>
    <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={loading} enabled={!busy} onRefresh={()=>{if(loading)return;void action(async()=>{await reload();setRefreshKey(v=>v+1);},'');}}/>} contentContainerStyle={ui.page}>{body}</ScrollView>
    <Modal visible={checkInHistoryOpen && Boolean(session?.user.id)} presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'} animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={() => setCheckInHistoryOpen(false)}>
      <SafeAreaProvider><SafeAreaView style={styles.safe} accessibilityViewIsModal onAccessibilityEscape={() => setCheckInHistoryOpen(false)}>{checkInHistoryOpen && session?.user.id && <CheckInHistory key={session.user.id} ownerKey={session.user.id} loadMonth={loadCheckInMonth} onClose={() => setCheckInHistoryOpen(false)}/>}</SafeAreaView></SafeAreaProvider>
    </Modal>
    <Modal visible={Boolean(form)} presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'} animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={() => { if (!busy) setForm(null); }}>
      <SafeAreaProvider><SafeAreaView style={styles.safe} accessibilityViewIsModal onAccessibilityEscape={() => { if (!busy) setForm(null); }}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.page}><Message text={message} error={failed} />{form && <LogForm key={form} kind={form} busy={blocked} onCancel={() => setForm(null)} onSubmit={task => void action(() => saved(task, () => setForm(null)), t('Record saved.', '记录已保存。'))} />}</ScrollView></KeyboardAvoidingView></SafeAreaView></SafeAreaProvider>
    </Modal>
    <Modal visible={Boolean(detail)} presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'} animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={() => { if (!busy) setDetail(null); }}>
      <SafeAreaProvider><SafeAreaView style={styles.safe} accessibilityViewIsModal onAccessibilityEscape={() => { if (!busy) setDetail(null); }}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>{detail && <><View style={ui.modalHeader}><Text style={styles.footnote}>{detail.plan.kind === 'workout' ? t('Movement details', '运动详情') : t('On your table', '餐食详情')}</Text><SmallAction glass={isAppleDesign} title={t('Done', '收起')} disabled={busy} onPress={() => setDetail(null)} /></View><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.page}>
        <Text style={ui.title}>{detail.item.label}</Text><Text style={styles.footnote}>{detail.date ?? detail.item.day} · {detail.plan.title}{detail.item.minutes == null ? '' : ` · ${detail.item.minutes} ${t('min', '分钟')}`}</Text>
        <Message text={message} error={failed} />{failed && <Button title={t('Refresh plan', '刷新计划')} secondary disabled={blocked} onPress={() => void action(async () => { await reload(); setDetail(null); }, '')} />}
        {detail.plan.kind === 'meal' ? <MealRecipeDetails details={detail.item.details} mealName={detail.item.label} recipe={detail.item.recipe} food={detail.item.food} onAddToShopping={detail.item.recipe?.mode==='home'||detail.item.food?()=>void shopFor(detail):undefined} shoppingBusy={busy||shoppingAdded.includes(`${detail.plan.id}:${detail.plan.version}:${detail.index}`)} /> : <><PlanExerciseDetails item={detail.item} /><Text selectable style={styles.body}>{detail.item.details}</Text></>}
        {(tab === 'today' || tab === 'train') && detail.plan.kind === 'workout' && !isRestDayItem(detail.item) && (detailIsHistory ? <><Text style={styles.label}>{detailMark?.status === 'done' ? 'Completed' : detailMark?.status === 'partial' ? 'Partly completed' : detailMark?.status === 'skipped' ? 'Skipped' : 'Incomplete'}</Text><Button title="View in Journal" secondary onPress={() => { setDetail(null); openJournal(detail.date ?? today); }} /></> : <Button title={workout.draft ? t('Continue workout','继续训练') : t('Start this movement','开始这个动作')} disabled={!workout.ready} onPress={() => startWorkout([detail],detail.item.label)} />)}
        {detail.plan.kind === 'meal' && detail.date && detail.date <= today && <Button title={detail.progress?.status === 'done' ? 'Eaten' : 'Mark eaten'} disabled={blocked || detail.progress?.status === 'done'} onPress={() => void markEaten(detail)} />}
        {tab !== 'me' && wellnessReady && <PlanProgressView plan={planForEditing(detail.plan, schedules)} rows={progress} busy={blocked} onSave={updateProgress} onClear={removeProgress} />}
        {tab !== 'today' && detail.date === today && <Button title={t('Open in Today', '到今天执行')} secondary onPress={() => { setDetail(null); router.navigate('/today'); }} />}
        <View style={styles.row}><Button title={t('Edit this plan', '编辑这份计划')} secondary disabled={blocked || !schedulesReady} onPress={() => editPlan(detail.plan)} /><Button title={t('Ask coach', '找教练')} secondary disabled={blocked} onPress={() => { const id = detail.plan.id; setDetail(null); adjustWithCoach(id); }} /></View>
      </ScrollView></>}</KeyboardAvoidingView></SafeAreaView></SafeAreaProvider>
    </Modal>
  </>;
}
function SmallAction({ title, onPress, disabled = false, glass = false }: { title: string; onPress: () => void; disabled?: boolean; glass?: boolean }) {
 const ui = useThemeStyles(createUiStyles);
 const { isAppleDesign } = useAppleDesign(); const button = <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[ui.smallAction, isAppleDesign && { minWidth: 44 }, glass && { minWidth: 60, paddingHorizontal: 16 }, disabled && { opacity: 0.4 }]}><Text style={ui.link}>{title}</Text></Pressable>; return glass ? <LiquidGlassSurface style={{ borderRadius: 24 }} isInteractive={!disabled}>{button}</LiquidGlassSurface> : button; }
const createUiStyles = (colors: AppColors, target: number) => StyleSheet.create({
  recordsSection: { gap: 12 },
  recordsToggle: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 16 },
  recordsTitle: { color: colors.ink, fontSize: 16, lineHeight: 23, fontWeight: '600' }, recordsArrow: { color: colors.accent, fontSize: 26, fontWeight: '300' }, recordsContent: { gap: 18, paddingTop: 4 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, quick: { flexGrow: 1, flexBasis: '45%', minHeight: target, borderRadius: 16, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: colors.surfaceContainer }, quickText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  page: { padding: 24, paddingTop: 22, paddingBottom: 24, gap: 24, maxWidth: 1100, width: '100%', alignSelf: 'center' }, pageHeading: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 4 }, title: { fontSize: 32, lineHeight: 38, fontWeight: '400', color: colors.ink, letterSpacing: -1.1 },
  brand:{fontFamily:typography.display,fontSize:26,lineHeight:31,fontWeight:'400',letterSpacing:-0.8,color:colors.ink},date:{fontSize:12,lineHeight:18,color:colors.muted},
  toolList:{gap:8},toolRow:{minHeight:60,flexDirection:'row',alignItems:'center',gap:14},
  managerHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 48, paddingTop: 6 }, filters: { flexDirection: 'row', gap: 6 }, filter: { flex: 1, borderRadius: 18, minHeight: target, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft }, filterSelected: { backgroundColor: colors.accent }, filterText: { fontSize: 12, color: colors.accent, fontWeight: '600' },
  banner: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 14, borderRadius: 16, backgroundColor: colors.successSoft }, bannerText: { fontSize: 12, lineHeight: 18, flex: 1, color: colors.ink }, planCard: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, borderRadius: 20, padding: 15 }, planHeading: { flexDirection: 'row', alignItems: 'center', minHeight: 50, gap: 12 }, planActions: { flexDirection: 'row', gap: 16 }, smallAction: { minWidth: target, minHeight: target, justifyContent: 'center', paddingHorizontal: 3 }, link: { color: colors.accent, fontSize: 12, fontWeight: '600' }, deleteBox: { gap: 12, padding: 14, borderRadius: 14, backgroundColor: colors.errorSoft }, footer: { flexDirection: 'row', justifyContent: 'center', gap: 30 }, modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20 },
});
