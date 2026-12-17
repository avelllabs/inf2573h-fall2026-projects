import {useI18n} from '../lib/i18n';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import { NavigationSymbol } from './navigation/NavigationSymbol';
import type { StructuredPlan } from '../../../shared/coach';
import { mealTemplateFacts } from '../../../shared/meal-catalog';
import { scaleNutrients } from '../../../shared/nutrition';
import { parseWorkoutInstructions, prescriptionSummary } from '../lib/workout-editor';
import { parseMealInstructions } from '../lib/meal-editor';
import { parseLocalDate, localDate } from '../lib/journal-data';
import { overviewDays } from '../lib/plan-overview-days';
import { mealSlotOf, MEAL_SLOT_LABELS } from '../lib/meal-slots';
import { MealRecipeDetails } from './MealRecipeDetails';
import { PlanExerciseDetails } from './PlanExerciseDetails';
import { ExerciseThumbnail } from './ExerciseThumbnail';
import { PlanFoodImage } from './PlanFoodImage';
import { nutrientAmount } from './NutritionFactsTable';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';

export type OverviewPlan = {title:string;kind?:'workout'|'meal';instructions:string;structured_payload?:StructuredPlan|null};
export function dayLabel(day:string,locale:string){const date=parseLocalDate(day.trim());return date?date.toLocaleDateString(locale,{weekday:'short',month:'short',day:'numeric'}):day;}
const normalize=(value:string)=>value.replace(/\s+/g,' ').trim().toLowerCase();
function MealMacros({item}:{item:StructuredPlan['items'][number]}) {
 const {styles}=useAppTheme();
 let nutrients=item.recipe?mealTemplateFacts(item.recipe)?.nutrients:null;
 if(item.food){try{nutrients=scaleNutrients(item.food.facts,item.food.quantity,item.food.unit);}catch{nutrients=null;}}
 return <Text style={styles.footnote}>{nutrients?`${nutrientAmount(nutrients.kcal)} kcal · P ${nutrientAmount(nutrients.proteinG)} g · C ${nutrientAmount(nutrients.carbsG)} g · F ${nutrientAmount(nutrients.fatG)} g`:'Nutrition not available'}</Text>;
}

