import {useI18n} from '../../lib/i18n';
import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MotionPressable as Pressable } from '../../components/MotionPressable';
import { NavigationSymbol } from '../../components/navigation/NavigationSymbol';
import { router } from 'expo-router';
import type { CoachProposal } from '../../lib/coach';
import { Button, Card } from '../../components/ui';
import { PlanOverview } from '../../components/PlanOverview';
import { parseLocalDate } from '../../lib/journal-data';
import { typography, useAppTheme, useThemeStyles, type AppColors } from '../../theme';
import { ExerciseThumbnail } from '../../components/ExerciseThumbnail';
import type { PlanCardAnchor } from './plan-editor-draft';

export default function ProposalCard({proposal,busy,onReject,onModify,hasLocalDraft=false,onOpenSavedPlan}:{proposal:CoachProposal;busy:boolean;onAccept:()=>void;onReject:()=>void;onModify:(origin?:PlanCardAnchor)=>void;hasLocalDraft?:boolean;onOpenSavedPlan?:(change:CoachProposal['changes'][number])=>void}){
 const { colors, styles } = useAppTheme();
 const card = useThemeStyles(createCardStyles);

 const {t}=useI18n();
 const [reviewOpen,setReviewOpen]=useState(false);
 const frame=useRef<View>(null);
 function open(){if(frame.current?.measureInWindow)frame.current.measureInWindow((x,y,width,height)=>onModify({x,y,width,height}));else onModify();}
 const pending=proposal.status==='pending';
 const accepted=proposal.status==='accepted';
 const isAdjustment=proposal.changes.some(change=>change.before!==null);
 const first=proposal.changes[0];
 const movements=first?.structured_payload?.items.filter(item=>item.exercise).slice(0,3)??[];
 return <View ref={frame} collapsable={false}><Card>
  <View style={card.heading}><Text style={card.title}>{first?.title??t("Your plan","你的计划")}</Text><Text style={card.state}>{pending?t("Draft · Not saved","草稿 · 尚未保存"):accepted?t("Saved","已保存"):t("Cancelled or replaced","已取消或被替换")}</Text></View>
  <Text numberOfLines={2} style={card.contextValue}>{first?.structured_payload?.time_commitment??proposal.summary}{proposal.changes.length>1?` · ${proposal.changes.length} ${t('plans','份计划')}`:''}</Text>
  {movements.length>0&&<Pressable accessibilityRole="button" accessibilityLabel={pending?t('Open and edit plan','打开并编辑计划'):t('Review plan','查看计划')} disabled={busy} onPress={pending?open:()=>setReviewOpen(!reviewOpen)} style={card.thumbnails}>{movements.map((item,index)=><ExerciseThumbnail key={`${item.exercise!.exercise_id}:${index}`} exerciseId={item.exercise!.exercise_id} width={80} height={80}/>)}</Pressable>}
  {pending&&<Button title={t('Open & edit','打开并编辑')} onPress={open} disabled={busy}/>}
  {!pending&&!accepted&&hasLocalDraft&&<Button title={t('Resume your edits','继续你的草稿')} onPress={open} disabled={busy}/>}
  {reviewOpen&&<>
  {proposal.changes.map((change,index)=>{
   const savedVersion=accepted?proposal.results?.find(result=>result.plan_id===change.plan_id)?.version:undefined;
   return <View key={change.plan_id} style={[card.overview,index>0&&card.divider]}>
    <PlanOverview plan={change} version={savedVersion} versionLabel={t("Saved as version","已保存版本")}/>
    {accepted&&<OpenSavedPlan change={change} busy={busy} onOpen={onOpenSavedPlan}/>}
   </View>;
  })}
  <View style={card.context}><Text style={styles.label}>{t("Scope ·","影响范围 ·")}<Text style={card.contextValue}>{proposal.scope}</Text></Text><Text numberOfLines={reviewOpen?undefined:2} style={card.contextValue}>{proposal.rationale}</Text></View>
  </>}
  <Pressable accessibilityRole="button" accessibilityState={{expanded:reviewOpen}} accessibilityLabel={isAdjustment?t("Review original and proposed plans","查看原计划与修改建议"):t("Review plan changes","查看计划变化")} onPress={()=>setReviewOpen(!reviewOpen)} style={card.reviewButton}><Text style={card.reviewLabel}>{reviewOpen?t("Close review","收起对比"):isAdjustment?t("Review changes · before and after","查看修改前后对比"):t("Review plan changes","查看计划变化")}</Text><NavigationSymbol name={reviewOpen?'minus':'plus'} color={colors.accent} size={18}/></Pressable>
  {reviewOpen&&<View style={card.review}>
   {proposal.changes.map(change=><View key={change.plan_id} style={{gap:18}}>
    <View style={{gap:10}}><Text style={styles.eyebrow}>{t("BEFORE","修改前")}</Text>{change.before?<PlanOverview plan={change.before} version={change.before.version}/>:<Text style={card.contextValue}>{t("A new plan. This draft does not replace an existing plan.","这是一份新计划，不会替换已有计划。")}</Text>}</View>
    <View style={{gap:10}}><Text style={styles.eyebrow}>{accepted?t("SAVED BY THIS CONFIRMATION","本次确认保存的内容"):t("AFTER CONFIRMATION","确认后")}</Text><PlanOverview plan={change}/></View>
   </View>)}
  </View>}
  {pending&&<Pressable accessibilityRole="button" disabled={busy} onPress={onReject} style={card.cancel}><Text style={card.contextValue}>{t('Cancel draft','取消草稿')}</Text></Pressable>}
  {accepted&&!reviewOpen&&proposal.changes.map(change=><OpenSavedPlan key={change.plan_id} change={change} busy={busy} onOpen={onOpenSavedPlan}/>)}
  {accepted&&<Text style={styles.footnote}>{t("This card keeps the version you confirmed. Open Meals or Train to see and edit the current plan.","这里保留本次确认的版本。打开饮食或训练，可查看与编辑当前计划。")}</Text>}
  {!pending&&!accepted&&<Text style={styles.footnote}>{t("This draft was not applied. Your saved plans are available in Meals and Train.","这份草稿未启用。已保存的内容可在饮食和训练中查看。")}</Text>}
 </Card></View>;
}
/** Keep the exact plan identity even when a historical card's dates have since changed. */
function OpenSavedPlan({change,busy,onOpen}:{change:CoachProposal['changes'][number];busy:boolean;onOpen?:(change:CoachProposal['changes'][number])=>void}){
 const {t}=useI18n();
 const first=change.structured_payload?.items.map(item=>item.day.trim()).filter(day=>parseLocalDate(day)).sort()[0];
 if(onOpen)return <Button title={change.kind==='meal'?t('Open in Meals','在饮食中查看'):t('Open in Train','在训练中查看')} secondary disabled={busy} onPress={()=>onOpen(change)}/>;
 const params={plan_id:change.plan_id,section:'week',...(first?{date:first}:{})};
 return change.kind==='meal'
  ?<Button title={t("Open in Meals","在饮食中查看")} secondary disabled={busy} onPress={()=>router.navigate({pathname:'/meals',params})}/>
  :<Button title={t("Open in Train","在训练中查看")} secondary disabled={busy} onPress={()=>router.navigate({pathname:'/train',params})}/>;
}
const createCardStyles=(colors: AppColors, target: number) => StyleSheet.create({
 title:{fontFamily:typography.display,fontSize:25,lineHeight:31,fontWeight:'700',color:colors.ink,flex:1},thumbnails:{flexDirection:'row',flexWrap:'wrap',gap:10},cancel:{minHeight:target,justifyContent:'center',alignItems:'center'},
 heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8},state:{fontSize:11,fontWeight:'600',color:colors.accent,backgroundColor:colors.soft,paddingHorizontal:10,paddingVertical:6,borderRadius:20},overview:{gap:14},divider:{borderTopWidth:1,borderColor:colors.line,paddingTop:18},
 context:{gap:6},contextValue:{fontSize:13,lineHeight:20,color:colors.muted,fontWeight:'400'},reviewButton:{minHeight:target,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,borderTopWidth:1,borderColor:colors.line,paddingTop:8},reviewLabel:{fontSize:13,fontWeight:'600',color:colors.accent,flex:1},review:{backgroundColor:colors.soft,borderRadius:18,padding:16,gap:24},
});
