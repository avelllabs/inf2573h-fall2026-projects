import type {OnboardingDraft} from './onboarding-draft';
import type {ProfileInput} from './wellness';

export type ChoiceKey=keyof OnboardingDraft;
export type Language='en'|'zh';
export type Choice={value:string;en:string;zh:string;exclusive?:boolean;aliases?:string[]};
/**
 * `options` are offered; `legacy` are earlier answers that stay readable (and removable) but are no longer offered.
 * Values are locale-independent readable English so the server coach can read them as plain text.
 */
export type Question={key:ChoiceKey;en:string;zh:string;multiple?:boolean;options:Choice[];legacy?:Choice[]};
export type CardKey='goal'|'horizon'|'experience'|'time'|'equipment'|'body'|'diet'|'cuisine'|'meals'|'allergies'|'sleep_schedule'|'sleep_target';
export type Copy=readonly [en:string,zh:string];
export type ChapterKey='movement'|'food'|'recovery';
export const chapters:readonly {key:ChapterKey;label:Copy}[]=[{key:'movement',label:['Move','运动']},{key:'food',label:['Eat','饮食']},{key:'recovery',label:['Rest','休息']}];
export type Card={key:CardKey;chapter:ChapterKey;fields:readonly ChoiceKey[];eyebrow:Copy;title:Copy;hint:Copy;review:Copy};

/** Same limit as the wellness_profiles text check constraints and the coach context bound. */
export const TEXT_LIMIT=2000;
/** Prefix of the one free-text line kept inside `considerations`, after the chosen conditions. */
export const NOTES_PREFIX='Notes: ';

