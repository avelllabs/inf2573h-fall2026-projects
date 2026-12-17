import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useAppTheme, useThemeStyles } from '../theme';
import { useAppleDesign } from '../lib/apple-design';
import { previewPlans } from '../lib/preview-plans';
import { answersFromProfile, presenterFromProfile } from '../lib/onboarding-profile';
import { scheduledItems, type DayItem } from '../lib/plan-dashboard';
import { type MealSlot } from '../lib/meal-slots';
import { journalOpeningDate, localDate, parseLocalDate } from '../lib/journal-data';
import { finishPreviewWorkout, previewIntakeForDate, previewItemKey, previewPlanMark, recordPreviewMeal, type PreviewMealRecord } from '../lib/preview-records';
import { isRestDayItem, workoutDayState } from '../lib/workout-day-state';
import type { Plan } from '../lib/api';
import type { PlanProgress, ProfileInput } from '../lib/wellness';
import { TodayHome } from '../components/TodayHome';
import { CheckInCard } from '../components/CheckInCard';
import { CheckInHistory } from '../components/CheckInHistory';
import { JournalCard } from '../components/JournalCard';
import type { CheckInHistoryRecord } from '../lib/check-in-history';
import { RemindersCenter } from '../components/RemindersCenter';
import type { NutritionTarget } from '../../../shared/nutrition';
import { MealsHome } from '../components/MealsHome';
import { TrainHome } from '../components/TrainHome';
import { PlanFoodImage } from '../components/PlanFoodImage';
import { ExerciseThumbnail, PresenterContext, type Presenter } from '../components/ExerciseThumbnail';
import { ExerciseReferenceDetails } from '../components/ExerciseCatalog';
import { exerciseCatalog, findExercise } from '../../../shared/exercises';
import * as Crypto from 'expo-crypto';
import { summarizeWorkout, type FinishedWorkoutSession, type WorkoutRoutine } from '../../../shared/workout';
import { addWorkoutSet, advanceWorkout, adjustWorkoutRest, applyWorkoutFeedback, workoutFeedbackInput, workoutSetSnapshot, confirmWorkoutLoadAdjustment, changeWorkoutStatus, completeWorkoutExercise, createWorkout, removeWorkoutSet, restoreWorkoutSet, routineFromPlanItems, selectWorkoutExercise, swapWorkoutExercise, toggleWorkoutSet, updateWorkoutSet, workoutReadyToFinish, type WorkoutSessionDraft } from '../lib/workout-engine';
import { withAutomaticEnergyReferences, workoutBodyDefaults } from '../lib/workout-defaults';
import { WorkoutSessionScreen } from '../components/WorkoutSessionScreen';
import { RoutineEditor } from '../components/RoutineEditor';
import { WorkoutPreparation } from '../components/WorkoutPreparation';
import { PlanOverview } from '../components/PlanOverview';
import { MealRecipeDetails } from '../components/MealRecipeDetails';
import { CoachConversationHeader, CoachWelcome } from '../components/CoachConversation';
import { CoachMessage } from '../components/CoachMessage';
import ProposalCard from './coach/ProposalCard';
import { CoachComposer, type CoachComposerHandle } from '../components/CoachComposer';
import { PreviewJournal } from '../components/PreviewJournal';
import { RecoverySupport } from '../components/RecoverySupport';
import { MotionPressable } from '../components/MotionPressable';
import { NavigationSymbol } from '../components/navigation/NavigationSymbol';
import { FormeDock } from '../components/navigation/FormeDock';
import { Button, Card, Field } from '../components/ui';
import Onboarding from './Onboarding';
import { ExerciseFavoritesProvider } from '../lib/exercise-favorites-context';
import { AmbientBackground } from '../components/AmbientBackground';
import { NextMilestoneCard, BadgeCollection } from '../components/WorkoutMilestones';
import { selectWorkoutMilestones } from '../lib/workout-milestones';
import { AccountCategories, accountCategories, type AccountCategory } from '../components/AccountCategories';
import { SubscriptionPlans } from '../components/SubscriptionPlans';
import { PrivacyNotice } from '../components/PrivacyNotice';
import CoachPlanEditor, { type EditorSnapshot } from './coach/CoachPlanEditor';
import type { PlanCardAnchor } from './coach/plan-editor-draft';
import type { CoachProposal, CoachResult, EditablePlanChange } from '../../../shared/coach';

type Tab='today'|'meals'|'index'|'train'|'me';
type Panel='onboarding'|'settings'|'subscription'|'reminders'|'shopping'|'meal'|'workout'|'plan'|'journal'|'checkin-history'|'photo'|null;
const previewTarget: NutritionTarget = { user_id:'preview', kcal:2000, protein_g:100, carbs_g:250, fat_g:67, source:'manual', rationale:'Fictional sample target for the interactive preview; not a personal recommendation.', version:1, updated_at:'2026-10-22T00:00:00Z' };
/** The public preview uses synthetic, in-memory state and the actual app components.
 * No auth token, health record or provider call is created by any preview action. */
