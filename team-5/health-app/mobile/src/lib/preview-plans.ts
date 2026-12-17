import type { Plan } from './api';
import { shiftDate } from './plan-dashboard';
import { planningWeekDates } from './week-planning';
import { exerciseCatalog } from '../../../shared/exercises';
import { mealCatalog, mealTemplateRecipe } from '../../../shared/meal-catalog';

/** Fictional interaction fixtures, isolated from account records and AI responses. */
export function previewPlans(today:string, variant?:string):Plan[] {
 const dates=planningWeekDates(today); const stamp=new Date().toISOString();
 const structure={schema_version:1 as const,period:'Sample week',time_commitment:'At your pace',expectations:'Illustrative plan for exploring the interface.'};
 const menu=[['yogurt-berries','Breakfast'],['lemon-chicken-bowl','Lunch'],['salmon-greens','Dinner']].map(([id,slot])=>{
  const entry=mealCatalog.find(meal=>meal.id===id);
  if(!entry)throw new Error('The sample menu recipe is unavailable.');
  return {label:entry.name,recipe:mealTemplateRecipe(id,slot),minutes:entry.prepMinutes};
 });
 const moves=[['Goblet squat','dumbbell_goblet_squat',10],['Dumbbell row','dumbbell_single_arm_row',10],['Glute bridge','glute_bridge',12],['Dead bug','dead_bug',8]] as const;
 const plans:Plan[] = [
 {id:'preview-meals',kind:'meal',title:'Your daily menu',version:1,instructions:'Synthetic sample plan',updated_at:stamp,structured_payload:{...structure,items:dates.flatMap(day=>menu.map(item=>({...item,day,details:''}))) }},
 ...[today,shiftDate(today,2)].map((day,index)=>({id:`preview-training-${index}`,kind:'workout' as const,title:'Full-body strength',version:1,instructions:'Synthetic sample session',updated_at:stamp,structured_payload:{...structure,items:moves.map(([label,exercise_id,reps])=>({label,day,details:'Move within a comfortable range.',minutes:5,exercise:{exercise_id,catalog_version:exerciseCatalog.catalogVersion,sets:3,reps,rest_seconds:45,load_kg:null,side:'both' as const}}))}})),
 ];
 const first=plans.find(plan=>plan.id==='preview-training-0')!;
 if(variant==='cardio'){
  const exercise=exerciseCatalog.exercises.find(entry=>entry.id==='brisk_level_walk')!;
  first.title='A little fresh air';
  first.structured_payload={...structure,items:[{label:exercise.nameEn,day:today,details:'Synthetic sample: walk at a comfortable, steady pace.',minutes:20,exercise:{exercise_id:exercise.id,catalog_version:exerciseCatalog.catalogVersion,sets:1,reps:null,rest_seconds:null,load_kg:null,side:null}}]};
 }else if(variant==='rest'){
  first.title='Time to recover';
  first.structured_payload={...structure,items:[{label:'Rest day',day:today,details:'Synthetic sample recovery day.',minutes:0,exercise:null}]};
 }else if(variant==='upcoming'){
  first.structured_payload={...first.structured_payload!,items:first.structured_payload!.items.map(item=>({...item,day:shiftDate(today,1)}))};
 }
 return plans;
}