/** Shared draft and saved-plan view: one date at a time, with details on demand. */
export function PlanOverview({plan,version,versionLabel='Version',initialExpanded=false,initialDate}:{plan:OverviewPlan;version?:number;versionLabel?:string;initialExpanded?:boolean;initialDate?:string}){
 const {colors,styles}=useAppTheme();const ui=useThemeStyles(createOverviewStyles);const {t,language,locale}=useI18n();
 const [expanded,setExpanded]=useState(initialExpanded),[selected,setSelected]=useState('');
 const structure=plan.structured_payload;
 const days=structure?overviewDays(structure,plan.kind):[];
 const current=days.find(group=>group.day===(selected || initialDate || localDate()))??days[0];
 const details=structure?.items.map(item=>item.details)??[];
 const notes=(structure?(plan.kind==='meal'?parseMealInstructions(plan.instructions)?.notes:parseWorkoutInstructions(plan.instructions)?.notes)??plan.instructions:plan.instructions).trim();
 const extraNotes=Boolean(notes)&&!details.some(detail=>normalize(detail)===normalize(notes))&&normalize(details.join(' '))!==normalize(notes);
 return <View style={ui.container}>
  <Text style={styles.title}>{plan.title}</Text>
  {structure?<>
   <Text style={styles.footnote}>{structure.period}</Text>
   {days.length>1&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={ui.dateRail}>
    {days.map(group=><Pressable key={group.day} accessibilityRole="tab" accessibilityState={{selected:current?.day===group.day}} accessibilityLabel={`${dayLabel(group.day,locale)}${!group.rows.length?' · Rest day':''}`} onPress={()=>setSelected(group.day)} style={[ui.date,group.day===current?.day&&ui.activeDate]}>
     <Text style={[ui.dateText,group.day===current?.day&&ui.activeDateText]}>{dayLabel(group.day,locale)}</Text>
     <Text style={[ui.dateCount,group.day===current?.day&&ui.activeDateText]}>{group.rows.length?`${group.rows.length} ${plan.kind==='meal'?(group.rows.length===1?'meal':'meals'):(group.rows.length===1?'move':'moves')}`:'Rest'}</Text>
    </Pressable>)}
   </ScrollView>}
   {current&&<View style={ui.day}>
    <Text accessibilityRole="header" style={styles.label}>{dayLabel(current.day,locale)}</Text>
    {!current.rows.length?<View style={ui.rest}><Text style={styles.title}>Rest day</Text><Text style={styles.footnote}>No training scheduled.</Text>{expanded&&current.restNotes.map((note,index)=><Text key={index} style={styles.body}>{note}</Text>)}</View>:current.rows.map(({item,index})=><View key={index} style={ui.item}>
     <View style={ui.itemHeading}>
      {plan.kind==='meal'?<PlanFoodImage name={item.label} recipe={item.recipe} width={64} height={64}/>:item.exercise?<ExerciseThumbnail exerciseId={item.exercise.exercise_id} width={64} height={64}/>:null}
      <View style={{flex:1,gap:5}}>{plan.kind==='meal'&&<Text style={ui.meta}>{mealSlotOf({item})?MEAL_SLOT_LABELS[mealSlotOf({item})!][0]:'Meal'}{item.recipe?` · ${item.recipe.portion_servings} ${item.recipe.portion_servings===1?'serving':'servings'}`:item.food?` · ${item.food.quantity} ${item.food.unit}`:''}</Text>}<Text style={ui.itemTitle}>{item.label}</Text>
       {item.exercise&&prescriptionSummary(item,language)?<Text style={ui.meta}>{prescriptionSummary(item,language)}</Text>:item.minutes!=null?<Text style={ui.meta}>{item.minutes} min{plan.kind==='meal'?' prep':''}</Text>:null}
       {plan.kind==='meal'&&<MealMacros item={item}/>}
      </View>
     </View>
     {item.exercise?.load_kg != null&&item.exercise.load?.source==='coach_estimate'&&<Text style={styles.footnote}>{item.exercise.load.guidance}</Text>}
     {expanded&&<>{plan.kind==='meal'?<MealRecipeDetails details={item.details} mealName={item.label} recipe={item.recipe} food={item.food}/>:<Text style={styles.body}>{item.details}</Text>}<PlanExerciseDetails item={item}/></>}
    </View>)}
   </View>}
   {expanded&&<View style={ui.context}><Text style={styles.label}>{t('Plan guidance','计划说明')}</Text><Text style={styles.footnote}>{structure.time_commitment}</Text><Text style={styles.body}>{structure.expectations}</Text>{extraNotes&&<Text selectable style={styles.footnote}>{notes}</Text>}{version!==undefined&&<Text style={styles.footnote}>{versionLabel} {version}</Text>}</View>}
  </>:<Text selectable numberOfLines={expanded?undefined:3} style={styles.body}>{notes}</Text>}
  <Pressable accessibilityRole="button" accessibilityLabel={expanded?'Hide full plan details':'Show full plan details'} accessibilityState={{expanded}} onPress={()=>setExpanded(!expanded)} style={ui.disclosure}><Text style={ui.disclosureText}>{expanded?'Hide details':'Details & guidance'}</Text><NavigationSymbol name={expanded?'minus':'plus'} color={colors.accent} size={18}/></Pressable>
 </View>;
}
const createOverviewStyles=(colors:AppColors,target:number)=>StyleSheet.create({
 container:{gap:12},dateRail:{gap:8,paddingVertical:4},date:{minHeight:target,minWidth:94,paddingHorizontal:12,paddingVertical:10,borderRadius:14,gap:5,backgroundColor:colors.soft},activeDate:{backgroundColor:colors.accentContainer},dateText:{color:colors.ink,fontSize:13,lineHeight:18,fontWeight:'600'},dateCount:{color:colors.muted,fontSize:12,lineHeight:16},activeDateText:{color:colors.onAccentContainer},
 day:{gap:14,paddingTop:6},item:{gap:12},itemHeading:{flexDirection:'row',alignItems:'center',gap:12,minHeight:68},itemTitle:{fontSize:16,lineHeight:22,fontWeight:'600',color:colors.ink},meta:{fontSize:13,lineHeight:19,color:colors.muted},rest:{gap:8,padding:20,borderRadius:20,backgroundColor:colors.successSoft},context:{gap:10,paddingTop:12},disclosure:{minHeight:target,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},disclosureText:{fontSize:14,fontWeight:'500',color:colors.accent}
});