export const questions:Record<ChoiceKey,Question>={
 goal:{key:'goal',en:'What matters most right now?',zh:'现在你最在意什么？',options:[
  {value:'move more',en:'Move more',zh:'多动一动'},
  {value:'build strength and fitness',en:'Get stronger',zh:'变得更强壮',aliases:['Build strength & fitness','提升力量与体能']},
  {value:'eat better',en:'Eat better',zh:'吃得更好'},
  {value:'lose weight gently',en:'Lose weight gently',zh:'温和地减重'},
  {value:'improve sleep and everyday energy',en:'Sleep and energy',zh:'睡眠与精力'}],
  legacy:[
  {value:'build a sustainable routine',en:'Build a routine',zh:'建立习惯'},
  {value:'restart gently',en:'Start again gently',zh:'温和地重新开始'},
  {value:'improve everyday energy',en:'Feel more energetic',zh:'提升日常精力'},
  {value:'manage weight sustainably',en:'Manage weight sustainably',zh:'可持续地管理体重'}]},
 available_minutes:{key:'available_minutes',en:'How long can you usually move?',zh:'每次通常能运动多久？',options:[
  {value:'15',en:'15 minutes',zh:'15 分钟'},{value:'30',en:'30 minutes',zh:'30 分钟'},
  {value:'45',en:'45 minutes',zh:'45 分钟'},{value:'60',en:'60 minutes',zh:'60 分钟'}]},
 considerations:{key:'considerations',en:'Any injury or health condition?',zh:'有没有伤病或慢性病？',multiple:true,options:[
  {value:'no known injuries or health conditions',en:'None',zh:'没有',exclusive:true},
  {value:'careful with knees',en:'Knee',zh:'膝盖'},
  {value:'careful with back',en:'Back',zh:'背部'},
  {value:'careful with shoulders',en:'Shoulder',zh:'肩部'},
  {value:'heart condition',en:'Heart condition',zh:'心脏疾病'},
  {value:'high blood pressure',en:'High blood pressure',zh:'高血压'},
  {value:'diabetes',en:'Diabetes',zh:'糖尿病'},
  {value:'pregnant or postpartum',en:'Pregnant or postpartum',zh:'怀孕或产后'}],
  legacy:[
  {value:'no known movement limitations',en:'Nothing known',zh:'没有已知限制'},
  {value:'prefer low-impact movement',en:'Prefer low impact',zh:'希望减少冲击'},
  {value:'prefer avoiding floor exercises',en:'Avoid floor exercises',zh:'尽量不做地面动作'},
  {value:'movement limitations need discussion before exercise recommendations',en:'I have something to discuss first',zh:'有情况需要先和教练说明'},
  {value:'movement limitations unknown; clarify before exercise recommendations',en:'Not sure / decide later',zh:'不确定，稍后再聊'}]},
 experience:{key:'experience',en:'Where are you with movement?',zh:'你现在的运动基础是？',options:[
  {value:'rarely or never exercises at the moment',en:'Rarely or never',zh:'很少或几乎不运动'},
  {value:'returning',en:'Returning after a break',zh:'休息一段时间后重新开始',aliases:['Returning','重新开始']},
  {value:'exercises now and then',en:'Now and then',zh:'偶尔运动'},
  {value:'exercises 3 or more times a week',en:'3 or more times a week',zh:'每周 3 次或以上'}],
  legacy:[
  {value:'beginner',en:'New to this',zh:'刚刚开始'},
  {value:'regular',en:'Already active',zh:'已有运动习惯',aliases:['已有习惯']}]},
 equipment:{key:'equipment',en:'What can you use?',zh:'你方便使用什么？',multiple:true,options:[
  {value:'bodyweight only, no equipment',en:'No equipment',zh:'徒手，无器械',exclusive:true},
  {value:'dumbbells',en:'Dumbbells',zh:'哑铃'},
  {value:'resistance bands',en:'Resistance bands',zh:'弹力带'},
  {value:'gym access',en:'Full gym',zh:'完整健身房',aliases:['A gym','健身房']}],
  legacy:[
  {value:'exercise mat',en:'A mat',zh:'瑜伽垫'},
  {value:'dumbbells or resistance bands',en:'Weights or bands',zh:'哑铃或弹力带'},
  {value:'outdoor walking space',en:'Outdoor space',zh:'户外空间'}]},
 plan_period:{key:'plan_period',en:'When shall we check in?',zh:'多久回顾一次计划？',options:[
  {value:'1 week',en:'In 1 week',zh:'1 周后'},{value:'2 weeks',en:'In 2 weeks',zh:'2 周后'},{value:'4 weeks',en:'In 4 weeks',zh:'4 周后'}]},
 diet_preferences:{key:'diet_preferences',en:'How do you like to eat?',zh:'你习惯怎样吃？',options:[
  {value:'no particular dietary preference',en:'Flexible',zh:'都可以'},
  {value:'vegetarian',en:'Vegetarian',zh:'素食'},{value:'vegan',en:'Plant based',zh:'纯植物饮食'},
  {value:'pescatarian',en:'Pescatarian',zh:'鱼素'},{value:'halal',en:'Halal',zh:'清真'},
  {value:'dietary needs to discuss before meal suggestions',en:'Something else',zh:'有其他要求'}]},
 cuisine_preferences:{key:'cuisine_preferences',en:'What flavours feel like you?',zh:'你喜欢哪些口味？',multiple:true,options:[
  {value:'Chinese',en:'Chinese',zh:'中餐'},{value:'Japanese',en:'Japanese',zh:'日式'},{value:'Korean',en:'Korean',zh:'韩式'},
  {value:'Mediterranean',en:'Mediterranean',zh:'地中海'},{value:'South Asian',en:'South Asian',zh:'南亚'},
  {value:'Western / simple meals',en:'Western / simple',zh:'西式与简餐'},{value:'Flexible / no preference',en:'Open to anything',zh:'都可以',exclusive:true}]},
 meals_per_day:{key:'meals_per_day',en:'How many meals in your usual day?',zh:'你平时一天吃几餐？',options:[
  {value:'1',en:'1 meal',zh:'1 餐'},{value:'2',en:'2 meals',zh:'2 餐'},{value:'3',en:'3 meals',zh:'3 餐'},
  {value:'4',en:'4 meals',zh:'4 餐'},{value:'5',en:'5 meals',zh:'5 餐'},{value:'6',en:'6 meals',zh:'6 餐'}]},
 allergies:{key:'allergies',en:'Any food allergies?',zh:'有哪些食物过敏？',multiple:true,options:[
  {value:'no known food allergies',en:'None known',zh:'没有已知过敏',exclusive:true},
  {value:'food allergies unknown; clarify before meal suggestions',en:'Not sure',zh:'还不确定',exclusive:true},
  {value:'peanut allergy',en:'Peanuts',zh:'花生'},{value:'tree nut allergy',en:'Tree nuts',zh:'坚果'},
  {value:'milk allergy',en:'Milk',zh:'牛奶'},{value:'egg allergy',en:'Eggs',zh:'鸡蛋'},
  {value:'fish or shellfish allergy',en:'Fish / shellfish',zh:'鱼或贝类'},{value:'soy allergy',en:'Soy',zh:'大豆'},
  {value:'wheat allergy',en:'Wheat',zh:'小麦'},{value:'sesame allergy',en:'Sesame',zh:'芝麻'},
  {value:'other food allergy; clarify before meal suggestions',en:'Another allergy',zh:'其他过敏'}]},
 sleep_target_hours:{key:'sleep_target_hours',en:'Your sleep goal?',zh:'你希望睡多久？',options:[
  {value:'6',en:'6 hours',zh:'6 小时'},{value:'7',en:'7 hours',zh:'7 小时'},{value:'7.5',en:'7½ hours',zh:'7.5 小时'},
  {value:'8',en:'8 hours',zh:'8 小时'},{value:'8.5',en:'8½ hours',zh:'8.5 小时'},{value:'9',en:'9 hours',zh:'9 小时'}]},
 usual_bedtime:{key:'usual_bedtime',en:'Bedtime',zh:'睡觉时间',options:[]},
 usual_wake_time:{key:'usual_wake_time',en:'Wake-up',zh:'起床时间',options:[]},
};

