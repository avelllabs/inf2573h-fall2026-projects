import {useI18n} from '../../lib/i18n';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { router, useFocusEffect } from 'expo-router';
import { Button, Card, Message, errorText } from '../../components/ui';
import { loadDashboard, type Dashboard } from '../../lib/api';
import { acceptEditedProposal, acceptProposal, deleteCoachSession, loadCoachHistory, rejectProposal, sendCoach, type CoachHistory, type CoachProposal, type CoachRequest, type CoachResult, type CoachTurn } from '../../lib/coach';
import { useSession } from '../../lib/session';
import { requestReminderResync } from '../../lib/notifications';
import { typography, useAppTheme, useThemeStyles, type AppColors } from '../../theme';
import ProposalCard from './ProposalCard';
import { CoachConversationHeader, CoachWelcome } from '../../components/CoachConversation';
import { CoachActivity } from '../../components/CoachActivity';
import { CoachMessage } from '../../components/CoachMessage';
import {useProfile} from '../../lib/profile';
import { mergeCoachReceipt } from '../../lib/coach-history';
import { CoachComposer, type CoachComposerHandle } from '../../components/CoachComposer';
import { ChatMediaComposer } from '../../components/ChatMediaComposer';
import { useChatTextSize } from '../../lib/use-chat-text-size';
import { requestBodyAdvice, putBodyReview, getBodyReview, clearBodyReview } from '../../lib/body-advice';
import { BODY_MEASUREMENT_KEYS } from '../../../../shared/body';
import type { BodyAdviceResult } from '../../../../shared/body-advice';
import { localDate } from '../../lib/journal-data';
import { coachRequestActivity } from '../../lib/chat-activity';
import { MotionPressable } from '../../components/MotionPressable';
import { useAppleDesign } from '../../lib/apple-design';
import CoachPlanEditor, { type EditorSnapshot } from './CoachPlanEditor';
import { AmbientBackground } from '../../components/AmbientBackground';
import type { PlanCardAnchor } from './plan-editor-draft';
import { photoReferenceDraft } from '../../lib/coach-photo-reference';

