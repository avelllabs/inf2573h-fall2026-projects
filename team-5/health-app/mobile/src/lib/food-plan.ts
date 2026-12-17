import type {Plan} from './api';
import {scaleNutrients,validLocalDate,validateNutritionFacts,type MealSlot,type NutritionFacts} from '../../../shared/nutrition';
/** A planned portion is not an intake record. Its label snapshot travels with the plan. */
export function planFromFood(input:{id:string;date:string;slot:MealSlot;slotLabel:string;quantity:number;facts:NutritionFacts}):Plan {
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.id)||!validLocalDate(input.date)||!validateNutritionFacts(input.facts)||!['breakfast','lunch','dinner','snack'].includes(input.slot)||!input.slotLabel.trim()||input.slotLabel.length>80)throw new Error('Check the food and plan date.');
 scaleNutrients(input.facts,input.quantity,input.facts.serving.unit);
 const facts=JSON.parse(JSON.stringify(input.facts)) as NutritionFacts;
 const title=facts.name.trim().slice(0,120),details=`${input.slotLabel} · ${input.quantity} ${facts.serving.unit}\n${facts.brand??''}\n${facts.serving.household??''}`.trim();
 return {id:input.id,title,kind:'meal',version:0,updated_at:'',instructions:details,structured_payload:{schema_version:1,period:input.date,time_commitment:'One planned portion',expectations:'Review the saved label and portion before eating.',items:[{label:title,day:input.date,details,minutes:null,food:{quantity:input.quantity,unit:facts.serving.unit,facts}}]}};
}