/** Twelve optional questions in three chapters. The time dial edits one paired routine, never a sleep record. */
export const cards:readonly Card[]=[
 {key:'goal',chapter:'movement',fields:['goal'],eyebrow:['Your direction','从你开始'],title:['What matters\nmost right now?','现在最想\n改变什么？'],hint:['Choose one.','选一个。'],review:['Goal','目标']},
 {key:'horizon',chapter:'movement',fields:['plan_period'],eyebrow:['A small horizon','给自己一点时间'],title:['When shall we\ncheck in?','多久回顾\n一次计划？'],hint:['A moment to reflect and adjust.','到时一起回顾、调整。'],review:['Check-in horizon','回顾周期']},
 {key:'experience',chapter:'movement',fields:['experience'],eyebrow:['Your starting point','现在的你'],title:['Where are you\nstarting?','你现在的\n运动基础是？'],hint:['Choose what feels closest.','选最接近你的。'],review:['Activity now','运动基础']},
 {key:'time',chapter:'movement',fields:['available_minutes'],eyebrow:['Make room','留一点时间'],title:['How much time\nfeels doable?','每次运动多久\n比较合适？'],hint:['Per session.','每次的可用时间。'],review:['Time per session','每次时长']},
 {key:'equipment',chapter:'movement',fields:['equipment'],eyebrow:['Your space','你的运动空间'],title:['What can\nyou use?','你方便\n使用什么？'],hint:['Choose any.','可以多选。'],review:['Equipment','器材']},
 {key:'body',chapter:'movement',fields:['considerations'],eyebrow:['Listen to your body','照顾好自己'],title:['Anything to\nwork around?','身体有哪些\n需要注意的？'],hint:['Injuries or health conditions. Choose any.','伤病或健康状况，可以多选。'],review:['Body considerations','身体注意事项']},
 {key:'diet',chapter:'food',fields:['diet_preferences'],eyebrow:['At your table','你的餐桌'],title:['How do you\nlike to eat?','你习惯\n怎样吃？'],hint:['Choose one.','选一个。'],review:['Eating preferences','饮食偏好']},
 {key:'cuisine',chapter:'food',fields:['cuisine_preferences'],eyebrow:['Familiar flavours','喜欢的味道'],title:['What flavours\nfeel like you?','你喜欢\n哪些口味？'],hint:['Choose any.','可以多选。'],review:['Cuisines','菜系']},
 {key:'meals',chapter:'food',fields:['meals_per_day'],eyebrow:['Your everyday rhythm','平时的节奏'],title:['How many meals\nin your day?','你平时\n一天吃几餐？'],hint:['Your usual routine.','按平时的情况选。'],review:['Meals per day','每日餐次']},
 {key:'allergies',chapter:'food',fields:['allergies'],eyebrow:['Food that fits','吃得安心'],title:['Any food\nallergies?','有哪些\n食物过敏？'],hint:['Choose any. Unsure? You can skip.','可以多选，不确定可跳过。'],review:['Food allergies','食物过敏']},
 {key:'sleep_schedule',chapter:'recovery',fields:['usual_bedtime','usual_wake_time'],eyebrow:['Wind down','慢下来'],title:['When do you\nrest and rise?','你通常几点\n睡觉和起床？'],hint:['Your usual local times.','你平时的当地时间。'],review:['Sleep routine','作息时间']},
 {key:'sleep_target',chapter:'recovery',fields:['sleep_target_hours'],eyebrow:['Room to recharge','留一点休息空间'],title:['Your sleep\ngoal?','你希望\n睡多久？'],hint:['Your preference, to discuss with your coach.','按你的期望选，之后可和教练讨论。'],review:['Sleep goal','睡眠目标']},
];
export const cardFields:readonly ChoiceKey[]=cards.flatMap(card=>card.fields);