/** initialDraft only pre-fills the composer; nothing is sent until the user presses Send. */
export default function CoachScreen({initialFocusPlanId,initialDraft}:{initialFocusPlanId?:string;initialDraft?:string}){
 const {t,locale}=useI18n();
 const {colors,styles}=useAppTheme(); const chat=useThemeStyles(createChatStyles);
 const {reducedMotion}=useAppleDesign();
 const {profile}=useProfile();
 const {session}=useSession();
 const {scale:textScale}=useChatTextSize();
 const [history,setHistory]=useState<CoachHistory>({turns:[],proposals:[]});
 const [dashboard,setDashboard]=useState<Dashboard|null>(null);
 const [loaded,setLoaded]=useState(false);
 const [loading,setLoading]=useState(true);
 const [historyLoadError,setHistoryLoadError]=useState('');
 const [busy,setBusy]=useState(false);
 const [sending,setSending]=useState(false);
 const [requestPhase,setRequestPhase]=useState<'reply'|'refresh'|null>(null);
 const operation=useRef(false);
 const historyGeneration=useRef(0);
 const conversationId=useRef<string|undefined>(undefined),requestGeneration=useRef(0),coachAbort=useRef<AbortController|null>(null);
 const [notice,setNotice]=useState('');
 const [failed,setFailed]=useState(false);
 const [composer,setComposer]=useState(initialFocusPlanId?t("I would like to adjust this plan. ","我想调整这份计划。"):(initialDraft??'').slice(0,2000));
 const [focusPlanId,setFocusPlanId]=useState<string|undefined>(initialFocusPlanId);
 const [retry,setRetry]=useState<CoachRequest|null>(null);
 const [introSeen,setIntroSeen]=useState<boolean|null>(null);
 const [showAbout,setShowAbout]=useState(false);
 const [editor,setEditor]=useState<{anchor:string;proposal:CoachProposal;origin?:PlanCardAnchor}|null>(null);
 const [editorDrafts,setEditorDrafts]=useState<Record<string,EditorSnapshot>>({});
 const [cardReceipts,setCardReceipts]=useState<Record<string,CoachProposal>>({});
 const [bodyMode,setBodyMode]=useState(false),[bodyWorking,setBodyWorking]=useState(false),[mediaBusy,setMediaBusy]=useState(false);
 const [bodyReply,setBodyReply]=useState<{message:string;result:BodyAdviceResult;reviewId:string|null}|null>(null);
 const [celebrating,setCelebrating]=useState(false);const celebrationTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [imageReplies,setImageReplies]=useState<{id:string;question:string;text:string;created_at:string}[]>([]);
 const [openPhotoSignal,setOpenPhotoSignal]=useState(0);
 const bodyRequest=useRef<AbortController|null>(null);
 const input=useRef<CoachComposerHandle>(null);
 const scroll=useRef<ScrollView>(null);
 const targetTurn=useRef<string|null>(null);
 const turnPositions=useRef(new Map<string,number>());
 const firstLoad=useRef(true);
 const proposalPositions=useRef(new Map<string,{turnId:string;offset:number}>());
 const targetProposal=useRef<string|null>(null);
 const introKey='form.coach-introduction.v1.'+(session?.user.id??'signed-out');
 useEffect(()=>()=>{requestGeneration.current++;historyGeneration.current++;coachAbort.current?.abort();bodyRequest.current?.abort();bodyRequest.current=null;if(celebrationTimer.current)clearTimeout(celebrationTimer.current);},[]);
 // MainLayout keys the authenticated navigator by user ID, clearing this local state on account change.
 useFocusEffect(useCallback(()=>{if(bodyReply?.reviewId&&session?.user.id&&!getBodyReview(session.user.id,bodyReply.reviewId))setBodyReply(null);},[bodyReply,session]));

 useEffect(()=>{let active=true;AsyncStorage.getItem(introKey).then(value=>{if(active)setIntroSeen(value==='seen'||Boolean(profile?.onboarding_completed_at));}).catch(()=>{if(active)setIntroSeen(false);});return()=>{active=false;};},[introKey,profile?.onboarding_completed_at]);
 useFocusEffect(useCallback(()=>{
  let active=true;const generation=++historyGeneration.current;setLoading(true);
  // The optional focused-plan title must not hold the conversation behind unrelated record reads.
  void loadDashboard().then(records=>{if(active&&generation===historyGeneration.current)setDashboard(records);}).catch(()=>{});
  loadCoachHistory(conversationId.current).then(conversation=>{if(active&&generation===historyGeneration.current){conversationId.current=conversation.activeSessionId??conversationId.current;if(firstLoad.current){targetTurn.current=conversation.turns.at(-1)?.id??null;firstLoad.current=false;}setHistory(conversation);setLoaded(true);setHistoryLoadError('');}}).catch(error=>{if(active&&generation===historyGeneration.current)setHistoryLoadError(errorText(error));}).finally(()=>{if(active&&generation===historyGeneration.current)setLoading(false);});
  return()=>{active=false;};
 },[]));

 useEffect(()=>{
  if(introSeen!==true||showAbout||!loaded)return;
  const frame=requestAnimationFrame(()=>{
   const id=targetTurn.current;
   const y=id?turnPositions.current.get(id):undefined;
   if(y!==undefined){targetTurn.current=null;scroll.current?.scrollTo({y:Math.max(0,y-12),animated:false});}
  });
  return()=>cancelAnimationFrame(frame);
 },[introSeen,showAbout,loaded,history.turns]);
 async function reload(){
  const generation=++historyGeneration.current;
  void loadDashboard().then(records=>{if(generation===historyGeneration.current)setDashboard(records);}).catch(()=>{});
  const conversation=await loadCoachHistory(conversationId.current);
  if(generation!==historyGeneration.current)return conversation;
  conversationId.current=conversation.activeSessionId??conversationId.current;
  if(firstLoad.current){targetTurn.current=conversation.turns.at(-1)?.id??null;firstLoad.current=false;}setHistory(conversation);setLoaded(true);setHistoryLoadError('');
  return conversation;
 }
 async function refresh(){
  if(operation.current)return;operation.current=true;setLoading(true);setNotice('');setFailed(false);
  try{const conversation=await reload();if(retry&&conversation.turns.some(turn=>turn.id===retry.request_id&&turn.status==='completed')){setRetry(null);setComposer('');setNotice(t("Your reply has arrived.","回复已收到。"));}}
  catch(error){setHistoryLoadError(errorText(error));}finally{setLoading(false);operation.current=false;}
 }
 async function begin(){
  setIntroSeen(true);setShowAbout(false);
  try{await AsyncStorage.setItem(introKey,'seen');}catch{setNotice(t("You can continue. This introduction may appear again on this device.","可以继续使用，下次在此设备上可能再次显示介绍。"));setFailed(false);}
  input.current?.focus();
 }
 function edit(text:string){setComposer(text);if(retry&&text!==retry.message)setRetry(null);}
 function resetConversation(id:string){
  requestGeneration.current++;historyGeneration.current++;coachAbort.current?.abort();bodyRequest.current?.abort();conversationId.current=id;
  setHistory(current=>({turns:[],proposals:[],sessions:current.sessions,activeSessionId:id}));setImageReplies([]);setBodyReply(null);setBodyMode(false);setEditor(null);setEditorDrafts({});setCardReceipts({});setRetry(null);setComposer('');setFocusPlanId(undefined);setNotice('');setFailed(false);setShowAbout(false);setHistoryLoadError('');
  targetTurn.current=null;targetProposal.current=null;turnPositions.current.clear();proposalPositions.current.clear();scroll.current?.scrollTo({y:0,animated:false});
 }
 function newConversation(){if(disabled)return;resetConversation(Crypto.randomUUID());setLoaded(true);setLoading(false);input.current?.focus();}
 async function openConversation(id:string){
  if(disabled)return;resetConversation(id);setLoading(true);
  try{await reload();}catch(error){setHistoryLoadError(errorText(error));}finally{setLoading(false);}
 }
 async function removeConversation(id:string){
  if(disabled)return false;setBusy(true);operation.current=true;
  try{
   await deleteCoachSession(id);
   if(conversationId.current===id)resetConversation(Crypto.randomUUID());
   setHistory(current=>({...current,sessions:current.sessions?.filter(item=>item.id!==id)}));
   setNotice(t('Conversation deleted. Saved plans are kept.','对话已删除，已保存的计划仍然保留。'));setFailed(false);return true;
  }catch(error){setNotice(errorText(error));setFailed(true);return false;}
  finally{operation.current=false;setBusy(false);}
 }
 function preparePhotoReply(item:{question:string;text:string}){
  if(disabled)return;
  const reference=photoReferenceDraft(composer,item.question,item.text);
  setBodyMode(false);edit(reference.draft);setFailed(false);
  setNotice(reference.added?t('Photo text excerpt added. Review before Send; the full answer stays above and the photo is not resent.','照片文字摘录已加入草稿。发送前请核对；完整回答仍在上方，照片不会再次发送。'):t('Your draft is kept. The photo reference is already included, or needs more room.','草稿仍然保留，照片参考已包含在内，或需要先腾出一些空间。'));
  input.current?.focus();scroll.current?.scrollToEnd({animated:!reducedMotion});
 }
 async function runRequest(request:CoachRequest){
  if(operation.current)return;
  const generation=++requestGeneration.current;const controller=new AbortController();coachAbort.current=controller;
  operation.current=true;historyGeneration.current++;setLoading(false);setBusy(true);setSending(true);setRequestPhase('reply');setNotice('');setFailed(false);setRetry(request);targetTurn.current=request.request_id;
  let requestError:unknown=null;
  let received:CoachResult|null=null;
  try{
   received=await sendCoach({...request,locale,local_date:localDate()},controller.signal);
   if(generation!==requestGeneration.current)return;
   const response=received;if(response.proposal){targetProposal.current=response.proposal.id;targetTurn.current=null;}
   setHistory(current=>{const merged=mergeCoachReceipt(current,response);const now=response.turn.created_at;const id=request.session_id;return {...current,...merged,activeSessionId:id??current.activeSessionId,sessions:id?[{id,user_id:response.turn.user_id,title:current.sessions?.find(item=>item.id===id)?.title??request.message.slice(0,80),is_legacy:false,created_at:current.sessions?.find(item=>item.id===id)?.created_at??now,updated_at:now},...(current.sessions??[]).filter(item=>item.id!==id)]:current.sessions};});
   setRetry(null);setComposer('');
  }catch(error){requestError=error;}
  if(generation!==requestGeneration.current)return;
  // sendCoach verified this owned, completed server receipt. It is already authoritative;
  // do not hold the composer behind a second history/dashboard network round trip.
  if(received){setBusy(false);setSending(false);setRequestPhase(null);operation.current=false;return;}
  setRequestPhase('refresh');
  try{
   const conversation=await reload();
   if(generation!==requestGeneration.current)return;
   const turn=conversation.turns.find(item=>item.id===request.request_id);
   if(turn?.status==='completed'){
    setRetry(null);setComposer('');setNotice(turn.proposal_id?t("Your draft is ready to review. Confirm it when it fits.","草稿已准备好，请查看后再确认。"):'');setFailed(false);
   }else if(turn?.status==='failed'){
    setNotice(requestError?errorText(requestError):t("Your coach could not finish this reply. Try again when you are ready.","教练未能完成回复，可以稍后重试。"));setFailed(true);
   }else if(turn?.status==='processing'){
    setNotice(t("Your coach is still preparing this reply. Refresh or check the same request in a moment.","教练仍在准备回复，请稍后刷新或查看同一条请求。"));setFailed(false);
   }else if(requestError){setNotice(errorText(requestError));setFailed(true);}
   else{setNotice(t("The reply could not be verified. Refresh or retry this same request.","暂时无法确认回复状态，请刷新或重试同一条请求。"));setFailed(true);}
  }catch{
   if(generation!==requestGeneration.current)return;
   setNotice(received?t("Your reply is here. Other conversation details could not refresh; try refreshing later.","回复已收到，其他对话信息暂时无法刷新，请稍后再试。"):requestError?errorText(requestError):t("Your message was sent, but the conversation could not refresh. Check again before sending another message.","消息已发送，但对话暂时无法刷新。发送新消息前请先检查。"));setFailed(!received);
  }finally{if(generation===requestGeneration.current){setBusy(false);setSending(false);setRequestPhase(null);operation.current=false;}}
 }
 function send(){
  const message=composer.trim();if(!message||message.length>4000)return;
  if(bodyMode){void prepareBody(message);return;}
  const same=retry&&retry.message===message&&retry.focus_plan_id===focusPlanId;
  const knownFailed=same&&history.turns.some(turn=>turn.id===retry.request_id&&turn.status==='failed');
  if(!conversationId.current)conversationId.current=Crypto.randomUUID();
  const request=same&&!knownFailed?retry:{request_id:Crypto.randomUUID(),message,session_id:conversationId.current,...(focusPlanId?{focus_plan_id:focusPlanId}:{})};
  void runRequest(request);
 }
 async function prepareBody(message:string){
  const userId=session?.user.id;if(operation.current||!userId||mediaBusy)return;
  operation.current=true;setBusy(true);setBodyWorking(true);setNotice('');setFailed(false);
  bodyRequest.current?.abort();const controller=new AbortController();bodyRequest.current=controller;
  try{
   const result=await requestBodyAdvice({request_id:Crypto.randomUUID(),message,local_date:localDate(),locale:locale.startsWith('zh')?'zh-CN':'en'},controller.signal);
   if(bodyRequest.current!==controller)return;
   const reviewId=result.status==='draft'?putBodyReview(userId,{id:Crypto.randomUUID(),localDate:result.localDate,...result.measurements,ageYears:result.ageYears,note:result.note,source:'chat'}):null;
   setBodyReply({message,result,reviewId});
   if(result.status==='draft'){setComposer('');setBodyMode(false);}
   else{setComposer(message);input.current?.focus();}
   requestAnimationFrame(()=>scroll.current?.scrollToEnd({animated:!reducedMotion}));
  }catch(error){if(bodyRequest.current===controller){setNotice(errorText(error));setFailed(true);}}
  finally{if(bodyRequest.current===controller){bodyRequest.current=null;setBusy(false);setBodyWorking(false);operation.current=false;}}
 }
 function retryTurn(turn:CoachTurn){
  const remembered=retry?.request_id===turn.id?retry:null;
  const focus=remembered?.focus_plan_id??turn.focus_plan_id??undefined;
  const request:CoachRequest={request_id:turn.status==='failed'?Crypto.randomUUID():turn.id,message:turn.user_message,session_id:turn.session_id??conversationId.current,...(focus?{focus_plan_id:focus}:{})};
  setComposer(turn.user_message);setFocusPlanId(focus);void runRequest(request);
 }
 async function decide(proposal:CoachProposal,accept:boolean){
  if(operation.current)return;operation.current=true;historyGeneration.current++;setLoading(false);setBusy(true);setNotice('');setFailed(false);
  let actionError:unknown=null;
  let decisionReceived=false;
  try{
   const results=accept?await acceptProposal(proposal.id):null;
   if(!accept)await rejectProposal(proposal.id);
   decisionReceived=true;if(accept)requestReminderResync();
   if(accept){setCelebrating(true);if(celebrationTimer.current)clearTimeout(celebrationTimer.current);celebrationTimer.current=setTimeout(()=>{setCelebrating(false);celebrationTimer.current=null;},3500);}
   setHistory(current=>({...current,proposals:current.proposals.map(item=>item.id===proposal.id?{...item,status:accept?'accepted':'rejected',results}:item)}));
  }catch(error){actionError=error;}
  try{
   const conversation=await reload();const fresh=conversation.proposals.find(item=>item.id===proposal.id);
   if(fresh?.status==='accepted'){setNotice(accept?t("Saved to Plans. Your overview is ready.","已保存到计划，可以查看总览了。"):t("This draft was already confirmed elsewhere. It could not be cancelled. Open Plans to see the saved version.","这份草稿已在其他设备确认，无法取消。请在计划中查看已保存版本。"));setFailed(!accept);}
   else if(fresh?.status==='rejected'){setNotice(accept?t("This draft was cancelled or replaced and could not be saved. Ask for a fresh overview.","这份草稿已取消或被替换，请让教练准备新的总览。"):t("Draft cancelled. Your saved plans stay as they are.","已取消草稿，已保存的计划保持不变。"));setFailed(accept);}
   else if(actionError){setNotice(errorText(actionError));setFailed(true);}
   else{setNotice(t("The updated status could not be verified. Refresh before trying again.","暂时无法确认最新状态，请刷新后重试。"));setFailed(true);}
  }catch{setNotice(decisionReceived?(accept?t("Saved to Plans. The conversation could not refresh; your confirmed version is kept.","已保存到计划。对话暂时无法刷新，但已确认的版本已保留。"):t("Draft cancelled. The conversation could not refresh.","草稿已取消，对话暂时无法刷新。")):t("We could not verify the latest status. Refresh the conversation; confirmed changes are not applied twice.","暂时无法确认最新状态，请刷新对话；已确认的更改不会重复执行。"));setFailed(!decisionReceived);}
  finally{setBusy(false);operation.current=false;}
 }
 function modify(proposal:CoachProposal,origin?:PlanCardAnchor){
  if(disabled)return;
  const anchor=[...activeCardReceipts].find(([,receipt])=>receipt.id===proposal.id)?.[0]??proposal.id;
  setEditor({anchor,proposal,origin});
 }
 const focusedPlan=dashboard?.plans.find(plan=>plan.id===focusPlanId);
 const waiting=history.turns.some(turn=>turn.status==='processing');
 const disabled=busy||loading||mediaBusy;
 const proposalById=new Map(history.proposals.map(proposal=>[proposal.id,proposal]));
 // Preserve the original chat location without retaining a stale pending status after refresh.
 // When that anchor leaves the bounded history, the latest card owns its natural location again.
 const activeCardReceipts=new Map(Object.entries(cardReceipts).filter(([anchor])=>proposalById.has(anchor)&&history.turns.some(turn=>turn.proposal_id===anchor))
  .map(([anchor,receipt])=>[anchor,proposalById.get(receipt.id)??receipt]));
 const pending=history.proposals.find(proposal=>proposal.status==='pending');
 const latestProposal=[...history.proposals].reverse().find(proposal=>proposal.status!=='rejected'&&(proposal.status==='pending'||history.turns.some(turn=>turn.id===proposal.turn_id)));
 const showIntro=introSeen===false||showAbout;
 const canSend=!disabled&&Boolean(introSeen)&&loaded&&Boolean(composer.trim())&&composer.trim().length<=4000&&(bodyMode||!waiting||Boolean(retry));
 const lastReply=[...history.turns].reverse().find(turn=>turn.status==='completed'&&turn.assistant_message);
 const requestActivity=coachRequestActivity(retry?.message??'',focusedPlan?.kind);
 const requestActivityLabel=requestActivity==='food'?t('Preparing a food reply…','正在准备饮食相关回复…'):requestActivity==='strength'?t('Preparing a movement reply…','正在准备运动相关回复…'):requestActivity==='planning'?t('Working on your plan…','正在整理你的计划…'):t('Preparing a reply…','正在准备回复…');
 const measurementLabels={weightKg:t('Weight','体重'),heightCm:t('Height','身高'),waistCm:t('Waist','腰围'),hipCm:t('Hips','臀围'),chestCm:t('Chest','胸围'),upperArmCm:t('Upper arm','上臂围'),thighCm:t('Thigh','大腿围')};
 function jumpToTurn(id:string){const y=turnPositions.current.get(id);if(y!==undefined)scroll.current?.scrollTo({y:Math.max(0,y-12),animated:false});}
 function jumpToOverview(proposal:CoachProposal){
  const position=proposalPositions.current.get(proposal.id);
  const turnY=position?turnPositions.current.get(position.turnId):undefined;
  if(position&&turnY!==undefined)scroll.current?.scrollTo({y:Math.max(0,turnY+position.offset-12),animated:false});
  else jumpToTurn(proposal.turn_id);
 }
 function revealNewOverview(){
  if(introSeen!==true||showAbout||!targetProposal.current)return;
  const position=proposalPositions.current.get(targetProposal.current);
  const turnY=position?turnPositions.current.get(position.turnId):undefined;
  if(position&&turnY!==undefined){targetProposal.current=null;scroll.current?.scrollTo({y:Math.max(0,turnY+position.offset-12),animated:false});}
 }
 function positionTurn(id:string,y:number){turnPositions.current.set(id,y);if(targetTurn.current===id&&introSeen===true&&!showAbout){targetTurn.current=null;scroll.current?.scrollTo({y:Math.max(0,y-12),animated:false});}}
 return <><View style={chat.screen} pointerEvents={editor?'none':'auto'} accessibilityElementsHidden={Boolean(editor)} importantForAccessibility={editor?'no-hide-descendants':'auto'}>
  <AmbientBackground quiet={Boolean(editor)||sending||bodyWorking}/>
  <CoachConversationHeader entries={[...(history.sessions??[])].reverse().map(item=>({id:item.id,text:item.title,updatedAt:item.updated_at}))} busy={disabled} activeId={history.activeSessionId??undefined}
   status={sending?t('Working…','正在处理…'):undefined}
   onHistory={id=>void openConversation(id)} onNew={newConversation} onDelete={removeConversation}
   onAbout={()=>{setShowAbout(true);scroll.current?.scrollTo({y:0,animated:false});}}
   onRefresh={()=>void refresh()}/>
  <ScrollView ref={scroll} showsVerticalScrollIndicator={false} onContentSizeChange={revealNewOverview} keyboardShouldPersistTaps="handled" contentContainerStyle={chat.conversation}>
   {showIntro&&<View style={chat.introduction}><Text style={chat.panelTitle}>{t("Let's find your rhythm.","一起找到你的节奏。")}</Text><Text style={chat.welcomeBody}>{t("I draft. You decide what to save.","我来起草，保存什么由你决定。")}</Text><View style={chat.consent}><Text style={styles.footnote}>{t("Your messages, conversation history, training preferences and relevant plan drafts go to our AI provider. Optional health context is shared only with your permission. Turning it off does not retract messages already shared. AI can make mistakes; it is not medical care.","你的消息、对话历史、训练偏好与相关计划草稿会发送给 AI 服务商。可选健康背景仅在授权后分享；关闭授权不会撤回已经分享的消息。AI 可能出错，不能代替医疗服务。")}</Text></View><Button title={introSeen?t("Back to conversation","返回对话"):t("Let's start","开始吧")} onPress={()=>void begin()} disabled={busy}/><MotionPressable accessibilityRole="button" onPress={()=>router.navigate('/plans')} disabled={busy} style={chat.manualAction}><Text style={chat.manualActionText}>{t("Plan it myself","自己制定计划")}</Text></MotionPressable></View>}
   {historyLoadError?<View style={chat.loadError}><Message text={historyLoadError} error/><Pressable accessibilityRole="button" disabled={disabled} onPress={()=>void refresh()} style={chat.quietButton}><Text style={chat.utilityText}>{t('Try again','重试')}</Text></Pressable></View>:null}
   {loading&&<View style={chat.loadingRow}><ActivityIndicator accessibilityLabel={t("Loading conversation","正在加载对话")} color={colors.muted}/><Text style={chat.headerNote}>{t('Loading conversation…','正在读取对话…')}</Text></View>}
   {loaded&&!history.turns.length&&!imageReplies.length&&!showIntro&&<CoachWelcome disabled={disabled}
    onPlan={()=>{edit(t('Help me plan a workout using my goal and preferences. Ask about my time and any missing details first.','请根据我的目标和偏好安排一次训练，先确认我的时间和缺少的信息。'));input.current?.focus();}}
    onPhoto={()=>{setBodyMode(false);setOpenPhotoSignal(value=>value+1);}}/>}
   {[...history.turns.map(turn=>({kind:'turn' as const,created_at:turn.created_at,turn})),...imageReplies.map(photo=>({kind:'photo' as const,created_at:photo.created_at,photo}))].sort((a,b)=>(a.created_at??'').localeCompare(b.created_at??'')).map(entry=>{
    if(entry.kind==='photo'){const item=entry.photo;return <View key={item.id} style={chat.turn}><View style={chat.userBubble}><Text selectable style={[chat.message,{fontSize:16*textScale,lineHeight:26*textScale}]}>{item.question}</Text></View><View style={chat.assistantRow}><View style={chat.assistantBubble}><CoachMessage text={item.text}/></View></View><Text style={styles.footnote}>{t('Photo answer · kept here until you leave this conversation. No meal or body record was created.','照片解答暂存于当前对话，离开后会清除。没有创建饮食或身体记录。')}</Text><Button title={t('Use photo answer','使用照片解答')} secondary disabled={disabled} onPress={()=>preparePhotoReply(item)}/></View>;}
    const turn=entry.turn;
    const rawProposal=turn.proposal_id?proposalById.get(turn.proposal_id):undefined;
    const proposal=rawProposal?(activeCardReceipts.get(rawProposal.id)??([...activeCardReceipts.values()].some(receipt=>receipt.id===rawProposal.id)?undefined:rawProposal)):undefined;
    return <View key={turn.id} onLayout={event=>positionTurn(turn.id,event.nativeEvent.layout.y)} style={chat.turn}>
     <View style={chat.userBubble}><Text accessibilityLabel={t("You: ","你：")+turn.user_message} selectable style={[chat.message,{fontSize:16*textScale,lineHeight:26*textScale}]}>{turn.user_message}</Text></View>
     {turn.assistant_message&&<View style={chat.assistantRow}><View style={chat.assistantBubble}><CoachMessage text={turn.assistant_message}/></View></View>}
     {turn.status==='processing'&&<View style={chat.pendingReply}><CoachActivity compact active={false} label={t("Reply pending","回复仍在准备中")}/><Button title={t("Check this request","查看这条请求")} secondary disabled={disabled} onPress={()=>retryTurn(turn)}/></View>}
     {turn.status==='failed'&&<Card><Text style={styles.body}>{t("This reply could not be completed. Your saved plans are unchanged.","这次回复未完成，已保存的计划没有改变。")}</Text><Button title={t("Try again","重试")} secondary disabled={disabled||waiting} onPress={()=>retryTurn(turn)}/></Card>}
     {proposal&&<View onLayout={event=>{proposalPositions.current.set(proposal.id,{turnId:turn.id,offset:event.nativeEvent.layout.y});revealNewOverview();}}><ProposalCard proposal={proposal} busy={disabled} hasLocalDraft={Boolean(rawProposal&&editorDrafts[rawProposal.id])} onAccept={()=>void decide(proposal,true)} onReject={()=>void decide(proposal,false)} onModify={origin=>modify(proposal,origin)}/></View>}
    </View>;
   })}
   {bodyWorking&&<Card><CoachActivity mode="planning" label={t('Preparing a body update for review…','正在整理身体记录，稍后请你核对…')}/></Card>}
   {bodyReply&&<View style={chat.turn}>
    <View style={chat.userBubble}><Text selectable style={[chat.message,{fontSize:16*textScale,lineHeight:26*textScale}]}>{bodyReply.message}</Text></View>
    <Card><Text style={styles.eyebrow}>{t('BODY UPDATE · NOT SAVED','身体记录 · 尚未保存')}</Text>
     {bodyReply.result.status==='clarify'?<><Text style={styles.body}>{bodyReply.result.question}</Text><Text style={styles.footnote}>{t('Your original message is still in the input. Add the missing details and send it again.','原消息保留在输入框中，请补充缺少的信息后重新发送。')}</Text></>:<>
      <Text style={styles.label}>{bodyReply.result.localDate}</Text>
      {BODY_MEASUREMENT_KEYS.filter(key=>bodyReply.result.measurements[key]!==null).map(key=><Text key={key} style={styles.body}>{measurementLabels[key]} · {bodyReply.result.measurements[key]} {key==='weightKg'?'kg':'cm'}</Text>)}
      {bodyReply.result.ageYears!==null&&<Text style={styles.body}>{t('Age','年龄')} · {bodyReply.result.ageYears}</Text>}
      <Text style={styles.footnote}>{t('Check the values, units and date on the next screen. Only your confirmation saves a body record; nutrition goals stay unchanged. This draft is kept on this device for 30 minutes.','下一页可核对与编辑数值、单位和日期。确认后才会保存身体记录，不会修改饮食目标。此草稿仅在当前设备保留 30 分钟。')}</Text>
      <Button title={t('Review & edit body record','核对与编辑身体记录')} disabled={disabled} onPress={()=>{if(bodyReply.reviewId)router.push({pathname:'/body',params:{review:bodyReply.reviewId}});}}/>
     </>}
     <Button title={t('Enter measurements manually','手动填写身体数据')} secondary disabled={disabled} onPress={()=>router.push('/body')}/>
     <Button title={t('Dismiss draft','关闭草稿')} secondary disabled={disabled} onPress={()=>{if(bodyReply.reviewId&&session?.user.id)clearBodyReview(session.user.id,bodyReply.reviewId);setBodyReply(null);}}/>
    </Card>
   </View>}
   {pending&&!history.turns.some(turn=>turn.proposal_id===pending.id)&&<View onLayout={event=>turnPositions.current.set(pending.turn_id,event.nativeEvent.layout.y)}><ProposalCard proposal={pending} busy={disabled} onAccept={()=>void decide(pending,true)} onReject={()=>void decide(pending,false)} onModify={origin=>modify(pending,origin)}/></View>}
   {sending&&<View testID="coach-request-activity" onLayout={event=>{if(retry&&targetTurn.current===retry.request_id)scroll.current?.scrollTo({y:Math.max(0,event.nativeEvent.layout.y-12),animated:false});}} style={chat.turn}>{retry&&!history.turns.some(turn=>turn.id===retry.request_id)&&<View style={chat.userBubble}><Text selectable style={[chat.message,{fontSize:16*textScale,lineHeight:26*textScale}]}>{retry.message}</Text></View>}<CoachActivity compact mode={requestActivity} label={requestPhase==='refresh'?t("Checking conversation…","正在更新对话…"):requestActivityLabel}/></View>}
   {!busy&&retry&&!history.turns.some(turn=>turn.id===retry.request_id)&&<Card><Text style={styles.body}>{t("Delivery is not yet confirmed:","消息是否送达尚未确认：")}{retry.message}</Text><Button title={t("Retry same message","重试同一条消息")} secondary disabled={disabled} onPress={()=>void runRequest(retry)}/></Card>}
  </ScrollView>
  <View style={chat.composerArea}>
   {celebrating&&<CoachActivity mode="success" label={t('Your confirmed plan is saved.','已保存你确认的计划。')}/>}
   {notice?<View style={chat.notice}><Message text={notice} error={failed}/></View>:null}
   {latestProposal&&<Pressable accessibilityRole="button" accessibilityLabel={t("Jump to latest plan overview","跳转到最近的计划总览")} onPress={()=>jumpToOverview(latestProposal)} style={chat.overviewLink}>
    <Text style={chat.overviewText}>{latestProposal.status==='pending'?t("Your plan is ready to review","计划已准备好，等你确认"):t("Saved plan from this conversation","这次对话中已保存的计划")}</Text><Text style={chat.quietLabel}>{t("View ↑","查看 ↑")}</Text>
   </Pressable>}
   {focusPlanId&&<View style={chat.focusedPlan}><Text style={[styles.footnote,{flex:1}]}>{t("Adjusting:","正在调整：")}{focusedPlan?.title??t("selected plan","所选计划")}</Text><Pressable accessibilityRole="button" accessibilityLabel={t("Clear selected plan","清除所选计划")} disabled={disabled} onPress={()=>{setFocusPlanId(undefined);setRetry(null);}} style={chat.quietButton}><Text style={chat.quietLabel}>{t("Clear","清除")}</Text></Pressable></View>}
   {bodyMode&&<View style={{gap:6,paddingHorizontal:10}}><Text style={styles.label}>{t('Body update','更新身体数据')}</Text><Text style={styles.footnote}>{t('Send measurements with units (for example: weight 70 kg, waist 80 cm). AI prepares an editable draft; you confirm before saving. This message is sent to the AI provider.','请带单位输入，例如“体重 70 kg，腰围 80 cm”。AI 会整理为可编辑草稿，由你确认后保存。此消息会发送给 AI 服务商。')}</Text><Pressable accessibilityRole="button" disabled={disabled} onPress={()=>setBodyMode(false)} style={chat.quietButton}><Text style={chat.quietLabel}>{t('Back to regular chat','返回普通聊天')}</Text></Pressable></View>}
   <ChatMediaComposer draft={composer} onDraftChange={edit} openPhotoSignal={openPhotoSignal} conversationKey={history.activeSessionId??undefined} disabled={busy||loading||!introSeen||!loaded} onBusyChange={setMediaBusy} onTranscript={text=>{const combined=composer.trim()?composer+'\n'+text:text;edit(combined);if(combined.length>4000){setNotice(t('Your draft and transcript are kept together. Shorten the message to 4,000 characters before sending.','原草稿和转写内容都已保留，请精简至 4,000 字符以内再发送。'));setFailed(false);}input.current?.focus();}} onBodyUpdate={()=>{setBodyMode(true);input.current?.focus();}} onImageReply={item=>{setImageReplies(rows=>[...rows.slice(-9),{id:Crypto.randomUUID(),created_at:new Date().toISOString(),...item}]);requestAnimationFrame(()=>scroll.current?.scrollToEnd({animated:!reducedMotion}));}} latestReply={lastReply?.assistant_message?{id:lastReply.id,text:lastReply.assistant_message}:null}>
    {(accessory,voiceAccessory,photo)=><CoachComposer ref={input} leadingAccessory={accessory} trailingAccessory={voiceAccessory} value={composer} onChangeText={edit} onSend={photo?.hasPhoto?photo.send:send} editable={!disabled&&Boolean(introSeen)&&loaded} canSend={photo?.hasPhoto?photo.canSend:canSend} busy={busy||mediaBusy} retry={!bodyMode&&Boolean(retry)} sendAccessibilityLabel={photo?.hasPhoto?t('Send photo and question','发送照片和问题'):undefined}/>}
   </ChatMediaComposer>
  </View>
 </View>{editor&&<CoachPlanEditor key={editor.anchor} origin={editor.origin} proposal={editor.proposal} retained={editorDrafts[editor.anchor]}
  onClose={retained=>{const anchor=editor.anchor;setEditorDrafts(current=>{const next={...current};if(retained)next[anchor]=retained;else delete next[anchor];return next;});setEditor(null);}}
  onAsk={(proposal,changes,message,requestId,signal)=>sendCoach({request_id:requestId,message,locale,local_date:localDate(),session_id:conversationId.current,current_draft:{proposal_id:proposal.id,changes}},signal)}
  onReply={result=>{historyGeneration.current++;setHistory(current=>mergeCoachReceipt(current,result));if(result.proposal)setCardReceipts(current=>({...current,[editor.anchor]:result.proposal!}));}}
  onSave={acceptEditedProposal}
  onSaved={proposal=>{historyGeneration.current++;setHistory(current=>({...current,proposals:current.proposals.map(item=>item.id===proposal.id?proposal:item)}));setCardReceipts(current=>({...current,[editor.anchor]:proposal}));setEditorDrafts(current=>{const next={...current};delete next[editor.anchor];return next;});setEditor(null);requestReminderResync();setNotice(t('Your confirmed plan is saved.','已保存你确认的计划。'));setFailed(false);}}
 />}</>;
}
const createChatStyles=(colors:AppColors,target:number)=>({
 screen:{flex:1,minHeight:0,backgroundColor:colors.paper},
 // Thread, header and composer share the same 24-point page edges.
 coachHeader:{width:'100%',maxWidth:840,alignSelf:'center',paddingHorizontal:24,paddingVertical:12,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
 coachIdentity:{flex:1,minWidth:0,flexDirection:'row' as const,alignItems:'center' as const,gap:12,paddingRight:8},
 coachName:{fontSize:18,lineHeight:24,fontWeight:'500',letterSpacing:-0.3,color:colors.ink},
 headerNote:{fontSize:12,lineHeight:18,color:colors.muted},
 quietButton:{minHeight:target,minWidth:target,alignItems:'center',justifyContent:'center',paddingHorizontal:8},
 quietLabel:{fontSize:12,fontWeight:'500',color:colors.muted},
 conversation:{paddingHorizontal:24,paddingTop:16,paddingBottom:16,gap:28,maxWidth:840,width:'100%',alignSelf:'center',flexGrow:1},
 introduction:{gap:16,paddingTop:16,paddingBottom:8},
 panelTitle:{fontFamily:typography.display,fontSize:34,lineHeight:41,letterSpacing:-0.5,fontWeight:'700',color:colors.ink},
 consent:{paddingVertical:12,borderTopWidth:1,borderTopColor:colors.line},
 manualAction:{minHeight:target,alignItems:'center',justifyContent:'center'},
 manualActionText:{fontSize:14,lineHeight:20,fontWeight:'500',color:colors.ink},
 loadError:{gap:4,alignItems:'flex-start'},
 loadingRow:{flexDirection:'row',gap:10,alignItems:'center',minHeight:32},
 welcome:{paddingTop:16,paddingBottom:8,gap:20,flexGrow:1,justifyContent:'center'},
 welcomeLead:{maxWidth:480},
 welcomeTitle:{fontFamily:typography.display,fontSize:36,lineHeight:43,letterSpacing:-0.6,color:colors.ink,fontWeight:'400'},
 welcomeBody:{fontSize:14,lineHeight:22,color:colors.muted},
 suggestionStrip:{flexGrow:0},
 suggestions:{gap:8,alignItems:'center',paddingVertical:4},
 suggestion:{minHeight:target,justifyContent:'center',paddingHorizontal:14,paddingVertical:10,borderWidth:1,borderColor:colors.line,borderRadius:24,backgroundColor:colors.card},
 suggestionTitle:{fontSize:14,lineHeight:20,fontWeight:'400',color:colors.ink},
 turn:{gap:20},
 userBubble:{backgroundColor:colors.accentContainer,borderRadius:22,borderBottomRightRadius:7,paddingHorizontal:18,paddingVertical:14,alignSelf:'flex-end',maxWidth:'90%'},
 assistantRow:{flexDirection:'row',gap:12,alignItems:'flex-start'},
 assistantBubble:{flex:1,minWidth:0,padding:16,backgroundColor:colors.soft,borderRadius:22,borderTopLeftRadius:7},
 message:{fontSize:16,lineHeight:26,color:colors.onAccentContainer},
 utilities:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',columnGap:16},
 utilityButton:{minHeight:target,justifyContent:'center'},
 utilityText:{fontSize:12,lineHeight:18,color:colors.muted},
 composerArea:{width:'100%',maxWidth:840,alignSelf:'center',paddingHorizontal:22,paddingTop:8,paddingBottom:12,gap:8},
 pendingReply:{gap:8,alignItems:'flex-start'},
 notice:{paddingHorizontal:8,paddingBottom:4},
 overviewLink:{flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:12,paddingVertical:8,minHeight:48,borderRadius:12,backgroundColor:colors.card},
 overviewText:{flex:1,fontSize:12,lineHeight:18,color:colors.ink,fontWeight:'500'},
 focusedPlan:{flexDirection:'row',gap:8,alignItems:'center',paddingHorizontal:12},
} as const);
