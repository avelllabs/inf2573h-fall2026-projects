import React, { useState, type ComponentProps, type ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { AnimatedTrainingHero } from './AnimatedTrainingHero';
import { TodayDeck } from './TodayDeck';
import { MotionPressable } from './MotionPressable';
import { PlanMediaCard } from './PlanMediaCard';
import { PlanFoodImage } from './PlanFoodImage';
import { NavigationSymbol } from './navigation/NavigationSymbol';
import { typography, useAppTheme } from '../theme';
import { mealSlotOf } from '../lib/meal-slots';
import { currentDayMark } from '../lib/daily-rhythm';
import { todayMilestones } from '../lib/today-milestones';
import { localDate, parseLocalDate } from '../lib/journal-data';
import { isRestDayItem, workoutDayState } from '../lib/workout-day-state';
import { selectTrainingHero } from '../lib/training-hero';

/** Compact daily execution; detailed records remain available in the existing deck. */
export function TodayHome(props:ComponentProps<typeof TodayDeck> & { onHistory?: (date: string) => void; todayDate?: string; dateLabel?: string; milestone?: ReactNode }) {
 const {colors,styles,scheme}=useAppTheme(); const [expanded,setExpanded]=useState(false);
 const executionItems=props.items.filter(row=>row.plan.kind!=='workout'||!isRestDayItem(row.item));
 const rows=executionItems.filter(row=>row.date===props.date&&!row.plan.deleted_at);
 const movements=rows.filter(row=>row.plan.kind==='workout'); const meals=rows.filter(row=>row.plan.kind==='meal');
 const groups=todayMilestones(executionItems,props.date);
 const pending=(row:typeof rows[number])=>!['done','skipped'].includes(currentDayMark(row,props.date)?.status??'');
 const nextMeal=meals.find(pending); const workoutState=workoutDayState(props.items,props.date,props.todayDate??localDate()); const start=workoutState.remaining;
 const trainingHero=selectTrainingHero(props.items,props.date,{allowUpcoming:true,todayDate:props.todayDate??localDate()});
 const upcoming=trainingHero.source==='upcoming';
 const heroRows=trainingHero.rows.filter(row=>!isRestDayItem(row.item));
 const upcomingDate=trainingHero.date?parseLocalDate(trainingHero.date)?.toLocaleDateString('en',{weekday:'short',month:'short',day:'numeric'}):null;
 const knownDurations=heroRows.filter(row=>row.item.minutes!=null);
 const minutes=knownDurations.reduce((total,row)=>total+row.item.minutes!,0);
 const duration=knownDurations.length?`${minutes}${knownDurations.length<heroRows.length?'+':''} min`:'Time not set';
 const workoutTitle=heroRows[0]?.plan.title??'Your workout';
 const resumes=Boolean(props.activeWorkout)&&workoutState.canStart, starts=workoutState.canStart;
 const multipleSessions=new Set(start.map(row=>row.plan.id)).size>1;
 const workoutDisabled=props.busy||((resumes||starts)&&!props.workoutReady);
 function openWorkout(){if(workoutDisabled)return; if(resumes||starts)props.onStart(heroRows); else if(props.onHistory)props.onHistory(props.date); else props.onItem(movements[0]);}
 const workoutStatus=workoutState.status==='completed'?'Completed':workoutState.status==='partial'?'Partly completed':workoutState.historical?'Incomplete':workoutState.status==='skipped'?'Skipped':null;
 const header=<View testID="today-header" style={{gap:8}}>
   <Text style={styles.footnote}>{props.dateLabel??parseLocalDate(props.date)?.toLocaleDateString('en-CA',{weekday:'short',month:'short',day:'numeric'})}</Text>
  <Text accessibilityRole="header" style={[styles.heroTitle,{fontSize:34,lineHeight:42,fontWeight:'700'}]}>Today, for you.</Text>
 </View>;
 if(!props.ready||props.loadFailed||(!rows.length&&workoutState.status!=='rest'&&!upcoming))return <View style={{gap:22}}>{header}{props.checkIn}<TodayDeck {...props} embedded items={executionItems} checkIn={undefined}/></View>;
 return <View style={{gap:22}}>
  {header}
  {props.checkIn}
  {props.activeWorkout}
  {workoutState.status==='rest'&&<View style={{backgroundColor:colors.card,borderRadius:24,overflow:'hidden'}}><AnimatedTrainingHero mode="rest"/><View style={{padding:22,gap:10}}><Text style={{fontFamily:typography.display,fontSize:29,lineHeight:36,fontWeight:'700',color:colors.ink}}>Rest day</Text><Text style={styles.body}>Recovery is part of your plan.</Text>{props.onHistory&&<MotionPressable accessibilityRole="button" onPress={()=>props.onHistory?.(props.date)} style={{minHeight:48,justifyContent:'center'}}><Text style={[styles.label,{color:colors.accent}]}>View day in Journal</Text></MotionPressable>}</View></View>}
  {movements.length>0&&<PlanMediaCard title={workoutTitle} subtitle={`${trainingHero.label} · ${workoutStatus?`Day: ${workoutStatus} · `:''}${duration} · ${heroRows.length} ${heroRows.length===1?'movement':'movements'}`} actionLabel={resumes?'Continue workout':starts?multipleSessions?'Start next session':'Start workout':props.onHistory?'View in Journal':'Review session'} disabled={workoutDisabled} onPress={openWorkout} interactiveMedia media={<AnimatedTrainingHero mode={trainingHero.mode}/>}/>}
  {upcoming&&heroRows.length>0&&<PlanMediaCard title={heroRows[0].plan.title} subtitle={`Next · ${upcomingDate} · ${trainingHero.label}`} actionLabel="View next session" disabled={props.busy} onPress={()=>props.onItem(heroRows[0])} interactiveMedia media={<AnimatedTrainingHero mode={trainingHero.mode}/>}/>}
  {props.milestone}
  {expanded&&groups.length>0&&<View style={{gap:6}}><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{flexGrow:1,paddingVertical:6}}>{groups.map((group,index)=><MotionPressable key={group.key} accessibilityRole="button" accessibilityLabel={`${group.label}, ${group.state==='done'?'complete':group.state==='partial'?'partly complete':group.state}. View details`} accessibilityHint={group.rows.map(row=>row.item.label).join(', ')} onPress={()=>props.onItem(group.rows.find(row=>currentDayMark(row,props.date)?.status!=='done')??group.rows[0])} style={{flex:1,minWidth:78,minHeight:70,alignItems:'center',gap:10}}>
   <View style={{height:30,alignSelf:'stretch',alignItems:'center',justifyContent:'center'}}>{index<groups.length-1&&<View style={{position:'absolute',left:'50%',right:'-50%',height:1,backgroundColor:colors.line}}/>}<View style={{width:26,height:26,borderRadius:13,backgroundColor:group.state==='done'?colors.accent:colors.card,alignItems:'center',justifyContent:'center',shadowColor:colors.shadow,shadowOpacity:0.14,shadowOffset:{width:0,height:2},shadowRadius:4,elevation:2}}><View style={{position:'absolute',top:2,left:5,right:5,height:8,borderRadius:8,backgroundColor:group.state==='done'?colors.onAccent:colors.soft,opacity:group.state==='done'?0.16:0.65}}/>{group.state==='done'?<View style={{width:6,height:10,borderRightWidth:1.7,borderBottomWidth:1.7,borderColor:colors.onAccent,transform:[{rotate:'45deg'}],marginTop:-3}}/>:group.state==='skipped'?<View style={{width:9,height:1.5,backgroundColor:colors.muted}}/>:<View style={{width:group.state==='partial'?10:7,height:group.state==='partial'?10:7,borderRadius:6,backgroundColor:group.state==='partial'?colors.accent:colors.muted,opacity:group.state==='partial'?1:0.45}}/>}</View>
   </View><Text style={{fontSize:12,lineHeight:17,color:colors.ink,textAlign:'center'}}>{group.label}</Text></MotionPressable>)}</ScrollView><Text style={[styles.footnote,{textAlign:'center'}]}>{groups.filter(group=>group.state==='done').length} of {groups.length} complete</Text></View>}
  {nextMeal&&<View testID="today-next-meal" style={{gap:16,padding:20,borderRadius:24,backgroundColor:colors.card,shadowColor:colors.shadow,shadowOpacity:scheme==='dark'?0.24:0.13,shadowOffset:{width:0,height:10},shadowRadius:24,elevation:3}}>
   <Text accessibilityRole="header" style={{fontFamily:typography.display,fontSize:24,lineHeight:31,fontWeight:'700',color:colors.ink}}>Next on your menu</Text>
   <MotionPressable accessibilityRole="button" accessibilityLabel={`View ${nextMeal.item.label} details`} onPress={()=>props.onItem(nextMeal)} style={{flexDirection:'row',alignItems:'center',gap:14,minHeight:84}}>
    <PlanFoodImage name={nextMeal.item.label} recipe={nextMeal.item.recipe} width={84} height={84}/>
    <View style={{flex:1,gap:5}}><Text style={{fontFamily:typography.display,fontSize:22,lineHeight:28,color:colors.ink}}>{nextMeal.item.label}</Text><Text style={styles.footnote}>{mealSlotOf(nextMeal)??'Meal'}</Text></View>
    <NavigationSymbol name="chevronRight" color={colors.muted} size={18}/>
   </MotionPressable>
   <MotionPressable accessibilityRole="button" accessibilityLabel={`Mark ${nextMeal.item.label} eaten`} accessibilityState={{disabled:props.busy}} disabled={props.busy} onPress={()=>{if(!props.busy)props.onComplete(nextMeal);}} style={[styles.button,{minHeight:52,opacity:props.busy?0.55:1}]}><Text style={{fontSize:15,lineHeight:22,fontWeight:'600',color:colors.onAction}}>Mark eaten</Text></MotionPressable>
  </View>}
  {rows.length>0&&<MotionPressable accessibilityRole="button" accessibilityState={{expanded}} onPress={()=>setExpanded(!expanded)} style={[styles.card,{minHeight:72,flexDirection:'row',alignItems:'center',justifyContent:'space-between'}]}><Text style={[styles.label,{flex:1}]}>Plan details & completion</Text><NavigationSymbol name={expanded?'minus':'plus'} color={colors.muted} size={18}/></MotionPressable>}
  {expanded&&rows.length>0&&<TodayDeck {...props} items={executionItems} checkIn={undefined} activeWorkout={workoutState.canStart?props.activeWorkout:undefined} onStart={rows=>{if(workoutState.canStart)props.onStart(rows);}}/>}
 </View>;
}