function match(question:Question,value:string){
 return [...question.options,...(question.legacy??[])].find(option=>[option.value,option.en,option.zh,...(option.aliases??[])].includes(value));
}

/** Split `considerations` into the chosen condition lines and the free-text note line. */
export function parseConsiderations(raw:string):{choices:string;notes:string}{
 const lines=raw.split('\n');
 const index=lines.findIndex(line=>line.startsWith(NOTES_PREFIX.trimEnd()));
 if(index<0)return {choices:raw,notes:''};
 const first=lines[index].slice(NOTES_PREFIX.trimEnd().length).replace(/^ /,'');
 return {choices:lines.slice(0,index).join('\n'),notes:[first,...lines.slice(index+1)].join(' ')};
}
/** Room left for the note so the whole field stays within TEXT_LIMIT. */
export function notesLimit(choices:string):number{
 const lines=choices.split('\n').filter(line=>line.trim()).join('\n');
 return Math.max(0,TEXT_LIMIT-lines.length-(lines?1:0)-NOTES_PREFIX.length);
}
/**
 * One readable text: each chosen condition on its own line, then `Notes: …` (one line).
 * Notes are kept as typed (only line breaks become spaces) and cut to the room left.
 */
export function formatConsiderations(choices:string,notes:string):string{
 const lines=choices.split('\n').filter(line=>line.trim());
 // Never cut an emoji in half: a lone surrogate is not valid text for the database.
 const note=notes.replace(/[\r\n]+/g,' ').slice(0,notesLimit(choices)).replace(/[\uD800-\uDBFF]$/,'');
 return [...lines,...(note?[NOTES_PREFIX+note]:[])].join('\n');
}
/** Trim the note and drop empty lines before saving; '' means unknown. Nothing is cut here: an over-long value is refused. */
export function normalizeConsiderations(raw:string):string{
 const {choices,notes}=parseConsiderations(raw);
 const note=notes.replace(/[\r\n]+/g,' ').trim();
 return [...choices.split('\n').map(line=>line.trim()).filter(Boolean),...(note?[NOTES_PREFIX+note]:[])].join('\n');
}
export function setConsiderationNotes(raw:string,notes:string):string{
 return formatConsiderations(parseConsiderations(raw).choices,notes);
}
function choicesOf(question:Question,raw:string){return question.key==='considerations'?parseConsiderations(raw).choices:raw;}
function withChoices(question:Question,raw:string,choices:string){
 return question.key==='considerations'?formatConsiderations(choices,parseConsiderations(raw).notes):choices;
}

/** Locale-independent values; English, Chinese and earlier labels resolve to the same saved value. */
export function selectedValues(question:Question,raw:string):string[]{
 const text=choicesOf(question,raw);
 if(!text.trim())return [];
 const exact=match(question,text);if(exact)return [exact.value];
 return [...new Set(text.split('\n').filter(value=>value.trim()).map(value=>match(question,value)?.value??value))];
}
/** Offered options toggle; a single choice replaces earlier answers, an exclusive choice replaces the others. */
export function toggleChoice(question:Question,raw:string,value:string):string{
 if(!value)return clearChoices(question,raw);
 const option=question.options.find(item=>item.value===value);
 if(!option)return raw;
 const selected=selectedValues(question,raw);
 let next:string[];
 if(selected.includes(value))next=selected.filter(item=>item!==value);
 else if(!question.multiple||option.exclusive)next=[value];
 else next=[...selected.filter(item=>!question.options.find(choice=>choice.value===item)?.exclusive),value];
 return withChoices(question,raw,next.join('\n'));
}
/** Remove one selected value, including an earlier answer that is no longer offered. */
export function removeValue(question:Question,raw:string,value:string):string{
 return withChoices(question,raw,selectedValues(question,raw).filter(item=>item!==value).join('\n'));
}
/** "Clear this answer": the chosen options go; a typed note stays until the person edits it. */
export function clearChoices(question:Question,raw:string):string{return withChoices(question,raw,'');}
export function isOffered(question:Question,value:string){return question.options.some(option=>option.value===value);}