export default function PreviewExperience(){return <ExerciseFavoritesProvider preview><PreviewContents/></ExerciseFavoritesProvider>;}
function PreviewContents(){
 const {colors,styles,preference,setPreference,motionPaused,setMotionPaused}=useAppTheme(); const {reducedMotion}=useAppleDesign();
 const params=useLocalSearchParams<{screen?:string;formDevice?:string;training?:string}>();
 const chat=useThemeStyles(previewChatStyles);const composerInput=useRef<CoachComposerHandle>(null);
 const messagePositions=useRef(new Map<string,number>());
 const [today]=useState(localDate);
 const [tab,setTab]=useState<Tab>('today'),[date,setDate]=useState(today);
 const [plans,setPlanState]=useState<Plan[]>(()=>previewPlans(today,params.training));
 const currentPlans=useRef(plans);
 const setPlans=useCallback((value:Plan[]|((current:Plan[])=>Plan[]))=>{const next=typeof value==='function'?value(currentPlans.current):value;currentPlans.current=next;setPlanState(next);},[]);
 const [marks,setMarks]=useState<PlanProgress[]>([]),[profile,setProfile]=useState<ProfileInput>({});
 const [mealRecords,setMealRecords]=useState<PreviewMealRecord[]>([]),[savedWorkouts,setSavedWorkouts]=useState<FinishedWorkoutSession[]>([]);
 const [journalDate,setJournalDate]=useState(today);
 const milestoneState={progress:selectWorkoutMilestones(savedWorkouts,'preview'),loading:false,error:false,retry:()=>{}};
 const [onboardingRevision,setOnboardingRevision]=useState(0);
 const [panel,setPanel]=useState<Panel>(params.screen==='onboarding'?'onboarding':null),[detail,setDetail]=useState<DayItem|null>(null);
 const [settingsCategory,setSettingsCategory]=useState<AccountCategory|null>(null);
 const [shopping,setShopping]=useState<string[]>([]),[checked,setChecked]=useState<string[]>([]);
 const [presenter,setPresenter]=useState<Presenter>('woman');
 const [draft,setDraft]=useState(''),[messages,setMessages]=useState<{role:'user'|'assistant';text:string}[]>([]),[proposal,setProposal]=useState<'pending'|'accepted'|'rejected'|null>(null);
 const [samplePhoto,setSamplePhoto]=useState(false);
 const [proposalSummary,setProposalSummary]=useState('');
 const [proposalKind,setProposalKind]=useState<'rest'|'shorten'>('shorten');
 const [proposalMinutes,setProposalMinutes]=useState(15);
 const [sampleProposal,setSampleProposal]=useState<CoachProposal|null>(null),[editorOpen,setEditorOpen]=useState(false),[retainedEditor,setRetainedEditor]=useState<EditorSnapshot|undefined>();
 const sampleReceipts=useRef(new Map<string,CoachProposal>());
 const sampleCard=useRef<View>(null),[editorOrigin,setEditorOrigin]=useState<PlanCardAnchor|undefined>();
 const [workout,setWorkoutState]=useState<WorkoutSessionDraft|null>(null),[preparation,setPreparation]=useState<WorkoutRoutine|null>(null),[workoutRows,setWorkoutRows]=useState<DayItem[]>([]),[workoutError,setWorkoutError]=useState('');
 const [preparationEditing,setPreparationEditing]=useState(false);
 const currentWorkout=useRef<WorkoutSessionDraft|null>(null);
 const setWorkout=useCallback((value:WorkoutSessionDraft|null|((current:WorkoutSessionDraft|null)=>WorkoutSessionDraft|null))=>{const next=typeof value==='function'?value(currentWorkout.current):value;currentWorkout.current=next;setWorkoutState(next);},[]);
 const [overview,setOverview]=useState<Plan|null>(null);
 const [energy,setEnergy]=useState<number|null>(null),[checkInRevision,setCheckInRevision]=useState(0);
 const [checkInRecords,setCheckInRecords]=useState<CheckInHistoryRecord[]>([]);
 const [mealSlot,setMealSlot]=useState<MealSlot>('lunch');
 const [newMeal,setNewMeal]=useState(''),[notice,setNotice]=useState(''),[resetConfirm,setResetConfirm]=useState(false);
 const [fade]=useState(()=>new Animated.Value(1)); const scroll=useRef<ScrollView>(null);
 const items=scheduledItems(plans,[],marks);
 const previewIntake=useMemo(()=>previewIntakeForDate(mealRecords,date),[mealRecords,date]);
 useEffect(()=>{fade.stopAnimation();fade.setValue(reducedMotion?1:0.6);const animation=Animated.timing(fade,{toValue:1,duration:reducedMotion?0:220,useNativeDriver:Platform.OS!=='web'});animation.start();scroll.current?.scrollTo({y:0,animated:false});return()=>animation.stop();},[tab,fade,reducedMotion]);
 useEffect(()=>{if(workout?.status!=='active')return;const timer=setInterval(()=>setWorkout(current=>current?advanceWorkout(current,Date.now()):null),1000);return()=>clearInterval(timer);},[workout?.status,setWorkout]);
 useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),5000);return()=>clearTimeout(timer);},[notice]);
 function openJournal(day=today){setJournalDate(journalOpeningDate(day,today));setDetail(null);setPanel('journal');}
 function mark(row:DayItem){
  if(!row.date||!plans.some(plan=>plan.id===row.plan.id&&plan.version===row.plan.version&&!plan.deleted_at)){setNotice('This sample plan changed. Reopen its current version.');return;}
  if(row.plan.kind==='workout'&&(row.date<today||isRestDayItem(row.item))){openJournal(row.date);return;}
  try{const stamp=new Date().toISOString();
   if(row.plan.kind==='meal'){const record=recordPreviewMeal([],row,today,stamp)[0];setMealRecords(current=>current.some(value=>value.id===record.id)?current:[...current,record]);}
   const savedMark=previewPlanMark(row,'done',stamp);setMarks(current=>[...current.filter(value=>value.id!==savedMark.id),savedMark]);
   setNotice(row.plan.kind==='meal'?'Sample intake recorded. Your account food diary is unchanged.':'Sample plan item marked complete; no workout session was recorded.');setDetail(null);
  }catch(error){setNotice(error instanceof Error?error.message:'Check this sample record.');}
 }
 function ask(text:string){setDraft(text);setTab('index');}
 function start(rows:DayItem[]){
  if(workout){setPanel('workout');return;}
  const sourceDate=rows[0]?.date;
  if(!sourceDate){setNotice('Choose a dated sample workout.');return;}
  const state=workoutDayState(items,sourceDate,today),available=new Set(state.remaining.map(previewItemKey));
  const remaining=rows.filter(row=>available.has(previewItemKey(row))&&!isRestDayItem(row.item));
  if(state.historical||state.status==='completed'||state.status==='skipped'){openJournal(sourceDate);return;}
  if(!remaining.length){setNotice('This day has no unfinished movements to start.');return;}
  const routine=routineFromPlanItems(Crypto.randomUUID(),'preview',remaining[0].plan.title,remaining.map(row=>row.item),Crypto.randomUUID);
  setWorkoutRows(remaining);setPreparation(routine);setPreparationEditing(false);preparationIds.current=routine.exercises.map(move=>move.id);setWorkoutError('');setPanel('workout');
 }
 function updateWorkout(change:(draft:WorkoutSessionDraft,now:number)=>WorkoutSessionDraft){const current=currentWorkout.current;if(!current)return false;try{const next=change(current,Date.now());currentWorkout.current=next;setWorkout(next);setWorkoutError('');return next!==current;}catch(error){setWorkoutError(error instanceof Error?error.message:'Check this sample workout.');return false;}}
 function startPrepared(routine:WorkoutRoutine){try{setWorkout({...createWorkout(withAutomaticEnergyReferences(routine),Crypto.randomUUID(),'preview',Date.now()),...workoutBodyDefaults(answersFromProfile(profile))});setPreparation(null);setWorkoutError('');}catch(error){setWorkoutError(error instanceof Error?error.message:'Check the sample workout.');}}
 function saveSampleWorkout(){if(!workout||workout.status!=='review')return;try{
  const result=finishPreviewWorkout(workout,workoutRows,preparationIds.current,plans,marks,new Date().toISOString());
  setSavedWorkouts(current=>current.some(record=>record.id===result.record.id)?current:[result.record,...current]);setMarks(result.marks);
  setWorkout(null);setPreparation(null);setWorkoutRows([]);setPanel(null);setNotice('Sample workout saved to Journal. Actual sets stay in this preview; account records are unchanged.');
 }catch(error){setWorkoutError(error instanceof Error?error.message:'Check the sample workout before saving.');}}
 const preparationIds=useRef<string[]>([]);
 function addShopping(row:DayItem){const names=row.item.recipe?.ingredients.map(i=>`${i.name} · ${i.amount} ${i.unit}`)??[row.item.label];setShopping(current=>Array.from(new Set([...current,...names])));setNotice('Added to your sample shopping list.');setDetail(null);setPanel('shopping');}
 function send(){if(!draft.trim())return;const text=draft.trim();
  if(samplePhoto){if(text.length>2000){setNotice('Keep the photo question within 2,000 characters. Your draft is kept.');return;}setMessages(current=>[...current,{role:'user',text:'[Sample photo: yogurt & berries]\n'+text},{role:'assistant',text:'Sample photo reply: this illustration shows a bowl of yogurt and berries. A photo alone cannot confirm ingredients, portions or nutrition. In your signed-in account, Send shares your selected photo and question for a real AI reply.'}]);setSamplePhoto(false);setDraft('');setNotice('Demonstration only · no photo uploaded or AI request made.');return;}
  const rest=/rest[ -]day|want to rest|rest today/i.test(text),food=!rest&&!/workout|training|session/i.test(text)&&/meal|food|dinner|lunch/i.test(text),minutes=/\b5\s*(?:-| )?min/i.test(text)?5:/\b10\s*(?:-| )?min/i.test(text)?10:15;
  const newDraft=/plan a workout|plan a training|adjust my plan|adjust my current/i.test(text);
  if(newDraft){const next=createSampleProposal();setMessages(current=>[...current,{role:'user',text},{role:'assistant',text:next?'Here is a sample draft. Open it to change the details before saving.':'There is no sample workout to edit today. Open Train to review the schedule.'}]);setProposal(null);setSampleProposal(next);setRetainedEditor(undefined);setDraft('');return;}
  setSampleProposal(null);
  const changeable=workoutDayState(items,today,today);const eligible=!workout&&changeable.remaining.length>0&&changeable.done===0&&changeable.partial===0;
  setMessages(current=>[...current,{role:'user',text},{role:'assistant',text:food?'Sample reply: open Meals to review a recipe or add a meal. No AI request was made.':eligible?rest?'Sample reply: you can review a rest day for today. Other days and saved records stay unchanged.':`Sample reply: review a ${minutes}-minute version of today’s sample workout. This demonstration does not personalize to injury or health details.`:'Sample reply: there is no untouched workout to change today. Finish the active session or view Journal. No AI request was made.'}]);
  if(!food&&eligible){setProposalKind(rest?'rest':'shorten');setProposalMinutes(minutes);setProposalSummary(rest?`${today} · Rest day · other dates unchanged`:`${today} · ${minutes} min · sample movements · other dates unchanged`);setProposal('pending');}else setProposal(null);setDraft('');
 }
 function applyProposal(){const state=workoutDayState(items,today,today);if(workout||state.done||state.partial||!state.remaining.length){setNotice('The sample workout changed. Review its current state before adjusting.');setProposal('rejected');return;}
  const planId=state.rows[0]?.plan.id;setPlans(current=>current.map(plan=>{if(plan.id!==planId||!plan.structured_payload)return plan;const day=plan.structured_payload.items.filter(item=>item.day===today&&!isRestDayItem(item));const keep=proposalKind==='rest'?[]:day.slice(0,Math.min(day.length,proposalMinutes===5?1:proposalMinutes===10?2:3));return {...plan,version:plan.version+1,structured_payload:{...plan.structured_payload,items:[...plan.structured_payload.items.filter(item=>item.day!==today),...(proposalKind==='rest'?[{label:'Rest day',day:today,details:'Sample rest day, explicitly confirmed in this preview.',minutes:0}]:keep.map(item=>({...item,minutes:proposalMinutes/keep.length,exercise:item.exercise?{...item.exercise,sets:1,rest_seconds:0}:undefined})))]}};}));setProposal('accepted');
 }
 function createSampleProposal():CoachProposal|null {
  const plan=currentPlans.current.find(value=>value.kind==='workout'&&!value.deleted_at&&value.structured_payload?.items.some(item=>item.day===today));
  if(!plan?.structured_payload)return null;
  const stamp=new Date().toISOString();
  return {id:Crypto.randomUUID(),user_id:'preview',turn_id:Crypto.randomUUID(),summary:'Editable sample plan',rationale:'Canned demonstration. No AI requests or account saves.',scope:'One synthetic workout plan',status:'pending',results:null,created_at:stamp,decided_at:null,
   changes:[{plan_id:plan.id,expected_version:plan.version,kind:'workout',title:plan.title,instructions:plan.instructions,structured_payload:plan.structured_payload,before:{id:plan.id,title:plan.title,kind:plan.kind,instructions:plan.instructions,version:plan.version,structured_payload:plan.structured_payload}}]};
 }
 function openSampleEditor(origin?:PlanCardAnchor){
  if(!sampleProposal&&!retainedEditor){const next=createSampleProposal();if(!next){setNotice('There is no sample workout to edit today.');return;}setSampleProposal(next);}
  if(origin){setEditorOrigin(origin);setEditorOpen(true);}
  else if(sampleCard.current?.measureInWindow)sampleCard.current.measureInWindow((x,y,width,height)=>{setEditorOrigin({x,y,width,height});setEditorOpen(true);});
  else{setEditorOrigin(undefined);setEditorOpen(true);}
 }
 async function askSampleEditor(source:CoachProposal,changes:EditablePlanChange[],message:string,requestId:string,signal:AbortSignal):Promise<CoachResult>{
  if(signal.aborted)throw new Error('Sample update cancelled.');
  // A brief local delay exposes the real editor's cancellable updating state.
  await new Promise<void>((resolve,reject)=>{const abort=()=>{clearTimeout(timer);reject(new Error('Sample update cancelled.'));};const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},650);signal.addEventListener('abort',abort,{once:true});});
  if(signal.aborted)throw new Error('Sample update cancelled.');
  const command=message.trim().toLowerCase().replace(/[.!?]+$/,'');
  let reply='Sample only: try “make lighter” or “add push-up”. This request made no changes; your manual edits are kept.';
  let updated:CoachProposal|null=null;
  if((command==='make lighter'||command==='add push-up')&&source.user_id==='preview'&&changes.length===1&&source.changes.length===1&&changes[0].plan_id===source.changes[0].plan_id){
   const change=changes[0],rows=change.structured_payload.items;
   let next=rows;
   if(command==='make lighter'){
    const hasLoad=rows.some(row=>(row.exercise?.load_kg??0)>0);
    next=rows.map(row=>{const exercise=row.exercise;if(!exercise)return row;if(hasLoad){if(!exercise.load_kg)return row;return {...row,exercise:{...exercise,load_kg:Math.round(exercise.load_kg*80)/100,...(exercise.load?{load:{...exercise.load,source:'user' as const,historySessionId:null,guidance:'User-selected sample preset: 20% lighter. Confirm separately for a real session.'}}:{})}};}
     return {...row,exercise:{...exercise,reps:exercise.reps===null?null:Math.max(1,exercise.reps-2)}};});
    reply=hasLoad?'Canned sample: entered weights reduced by 20%; your other edits are kept.':'Canned sample: two fewer reps per movement; your other edits are kept.';
   }else{
    const exercise=findExercise('push_up');
    if(exercise&&rows.length<30&&!rows.some(row=>row.exercise?.exercise_id===exercise.id)){
     next=[...rows,{label:exercise.nameEn,day:rows[0]?.day??today,details:'Canned sample movement. Review before saving.',minutes:null,exercise:{exercise_id:exercise.id,catalog_version:exerciseCatalog.catalogVersion,sets:2,reps:8,rest_seconds:45,load_kg:0,side:'both'}}];reply='Canned sample: push-up added; your manual edits are kept.';
    }else reply='Sample unchanged: push-up is already in this draft, or the draft has reached 30 movements. Your manual edits are kept.';
   }
   if(next!==rows)updated={...source,id:Crypto.randomUUID(),turn_id:requestId,summary:reply,status:'pending',results:null,decided_at:null,changes:[{...source.changes[0],...change,structured_payload:{...change.structured_payload,items:next}}]};
  }
  const stamp=new Date().toISOString();
  return {proposal:updated,turn:{id:requestId,user_id:'preview',user_message:message,focus_plan_id:source.changes[0]?.plan_id??null,assistant_message:reply,status:'completed',proposal_id:updated?.id??null,error_code:null,created_at:stamp,updated_at:stamp}};
 }
 async function saveSampleEditor(source:CoachProposal,changes:EditablePlanChange[]):Promise<CoachProposal>{
  const receipt=sampleReceipts.current.get(source.id);if(receipt)return receipt;
  if(source.user_id!=='preview'||source.status!=='pending'||source.changes.length!==1||changes.length!==1||changes[0].plan_id!==source.changes[0].plan_id)throw new Error('Open a current sample plan before saving.');
  const base=source.changes[0],plan=currentPlans.current.find(value=>value.id===base.plan_id&&!value.deleted_at);
  if(!plan||plan.kind!=='workout'||plan.version!==base.expected_version)throw new Error('The sample plan changed. Close this draft and review its latest version.');
  if(currentWorkout.current)throw new Error('Finish the active sample workout before editing its plan.');
  const stamp=new Date().toISOString(),change=changes[0];
  const saved:CoachProposal={...source,status:'accepted',decided_at:stamp,changes:[{...base,...change}],results:[{plan_id:plan.id,version:plan.version+1}]};
  setPlans(current=>current.map(value=>value.id===plan.id?{...value,title:change.title,instructions:change.instructions,structured_payload:change.structured_payload,version:value.version+1,updated_at:stamp}:value));
  sampleReceipts.current.set(source.id,saved);return saved;
 }
 const reset=useCallback(()=>{setPlans(previewPlans(today,params.training));setMarks([]);setMealRecords([]);setSavedWorkouts([]);setJournalDate(today);setProfile({});setShopping([]);setChecked([]);setMessages([]);setDraft('');setProposal(null);setSampleProposal(null);setEditorOpen(false);setRetainedEditor(undefined);sampleReceipts.current.clear();setWorkout(null);setPreparation(null);setWorkoutRows([]);setWorkoutError('');setDate(today);setTab('today');setPanel(null);setDetail(null);setResetConfirm(false);setSamplePhoto(false);setPresenter('woman');setNewMeal('');setProposalSummary('');setProposalKind('shorten');setProposalMinutes(15);setEnergy(null);setCheckInRecords([]);setCheckInRevision(value=>value+1);setNotice('Sample restored.');},[today,setWorkout,setPlans,params.training]);
 useEffect(()=>{
  if(Platform.OS!=='web'||typeof window==='undefined'||window.parent===window)return;
  const receive=(event:MessageEvent)=>{
   if(event.origin!==window.location.origin||event.source!==window.parent||event.data?.type!=='forme-preview-control')return;
   if(event.data.action==='appearance'&&['system','light','dark'].includes(event.data.value)){
    void setPreference(event.data.value).catch(()=>setNotice('Appearance could not save. Try again.'));
   }
   if(event.data.action==='start-onboarding'){
    reset();setNotice('');setOnboardingRevision(value=>value+1);setPanel('onboarding');
   }
  };
  window.addEventListener('message',receive);
  window.parent.postMessage({type:'forme-preview-ready'},window.location.origin);
  return()=>window.removeEventListener('message',receive);
 },[reset,setPreference]);
 const row=(title:string,onPress:()=>void,sub?:string)=><MotionPressable accessibilityRole="button" onPress={onPress} style={[ui.row,{borderColor:colors.line}]}><View style={{flex:1,gap:4}}><Text style={styles.body}>{title}</Text>{sub&&<Text style={styles.footnote}>{sub}</Text>}</View><NavigationSymbol name="chevronRight" color={colors.muted} size={18}/></MotionPressable>;
 const activeWorkout=workout?<Button title={`Continue workout · ${Math.floor(workout.activeMs/60000)} min`} secondary onPress={()=>setPanel('workout')}/>:undefined;
 function openOverview(kind:'meal'|'workout'){setOverview(plans.find(plan=>plan.kind===kind&&plan.structured_payload?.items.some(item=>item.day===date))??plans.find(plan=>plan.kind===kind)??null);setPanel('plan');}
 function openMeal(day:string,slot:MealSlot){setDate(day);setMealSlot(slot);setPanel('meal');}
 const common={items,date:today,ready:true,busy:false,workoutReady:true,goal:answersFromProfile(profile).goal,onGoal:()=>setPanel('onboarding'),onSmallerStep:()=>ask('I only have 5 minutes today.'),onItem:setDetail,onComplete:mark,onStart:start,onPlan:()=>setTab('train'),onAskCoach:()=>ask('Help me shape a day that fits my goal.'),onLogMeal:()=>{setTab('meals');setDate(today);setNotice('Mark a sample meal eaten to add its intake to this preview Journal.');},onUnplannedWorkout:()=>setTab('train'),activeWorkout};
 const liveWorkout=workout?<WorkoutSessionScreen preview session={workout} elapsedSeconds={Math.floor(workout.activeMs/1000)} restRemainingSeconds={Math.ceil((workout.rest?.remainingMs??0)/1000)} estimatedKcal={summarizeWorkout(workout.exercises,workout.bodyMassKg,workout.energyReferenceConfirmed).kcal} error={workoutError}
  onFeedback={async(exercise,set,feedback)=>updateWorkout(draft=>{const input=workoutFeedbackInput(draft,exercise,set,feedback,Crypto.randomUUID());const source=draft.exercises.find(row=>row.id===exercise)!.sets.find(row=>row.id===set)!;return applyWorkoutFeedback(draft,input,workoutSetSnapshot(source));})}
  onConfirmLoadAdjustment={proposal=>updateWorkout((draft,now)=>confirmWorkoutLoadAdjustment(draft,proposal,now))}
  onUpdateSet={(exercise,set,patch)=>updateWorkout((draft,now)=>withAutomaticEnergyReferences(updateWorkoutSet(draft,exercise,set,patch,now)))}
  onToggleSet={(exercise,set)=>updateWorkout((draft,now)=>toggleWorkoutSet(draft,exercise,set,now))}
  onCompleteExercise={exercise=>updateWorkout((draft,now)=>completeWorkoutExercise(draft,exercise,now))}
  onSelectExercise={exercise=>updateWorkout((draft,now)=>selectWorkoutExercise(draft,exercise,now))}
  onAddSet={(id,kind)=>updateWorkout((draft,now)=>addWorkoutSet(draft,id,kind,now,Crypto.randomUUID))}
  onRemoveSet={(exercise,set)=>updateWorkout((draft,now)=>removeWorkoutSet(draft,exercise,set,now))}
  onRestoreSet={(exercise,set,index,reference)=>updateWorkout((draft,now)=>restoreWorkoutSet(draft,exercise,set,index,now,reference))}
  onSwapExercise={(exercise,replacement)=>updateWorkout((draft,now)=>swapWorkoutExercise(draft,exercise,replacement,exerciseCatalog.catalogVersion,replacement.nameEn,now,Crypto.randomUUID))}
  onExerciseNoteChange={(id,note)=>updateWorkout((draft,now)=>{const next=advanceWorkout(draft,now);return {...next,exercises:next.exercises.map(exercise=>exercise.id===id?{...exercise,note}:exercise)};})}
  onEnergyReferenceChange={(id,energyReferenceId)=>updateWorkout((draft,now)=>{const next=advanceWorkout(draft,now);return {...next,exercises:next.exercises.map(exercise=>exercise.id===id?{...exercise,energyReferenceId}:exercise)};})}
  onBodyMassChange={bodyMassKg=>updateWorkout((draft,now)=>({...advanceWorkout(draft,now),bodyMassKg}))}
  onEnergyReferenceConfirmedChange={energyReferenceConfirmed=>updateWorkout((draft,now)=>({...advanceWorkout(draft,now),energyReferenceConfirmed}))}
  onSessionNoteChange={note=>updateWorkout((draft,now)=>({...advanceWorkout(draft,now),note}))}
  onAdjustRest={seconds=>updateWorkout((draft,now)=>adjustWorkoutRest(draft,seconds,now))}
  onSkipRest={()=>updateWorkout((draft,now)=>({...advanceWorkout(draft,now),rest:null}))}
  onPauseResume={()=>updateWorkout((draft,now)=>changeWorkoutStatus(draft,draft.status==='active'?'paused':'active',now))}
  onReview={()=>updateWorkout((draft,now)=>{const next=advanceWorkout(draft,now);if(!workoutReadyToFinish(next))throw new Error('Complete at least one set and check unfinished inputs before reviewing.');return changeWorkoutStatus(next,'review',now);})}
  onResume={()=>updateWorkout((draft,now)=>changeWorkoutStatus(draft,'active',now))}
  onSave={saveSampleWorkout} onDiscard={()=>{setWorkout(null);setPreparation(null);setPanel(null);}} onMinimize={()=>setPanel(null)}
 />:null;
 return <PresenterContext.Provider value={presenter}><SafeAreaView edges={['top','left','right']} style={styles.safe}>
  <AmbientBackground/>
  {!params.formDevice&&<View style={[ui.previewBar,{borderColor:colors.line}]}><Text style={[styles.footnote,{fontSize:11}]}>Interactive sample</Text><MotionPressable accessibilityRole="button" accessibilityLabel="Open preview controls" onPress={()=>setPanel('settings')} style={{minHeight:36,justifyContent:'center'}}><Text style={[styles.footnote,{fontSize:11,color:colors.accent}]}>Appearance & reset</Text></MotionPressable></View>}
  <Animated.View style={{flex:1,minHeight:0,opacity:fade}}>
   {tab==='index'&&<CoachConversationHeader entries={messages.map((message,i)=>({id:String(i),text:message.text})).filter((_,i)=>messages[i].role==='user')}
    onHistory={id=>scroll.current?.scrollTo({y:messagePositions.current.get(id)??0,animated:false})}
    onAbout={()=>setNotice('Interactive sample · canned replies. Real AI, voice and photo features require your signed-in account.')}
    onRefresh={()=>setNotice('This local sample is up to date. Reloading resets the conversation.')}/>}

   <ScrollView ref={scroll} style={{flex:1,minHeight:0}} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={[ui.page,{paddingBottom:tab==='index'?20:116},tab==='index'&&{flexGrow:1,gap:18}]} >
    {Boolean(notice)&&<Text accessibilityLiveRegion="polite" style={[styles.footnote,{color:colors.accent}]}>{notice}</Text>}
    {tab==='today'&&<><TodayHome {...common} milestone={<NextMilestoneCard {...milestoneState}/>} checkIn={<CheckInCard key={checkInRevision} compact checkedInToday={energy!==null} todayEnergy={energy} ready onCheckIn={value=>{setEnergy(value);const day=new Date().toISOString().slice(0,10);setCheckInRecords(current=>[...current.filter(record=>record.day!==day),{day,energy:value}]);return true;}} onAskCoach={ask} onHistory={()=>setPanel('checkin-history')}/>} /><RecoverySupport energy={energy} date={today} hasTraining={workoutDayState(items,today,today).remaining.length>0} onAskCoach={ask} onReminders={()=>setPanel('reminders')} /><JournalCard onPress={()=>openJournal(today)}/></>}
    {tab==='meals'&&<><MealsHome items={items} date={date} today={today} onDate={setDate} ready busy={false} refreshKey={0} onItem={setDetail} onMarkEaten={mark} onPlanMeal={openMeal} onAddFood={openMeal} onSetTargets={()=>setNotice('This is a fictional sample target. Set a personal target in your account.')} onAskCoach={ask} onAddToShopping={addShopping} shoppingAdded={[]} onOpenShopping={()=>setPanel('shopping')} preview previewTarget={previewTarget} previewIntake={previewIntake}/>{row('Meal plan overview',()=>openOverview('meal'),'One date at a time')}</>}
    {tab==='train'&&<><TrainHome items={items} date={date} todayDate={today} onDate={setDate} ready busy={false} workoutReady onStart={start} onItem={setDetail} onComplete={mark} onHistory={openJournal} onAskCoach={ask} activeWorkout={activeWorkout} preview/>{row('Training plan overview',()=>openOverview('workout'),'Movements and rest days')}{row('Exercise presenter',()=>setPresenter(p=>p==='woman'?'man':'woman'),presenter==='woman'?'Woman · tap to switch':'Man · tap to switch')}</>}
    {tab==='index'&&<>
      {!messages.length&&<CoachWelcome onPlan={()=>{setDraft('Plan a workout using my goal and preferences.');composerInput.current?.focus();}} onPhoto={()=>setPanel('photo')}/>}
      {messages.map((message,i)=><View key={i} onLayout={event=>messagePositions.current.set(String(i),event.nativeEvent.layout.y)} style={message.role==='user'?chat.userBubble:chat.assistantBubble}>{message.role==='user'?<Text selectable style={chat.userText}>{message.text}</Text>:<CoachMessage text={message.text}/>}</View>)}
      {proposal&&<Card><Text style={styles.title}>{proposalKind==='rest'?'A sample rest day.':'A little lighter.'}</Text><Text style={styles.body}>{proposalSummary}</Text>{proposal==='pending'?<><Button title="Update sample plan" onPress={applyProposal}/><Button title="Keep current plan" secondary onPress={()=>setProposal('rejected')}/><Text style={styles.footnote}>Preset sample change · today only · changes after confirmation.</Text></>:<Text accessibilityLiveRegion="polite" style={styles.footnote}>{proposal==='accepted'?'Sample plan updated.':'Current plan kept.'}</Text>}</Card>}
      {sampleProposal&&<View ref={sampleCard} collapsable={false}><ProposalCard proposal={sampleProposal} busy={false} hasLocalDraft={Boolean(retainedEditor)} onAccept={()=>{}} onReject={()=>{setSampleProposal(current=>current?{...current,status:'rejected'}:current);setRetainedEditor(undefined);}} onModify={openSampleEditor} onOpenSavedPlan={change=>{const first=change.structured_payload?.items.map(item=>item.day.trim()).filter(day=>parseLocalDate(day)).sort()[0];setTab('train');setDate(first??today);}}/>{retainedEditor&&<Button title="Resume sample draft" secondary onPress={()=>openSampleEditor()}/>}</View>}
    </>}
    {tab==='me'&&<><Text style={styles.heroTitle}>Your space.</Text><Text style={styles.footnote}>{answersFromProfile(profile).goal||'One small step at a time.'}</Text><BadgeCollection compact {...milestoneState}/><JournalCard onPress={()=>openJournal(today)}/><Card>{row('Plans',()=>setPanel('subscription'),'Free & Plus · Compare plans')}</Card><Text style={styles.title}>App & account</Text><AccountCategories onOpen={category=>{setSettingsCategory(category);setPanel('settings');}}/></>}
   </ScrollView>
   {tab==='index'&&<View style={chat.composerArea}>
    {samplePhoto&&<Card><View style={[styles.row,{gap:12}]}><PlanFoodImage name="yogurt & berries" width={64} height={64}/><View style={{flex:1}}><Text style={styles.label}>Sample photo attached</Text><Text style={styles.footnote}>Write a question, then Send.</Text></View><Button title="Remove" secondary onPress={()=>setSamplePhoto(false)}/></View><Text style={styles.footnote}>Preview only. Your camera and photo library stay closed.</Text></Card>}
    <CoachComposer ref={composerInput} value={draft} onChangeText={setDraft} onSend={send} editable canSend={Boolean(draft.trim())&&(!samplePhoto||draft.trim().length<=2000)} busy={false} retry={false} sendAccessibilityLabel={samplePhoto?'Send sample photo and question':undefined}
     leadingAccessory={<MotionPressable accessibilityRole="button" accessibilityLabel="Preview attachments" onPress={()=>setPanel('photo')} style={chat.accessory}><NavigationSymbol name="plus" color={colors.ink} size={23}/></MotionPressable>}/>
    <Text style={chat.sampleNote}>Sample conversation · canned replies · no AI requests</Text>
   </View>}
  </Animated.View>
  <View style={ui.dock}><FormeDock active={tab} onSelect={name=>{setTab(name as Tab);setNotice('');}}/></View>
  {editorOpen&&sampleProposal&&<CoachPlanEditor origin={editorOrigin} proposal={sampleProposal} retained={retainedEditor} onAsk={askSampleEditor} onReply={result=>{if(result.proposal)setSampleProposal(result.proposal);}} onSave={saveSampleEditor} onClose={retained=>{setRetainedEditor(retained);setEditorOpen(false);}} onSaved={saved=>{setSampleProposal(saved);setRetainedEditor(undefined);setEditorOpen(false);setNotice('Sample plan saved locally. Your account is unchanged.');}}/>}
  <Modal visible={Boolean(panel||detail)} transparent={false} animationType={reducedMotion?'none':'slide'} onRequestClose={()=>{setPanel(null);setDetail(null);}}><SafeAreaView style={styles.safe}>
   {panel!=='onboarding'&&panel!=='subscription'&&panel!=='checkin-history'&&!(panel==='workout'&&workout)&&<View style={[ui.modalHeader,{borderColor:colors.line}]}><Text style={[styles.wordmark,{fontSize:24}]}>Forme</Text><Button title="Close" secondary onPress={()=>{setPanel(null);setDetail(null);}}/></View>}
   {panel==='subscription'?<SubscriptionPlans onBack={()=>{setPanel(null);setTab('me');}}/>:panel==='checkin-history'?<CheckInHistory ownerKey="preview" records={checkInRecords} preview onClose={()=>setPanel(null)}/>:panel==='onboarding'?<Onboarding key={onboardingRevision} demo={{initialProfile:profile,onSave:async patch=>{setProfile(current=>({...current,...patch}));const choice=presenterFromProfile({...profile,...patch});if(choice!=='none')setPresenter(choice);}}} onComplete={()=>{setPanel(null);setTab('today');setNotice('Preferences saved. Explore your sample plans.');}} onCancel={()=>setPanel(null)}/>:panel==='workout'&&workout?liveWorkout:<ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.page}>
    {detail&&<><Text style={styles.heroTitle}>{detail.item.label}</Text>{detail.plan.kind==='meal'?<><PlanFoodImage name={detail.item.label} recipe={detail.item.recipe} width="100%" height={220}/><MealRecipeDetails details={detail.item.details} mealName={detail.item.label} recipe={detail.item.recipe} food={detail.item.food} onAddToShopping={()=>addShopping(detail)}/>{detail.date&&detail.date<=today&&<Button title={mealRecords.some(record=>record.id===previewItemKey(detail))?'Eaten':'Mark eaten'} disabled={mealRecords.some(record=>record.id===previewItemKey(detail))} onPress={()=>mark(detail)}/>}</>:<>{row('Switch presenter',()=>setPresenter(p=>p==='woman'?'man':'woman'),presenter)}{detail.item.exercise&&findExercise(detail.item.exercise.exercise_id,detail.item.exercise.catalog_version)&&<ExerciseReferenceDetails exercise={findExercise(detail.item.exercise.exercise_id,detail.item.exercise.catalog_version)!}/>}<Button title="View day in Journal" secondary onPress={()=>openJournal(detail.date??today)}/></>}</>}
    {panel==='photo'&&<><Text style={styles.heroTitle}>Ask about a photo.</Text><Text style={styles.body}>Choose a sample to try the flow. No camera, photo library or AI service is used in this preview.</Text><Card><PlanFoodImage name="yogurt & berries" width="100%" height={180}/><Button title="Use sample photo" onPress={()=>{setSamplePhoto(true);setPanel(null);setNotice('Sample attached. Add your question in Message, then Send.');composerInput.current?.focus();}}/></Card></>}
    {panel==='settings'&&<>
      {settingsCategory&&<Button title="All settings" secondary onPress={()=>setSettingsCategory(null)}/>}
      <Text style={styles.heroTitle}>{accountCategories.find(item=>item.id===settingsCategory)?.title??'App & account'}</Text>
      {!settingsCategory&&<AccountCategories onOpen={setSettingsCategory}/>}
      {settingsCategory==='you'&&<Card>{row('Your preferences',()=>setPanel('onboarding'),'Your training starting point')}</Card>}
      {settingsCategory==='app'&&<>
        <Card><Text style={styles.title}>Appearance</Text><View style={[styles.row,{flexWrap:'wrap',gap:8}]}>{(['time','system','light','dark'] as const).map(value=><Button key={value} title={(value==='time'?'Follow time':value==='system'?'System':value==='light'?'Light':'Dark')+(preference===value?' · selected':'')} secondary={preference!==value} onPress={()=>void setPreference(value).catch(()=>setNotice('Appearance could not save. Try again.'))}/>)}</View><MotionPressable accessibilityRole="switch" accessibilityLabel="Pause ambient motion" accessibilityState={{checked:motionPaused}} onPress={()=>setMotionPaused(!motionPaused)} style={[ui.row,{borderColor:colors.line}]}><Text style={[styles.body,{flex:1}]}>Pause ambient motion</Text><Text style={styles.footnote}>{motionPaused?'On':'Off'}</Text></MotionPressable></Card>
        <Card><Text style={styles.title}>Exercise presenter</Text><View style={styles.row}>{(['woman','man'] as const).map(value=><MotionPressable key={value} accessibilityRole="radio" accessibilityState={{checked:presenter===value}} onPress={()=>setPresenter(value)} style={{flex:1,gap:8,padding:8,borderRadius:20,backgroundColor:presenter===value?colors.accentContainer:colors.surfaceContainer,alignItems:'center'}}><ExerciseThumbnail exerciseId="presenter" width={110} height={126} presenter={value}/><Text style={[styles.label,{textAlign:'center',color:presenter===value?colors.onAccentContainer:colors.ink}]}>{value==='woman'?'Woman':'Man'}</Text></MotionPressable>)}</View></Card>
        <Card>{row('Reminders',()=>setPanel('reminders'),'Preview only')}</Card>
      </>}
      {settingsCategory==='health'&&<Card><Text style={styles.title}>Health & watch connections</Text><Text style={styles.body}>Apple Health, Health Connect and watch training are not connected in this version.</Text></Card>}
      {settingsCategory==='privacy'&&<Card><Text style={styles.title}>Your account stays unchanged</Text><Text style={styles.body}>This preview uses fictional, in-memory records. Account consent and deletion controls are available after signing in.</Text><PrivacyNotice/></Card>}
      {settingsCategory==='help'&&<><Card>{row('Compare Free & Plus',()=>setPanel('subscription'))}<PrivacyNotice/></Card><Card><Text style={styles.footnote}>Sample data only. Resetting this preview does not alter your account.</Text><Button title={resetConfirm?'Confirm reset sample':'Reset sample'} secondary onPress={()=>resetConfirm?reset():setResetConfirm(true)}/></Card></>}
    </>}
    {panel==='reminders'&&<RemindersCenter preview checkedIn={energy!==null} onToday={()=>{setPanel(null);setTab('today');scroll.current?.scrollTo({y:0,animated:false});}} onTrain={()=>{setPanel(null);setTab('train');setDate(today);}}/>}
    {panel==='journal'&&<PreviewJournal date={journalDate} today={today} onDate={day=>setJournalDate(journalOpeningDate(day,today))} meals={mealRecords} workouts={savedWorkouts} target={previewTarget} items={items} energy={energy}/>}
    {panel==='shopping'&&<><Text style={styles.heroTitle}>Shopping list</Text>{!shopping.length?<Text style={styles.body}>Open a meal and add its ingredients.</Text>:shopping.map(name=><MotionPressable key={name} accessibilityRole="checkbox" accessibilityState={{checked:checked.includes(name)}} onPress={()=>setChecked(old=>old.includes(name)?old.filter(n=>n!==name):[...old,name])} style={[ui.row,{borderColor:colors.line}]}><View style={{width:22,height:22,borderRadius:7,borderWidth:1,borderColor:colors.accent,backgroundColor:checked.includes(name)?colors.accent:'transparent'}}/><Text style={[styles.body,{flex:1,textDecorationLine:checked.includes(name)?'line-through':'none'}]}>{name}</Text></MotionPressable>)}</>}
    {panel==='meal'&&<><Text style={styles.heroTitle}>Add a meal</Text><Text style={styles.footnote}>{date} · {mealSlot} · Sample plan</Text><Field label="Meal name" value={newMeal} onChangeText={setNewMeal}/><Button title="Add to sample plan" disabled={!newMeal.trim()} onPress={()=>{setPlans(current=>[...current,{id:`sample-${Date.now()}`,kind:'meal',title:'Your meal',version:1,updated_at:new Date().toISOString(),instructions:'Sample custom meal',structured_payload:{schema_version:1,period:'One day',time_commitment:'',expectations:'',items:[{label:newMeal.trim(),day:date,details:`${mealSlot.charAt(0).toUpperCase()+mealSlot.slice(1)} · Planned`,minutes:null}]}}]);setNewMeal('');setPanel(null);}}/></>}
    {panel==='workout'&&preparation&&<><Text style={styles.footnote}>Sample workout · changes stay in this preview</Text>{Boolean(workoutError)&&<Text accessibilityRole="alert" style={{color:colors.error}}>{workoutError}</Text>}{preparationEditing?<RoutineEditor initial={preparation} mode="session" busy={false} onSave={startPrepared} onCancel={()=>setPreparationEditing(false)}/>:<WorkoutPreparation routine={preparation} onStart={()=>startPrepared(preparation)} onEdit={()=>setPreparationEditing(true)} onCancel={()=>setPanel(null)}/>}</>}
    {panel==='plan'&&overview&&<PlanOverview plan={overview} version={overview.version} initialDate={date}/>}
   </ScrollView>}
  </SafeAreaView></Modal>
 </SafeAreaView></PresenterContext.Provider>;
}
const ui=StyleSheet.create({page:{padding:22,gap:22,maxWidth:720,width:'100%',alignSelf:'center',paddingBottom:40},previewBar:{paddingHorizontal:22,minHeight:36,flexDirection:'row',justifyContent:'space-between',alignItems:'center',borderBottomWidth:StyleSheet.hairlineWidth},row:{minHeight:60,paddingVertical:14,flexDirection:'row',alignItems:'center',gap:14,borderBottomWidth:StyleSheet.hairlineWidth},dock:{position:'absolute',left:10,right:10,bottom:8},modalHeader:{paddingHorizontal:20,paddingVertical:10,flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderBottomWidth:StyleSheet.hairlineWidth}});

const previewChatStyles=(colors:import('../theme').AppColors,target:number)=>({
 userBubble:{alignSelf:'flex-end',maxWidth:'90%',padding:16,borderRadius:22,borderBottomRightRadius:7,backgroundColor:colors.accentContainer},
 userText:{fontSize:16,lineHeight:26,color:colors.onAccentContainer},
 assistantBubble:{alignSelf:'stretch',padding:16,borderRadius:22,borderTopLeftRadius:7,backgroundColor:colors.soft},
 composerArea:{paddingHorizontal:22,paddingTop:8,paddingBottom:98,gap:6,maxWidth:720,width:'100%',alignSelf:'center'},
 accessory:{width:target,height:target,alignItems:'center',justifyContent:'center'},
 sampleNote:{fontSize:10,lineHeight:15,textAlign:'center',color:colors.muted},
} as const);