export function choiceLabel(question:Question,value:string,language:Language){
 const option=match(question,value);
 if(option)return option[language];
 if(question.key==='available_minutes'&&/^\d{1,4}$/.test(value))return language==='zh'?`${value} 分钟`:`${value} minutes`;
 if(question.key==='sleep_target_hours'&&/^\d+(?:\.\d+)?$/.test(value))return language==='zh'?`${value} 小时`:`${value} hours`;
 return value;
}
export function summaryValue(key:ChoiceKey,raw:string,language:Language):string{
 const question=questions[key];
 const labels=selectedValues(question,raw).map(value=>choiceLabel(question,value,language)).join(language==='zh'?'、':', ');
 if(key!=='considerations')return labels;
 const notes=parseConsiderations(raw).notes.trim();
 return [labels,notes?(language==='zh'?'补充：':'Notes: ')+notes:''].filter(Boolean).join(' · ');
}
/** Review text for one card; '' means not answered. */
export function cardSummary(card:Card,draft:OnboardingDraft,language:Language):string{
 if(card.key==='sleep_schedule')return card.fields.filter(field=>draft[field]).map(field=>`${questions[field][language]} ${draft[field]}`).join(' · ');
 return card.fields.map(field=>summaryValue(field,draft[field],language)).filter(Boolean).join(' · ');
}
/** "Skip for now" at sign-up leaves the card unanswered (unknown), so the review shows Not answered. */
export function skipCard(draft:OnboardingDraft,key:CardKey):OnboardingDraft{
 const card=cards.find(item=>item.key===key);
 return card?{...draft,...Object.fromEntries(card.fields.map(field=>[field,'']))}:draft;
}

/**
 * The save patch: only card fields that differ from `initial` (the saved profile, or empty for a new person),
 * so every other saved preference is left untouched. Empty answers are sent as null (unknown).
 * `onboarding_completed_at` is set on every confirmed save, as before.
 */
export function profilePatch(draft:OnboardingDraft,initial:OnboardingDraft,completedAt:string):ProfileInput{
 const patch:ProfileInput={};
 for(const field of cardFields){
  if(draft[field]===initial[field])continue;
  if(field==='available_minutes'){
   const text=draft[field].trim();
   const minutes=text?Number(text):null;
   if(minutes!==null&&(!/^\d+$/.test(text)||!Number.isInteger(minutes)||minutes<1||minutes>1440))throw new RangeError('Choose a whole number of minutes from 1 to 1440.');
   patch.available_minutes=minutes;
   continue;
  }
  if(field==='meals_per_day'){
   const text=draft[field].trim();
   if(text&&!/^[1-6]$/.test(text))throw new RangeError('Choose an exact meal count from 1 to 6.');
   patch.meals_per_day=text?Number(text):null;
   continue;
  }
  if(field==='sleep_target_hours'){
   const text=draft[field].trim();const hours=text?Number(text):null;
   if(hours!==null&&(!/^\d+(?:\.\d+)?$/.test(text)||!Number.isFinite(hours)||hours<0||hours>24))throw new RangeError('Choose sleep hours from 0 to 24.');
   patch.sleep_target_hours=hours;
   continue;
  }
  if(field==='usual_bedtime'||field==='usual_wake_time'){
   const text=draft[field].trim();
   if(text&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(text))throw new RangeError('Choose a local clock time in HH:mm.');
   patch[field]=text||null;
   continue;
  }
  const text=field==='considerations'?normalizeConsiderations(draft[field]):draft[field].trim();
  if(text.length>TEXT_LIMIT)throw new RangeError('This answer is longer than 2,000 characters.');
  patch[field]=text||null;
 }
 patch.onboarding_completed_at=completedAt;
 return patch;
}
