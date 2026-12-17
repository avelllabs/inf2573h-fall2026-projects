import {draftFromProfile, type OnboardingDraft} from './onboarding-draft';
import {profilePatch, TEXT_LIMIT} from './onboarding-options';
import type {ProfileInput, WellnessProfile} from './wellness';

/**
 * Deployed wellness profiles have bounded text columns, not a demographics schema.
 * Keep structured, readable context in a versioned section of those existing columns.
 * The plain-text prefix is editable legacy content and is never silently discarded.
 * These are preferences, not verified medical facts, body records, or calorie targets.
 */
const START = '--- Forme onboarding v1 ---';
const END = '--- End Forme onboarding ---';
export const blankAnswers = {
  adult_confirmed:'', consent:'', terms_version:'', health_storage_consent:'', health_ai_consent:'', age:'', gender:'', gender_detail:'', height_cm:'', weight_kg:'',
  goal:'', obstacle:'', training:'', active_days:'', daily_movement:'', weekdays:'', minutes:'', flexible_days:'',
  location:'', equipment:'', physical_state:'', injury_area:'', injury_stage:'', avoid_movements:'',
  access_needs:'', access_equipment:'', health_context:'', health_details:'', clinician_guidance:'', legacy_considerations:'',
  diet:'', dietary_details:'', allergy_state:'', food_allergies:'', intolerances:'', legacy_allergies:'',
  cuisines:'', likes:'', dislikes:'', cooking:'', cooking_minutes:'', budget:'', appliances:'', meals:'',
  sleep_hours:'', sleep_quality:'', energy:'', stress:'', support:'', fallback_minutes:'', presenter:'',
} as const;
export type AnswerKey = keyof typeof blankAnswers;
export type OnboardingAnswers = {[K in AnswerKey]:string};
export const answerKeys = Object.keys(blankAnswers) as AnswerKey[];
export const freshAnswers = ():OnboardingAnswers => ({...blankAnswers});

type Carrier = 'goal'|'experience'|'equipment'|'considerations'|'diet_preferences'|'allergies';
type Group = {field:Carrier; primary:AnswerKey; fields:readonly AnswerKey[]};
const groups:readonly Group[] = [
  {field:'goal',primary:'goal',fields:['obstacle','support','fallback_minutes']},
  {field:'experience',primary:'training',fields:['active_days','daily_movement','sleep_hours','sleep_quality','energy','stress','presenter']},
  {field:'equipment',primary:'equipment',fields:['location','weekdays','flexible_days']},
  {field:'considerations',primary:'legacy_considerations',fields:['adult_confirmed','consent','terms_version','health_storage_consent','health_ai_consent','age','gender','gender_detail','height_cm','weight_kg','physical_state','injury_area','injury_stage','avoid_movements','access_needs','access_equipment','health_context','health_details','clinician_guidance']},
  {field:'diet_preferences',primary:'diet',fields:['dietary_details','likes','dislikes','cooking','cooking_minutes','budget','appliances']},
  {field:'allergies',primary:'legacy_allergies',fields:['allergy_state','food_allergies','intolerances']},
];
export const answerLabels:Record<AnswerKey,string> = {
  terms_version:'Terms version',health_storage_consent:'Optional health storage',health_ai_consent:'Optional health AI context',
  adult_confirmed:'Adult eligibility',consent:'Profile use acknowledged',age:'Age in years',gender:'Gender identity',gender_detail:'Gender in own words',height_cm:'Height in cm',weight_kg:'Weight in kg',
  goal:'Main goal',obstacle:'Usual obstacle',training:'Training experience',active_days:'Recent active days per week',daily_movement:'Daily movement',weekdays:'Preferred training days',minutes:'Minutes per session',flexible_days:'Flexible training days',
  location:'Training location',equipment:'Available equipment',physical_state:'Movement considerations status',injury_area:'Pain or injury area',injury_stage:'Pain or injury stage',avoid_movements:'Movements to avoid',access_needs:'Functional access needs',access_equipment:'Access equipment or support',health_context:'Health context status',health_details:'Relevant health details',clinician_guidance:'Existing clinician guidance',legacy_considerations:'Earlier body considerations',
  diet:'Eating style',dietary_details:'Dietary requirements',allergy_state:'Food restriction status',food_allergies:'Food allergies',intolerances:'Food intolerances',legacy_allergies:'Earlier food restrictions',cuisines:'Favourite cuisines',likes:'Foods enjoyed',dislikes:'Foods disliked (not allergies)',cooking:'Cooking routine',cooking_minutes:'Cooking time in minutes',budget:'Food budget',appliances:'Available kitchen equipment',meals:'Meals per day',
  sleep_hours:'Usual sleep hours',sleep_quality:'Sleep quality',energy:'Usual energy',stress:'Usual stress',support:'Preferred support',fallback_minutes:'Busy-day movement minutes',presenter:'Exercise demo presenter (visual preference only)',
};

function readSection(raw:string, group:Group):{prefix:string;values:Partial<OnboardingAnswers>;extra:string[]} {
  const start=raw.indexOf(START+'\n');
  const end=start<0?-1:raw.indexOf('\n'+END,start);
  if(start<0||end<0)return {prefix:raw,values:{},extra:[]};
  const values:Partial<OnboardingAnswers>={},extra:string[]=[];
  for(const line of raw.slice(start+START.length+1,end).split('\n')) {
    const key=group.fields.find(field=>line.startsWith(answerLabels[field]+': '));
    if(!key){extra.push(line);continue;}
    try {const value:unknown=JSON.parse(line.slice(answerLabels[key].length+2));if(typeof value==='string')values[key]=value;else extra.push(line);} catch {extra.push(line);}
  }
  const before=raw.slice(0,start).replace(/\n$/,'');
  const after=raw.slice(end+END.length+1).replace(/^\n/,'');
  return {prefix:[before,after].filter(Boolean).join('\n'),values,extra};
}

export function answersFromProfile(profile:Partial<WellnessProfile>|OnboardingDraft|null|undefined):OnboardingAnswers {
  const base=draftFromProfile(profile),answers=freshAnswers();
  for(const group of groups){const section=readSection(base[group.field],group);answers[group.primary]=section.prefix;Object.assign(answers,section.values);}
  answers.minutes=base.available_minutes;
  answers.meals=base.meals_per_day;
  answers.cuisines=base.cuisine_preferences;
  // A target is not evidence of usual sleep; do not convert the old target into an actual habit.
  return answers;
}

export function normalizeAnswers(value:unknown):OnboardingAnswers {
  const source=value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
  return Object.fromEntries(answerKeys.map(key=>[key,typeof source[key]==='string'?source[key].slice(0,TEXT_LIMIT):''])) as OnboardingAnswers;
}

/** BMI is a ratio only: never a diagnosis, category, weight-loss decision or saved measurement. */
export function onboardingBmi(answers:Pick<OnboardingAnswers,'height_cm'|'weight_kg'>):number|null {
  const height=Number(answers.height_cm),weight=Number(answers.weight_kg);
  if(!/^\d+(?:\.\d+)?$/.test(answers.height_cm.trim())||!/^\d+(?:\.\d+)?$/.test(answers.weight_kg.trim())||!Number.isFinite(height)||!Number.isFinite(weight)||height<50||height>260||weight<15||weight>500)return null;
  return Math.round(weight/((height/100)**2)*10)/10;
}

export type ImperialBody={feet:string;inches:string;pounds:string};
type BodyMeasurements=Pick<OnboardingAnswers,'height_cm'|'weight_kg'>;
const numericText=(value:string)=>/^\d+(?:\.\d+)?$/.test(value.trim())&&Number.isFinite(Number(value));
const roundedText=(value:number,precision=2)=>String(Number(value.toFixed(precision)));
export function imperialFromMetric(body:BodyMeasurements):ImperialBody {
  const total=numericText(body.height_cm)?Number(body.height_cm)/2.54:null;
  let feet=total===null?null:Math.floor(total/12),inches=total===null?null:Number((total%12).toFixed(3));
  if(inches===12){feet=(feet??0)+1;inches=0;}
  return {feet:feet===null?'':String(feet),inches:inches===null?'':String(inches),pounds:numericText(body.weight_kg)?roundedText(Number(body.weight_kg)/0.45359237):''};
}
/** Empty stays unknown; a partial ft/in pair is never treated as a complete height. */
export function metricFromImperial(body:ImperialBody):BodyMeasurements&{error:string|null} {
  let height_cm='',weight_kg='',error:string|null=null;
  const feet=body.feet.trim(),inches=body.inches.trim(),pounds=body.pounds.trim();
  if(feet||inches){
    if(!feet||!inches)error='Enter both feet and inches, or clear both height fields.';
    else if(!/^\d+$/.test(feet)||!numericText(inches)||Number(inches)>=12)error='Use whole feet and inches from 0 to less than 12.';
    else {height_cm=roundedText((Number(feet)*12+Number(inches))*2.54);if(Number(height_cm)<50||Number(height_cm)>260)error='Check your height. Forme accepts heights from 50 to 260 cm.';}
  }
  if(pounds){
    if(!numericText(pounds))error??='Enter your weight in pounds, or clear this detail.';
    else {weight_kg=roundedText(Number(pounds)*0.45359237);if(Number(weight_kg)<15||Number(weight_kg)>500)error??='Check your weight. Forme accepts weights from 33.1 to 1,102.3 lb.';}
  }
  return {height_cm,weight_kg,error};
}

export const onboardingChapters = ['About you','Your movement','Your food','Your rhythm'] as const;
export const onboardingSteps = [
  {id:'age',chapter:0,title:'How old are you?',review:'Age',fields:['age']},
  {id:'gender',chapter:0,title:'How do you describe your gender?',review:'Gender',fields:['gender']},
  {id:'gender_detail',chapter:0,title:'In your own words.',review:'Gender description',fields:['gender_detail']},
  {id:'height',chapter:0,title:'How tall are you?',review:'Height',fields:['height_cm']},
  {id:'weight',chapter:0,title:'What is your current weight?',review:'Weight',fields:['weight_kg']},
  {id:'goal',chapter:0,title:'What are you working toward?',review:'Your direction',fields:['goal']},
  {id:'obstacle',chapter:0,title:'What gets in the way?',review:'Usual obstacle',fields:['obstacle']},
  {id:'experience',chapter:1,title:'Where are you starting?',review:'Training experience',fields:['training']},
  {id:'active_days',chapter:1,title:'How often do you move?',review:'Active days lately',fields:['active_days']},
  {id:'daily_movement',chapter:1,title:'What is a typical day like?',review:'Daily movement',fields:['daily_movement']},
  {id:'week',chapter:1,title:'Which days work for you?',review:'Training days',fields:['weekdays']},
  {id:'flexible_days',chapter:1,title:'How flexible is your week?',review:'Flexible training days',fields:['flexible_days']},
  {id:'minutes',chapter:1,title:'How much time feels doable?',review:'Time per session',fields:['minutes']},
  {id:'location',chapter:1,title:'Where will you train?',review:'Training space',fields:['location']},
  {id:'equipment',chapter:1,title:'What can you train with?',review:'Available equipment',fields:['equipment']},
  {id:'health',chapter:1,title:'What should we work around?',review:'Body considerations',fields:['physical_state']},
  {id:'injury_area',chapter:1,title:'Where do you need care?',review:'Pain or injury area',fields:['injury_area']},
  {id:'injury_stage',chapter:1,title:'How is that feeling now?',review:'Injury stage',fields:['injury_stage']},
  {id:'avoid_movements',chapter:1,title:'Any movements to avoid?',review:'Movements to avoid',fields:['avoid_movements']},
  {id:'access_needs',chapter:1,title:'What makes movement accessible?',review:'Access needs',fields:['access_needs']},
  {id:'access_equipment',chapter:1,title:'What support do you use?',review:'Access equipment or support',fields:['access_equipment']},
  {id:'health_context',chapter:1,title:'Anything else to consider?',review:'Health context',fields:['health_context']},
  {id:'health_details',chapter:1,title:'What would help us understand?',review:'Relevant health details',fields:['health_details']},
  {id:'clinician_guidance',chapter:1,title:'Any guidance to follow?',review:'Existing clinician guidance',fields:['clinician_guidance']},
  {id:'legacy_considerations',chapter:1,title:'Keep these earlier details?',review:'Earlier body considerations',fields:['legacy_considerations']},
  {id:'diet',chapter:2,title:'How do you like to eat?',review:'Eating style',fields:['diet']},
  {id:'dietary_details',chapter:2,title:'Any dietary requirements?',review:'Dietary or cultural requirements',fields:['dietary_details']},
  {id:'allergies',chapter:2,title:'Any allergies or intolerances?',review:'Food restrictions',fields:['allergy_state']},
  {id:'food_allergies',chapter:2,title:'Which foods are you allergic to?',review:'Food allergies',fields:['food_allergies']},
  {id:'intolerances',chapter:2,title:'Any food intolerances?',review:'Food intolerances',fields:['intolerances']},
  {id:'legacy_allergies',chapter:2,title:'Keep these earlier restrictions?',review:'Earlier food restrictions',fields:['legacy_allergies']},
  {id:'flavours',chapter:2,title:'What flavours feel like you?',review:'Favourite cuisines',fields:['cuisines']},
  {id:'likes',chapter:2,title:'What do you love to eat?',review:'Foods enjoyed',fields:['likes']},
  {id:'dislikes',chapter:2,title:'What would you rather leave out?',review:'Foods disliked',fields:['dislikes']},
  {id:'kitchen',chapter:2,title:'How do meals usually happen?',review:'Cooking routine',fields:['cooking']},
  {id:'cooking_minutes',chapter:2,title:'How long would you like to cook?',review:'Cooking time',fields:['cooking_minutes']},
  {id:'budget',chapter:2,title:'What works for your food budget?',review:'Food budget',fields:['budget']},
  {id:'appliances',chapter:2,title:'What is in your kitchen?',review:'Kitchen equipment',fields:['appliances']},
  {id:'meals',chapter:2,title:'How many meals suit your day?',review:'Meals per day',fields:['meals']},
  {id:'rest',chapter:3,title:'How long do you usually sleep?',review:'Usual sleep',fields:['sleep_hours']},
  {id:'sleep_quality',chapter:3,title:'How have you been sleeping?',review:'Sleep quality',fields:['sleep_quality']},
  {id:'energy',chapter:3,title:'How is your energy lately?',review:'Usual energy',fields:['energy']},
  {id:'stress',chapter:3,title:'How much is on your mind?',review:'Usual stress',fields:['stress']},
  {id:'support',chapter:3,title:'What helps you keep going?',review:'Your support',fields:['support']},
  {id:'fallback_minutes',chapter:3,title:'What fits a really busy day?',review:'Busy-day movement',fields:['fallback_minutes']},
  {id:'presenter',chapter:3,title:'Choose your movement demo.',review:'Movement demo',fields:['presenter']},
  {id:'review',chapter:3,title:'A starting point, for you.',review:'Review',fields:[]},
] as const;
export type OnboardingStep = typeof onboardingSteps[number]['id'];
/** Details appear only when relevant. Existing answers remain reviewable until explicitly removed. */
export function visibleOnboardingSteps(answers:OnboardingAnswers) {
  return onboardingSteps.filter(step=>{
    if(step.id==='gender_detail')return Boolean(answers.gender_detail);
    if(['injury_area','injury_stage','avoid_movements'].includes(step.id))return answers.physical_state.includes('Pain or injury')||Boolean(answers[step.id as AnswerKey]);
    if(['access_needs','access_equipment'].includes(step.id))return answers.physical_state.includes('Disability or access needs')||Boolean(answers[step.id as AnswerKey]);
    if(step.id==='health_context')return answers.physical_state.includes('Health considerations')||Boolean(answers.health_context);
    if(step.id==='health_details')return answers.health_context.includes('Add a condition')||Boolean(answers.health_details);
    if(step.id==='legacy_considerations'||step.id==='legacy_allergies')return Boolean(answers[step.id]);
    if(step.id==='food_allergies'||step.id==='intolerances')return answers.allergy_state==='Add a restriction'||Boolean(answers[step.id]);
    return true;
  });
}
export function adjacentOnboardingStep(id:OnboardingStep,answers:OnboardingAnswers,direction:-1|1):OnboardingStep|'welcome'|null {
  const index=onboardingSteps.findIndex(step=>step.id===id),visible=visibleOnboardingSteps(answers);
  if(direction===1)return visible.find(step=>onboardingSteps.indexOf(step)>index)?.id??null;
  return [...visible].reverse().find(step=>onboardingSteps.indexOf(step)<index)?.id??'welcome';
}
const legacySteps:readonly (OnboardingStep|'welcome')[]=['welcome','age','gender','height','goal','experience','week','location','health','diet','allergies','flavours','kitchen','rest','support','presenter','review'];
/** Numeric progress belongs to the previous 16-page flow. New drafts use a stable ID. */
export function restoredOnboardingStep(progress:{step:number;questionId?:string}|null,answers:OnboardingAnswers):OnboardingStep|'welcome' {
  if(answers.adult_confirmed!=='Yes'||answers.consent!=='Yes')return 'welcome';
  const candidate=progress?.questionId??legacySteps[progress?.step??0]??'welcome';
  if(candidate==='welcome')return candidate;
  return visibleOnboardingSteps(answers).some(step=>step.id===candidate)?candidate as OnboardingStep:'review';
}
/** Keep numeric progress useful to older clients without confusing it with the expanded deck. */
export function legacyOnboardingStep(id:OnboardingStep|'welcome'):number {
  if(id==='welcome')return 0;if(id==='review')return 16;
  const position=onboardingSteps.findIndex(step=>step.id===id);
  const anchors=legacySteps.map(step=>onboardingSteps.findIndex(item=>item.id===step));
  let result=1;for(let i=1;i<anchors.length-1;i++)if(anchors[i]<=position)result=i;
  return result;
}
export function stepSummary(id:OnboardingStep,answers:OnboardingAnswers):string {
  if(id==='height')return answers.height_cm?`${answers.height_cm} cm`:'';
  if(id==='weight')return answers.weight_kg?`${answers.weight_kg} kg`:'';
  if(id==='minutes'||id==='fallback_minutes'||id==='cooking_minutes')return answers[id]?`${answers[id]} min`:'';
  if(id==='rest')return answers.sleep_hours?`${answers.sleep_hours} h`:'';
  return (onboardingSteps.find(step=>step.id===id)?.fields as readonly AnswerKey[]??[]).map(key=>answers[key].replace(/\n/g,', ')).filter(Boolean).join(' · ');
}

/** Empty means unknown; none and withheld are distinct user-supplied facts. */
export function toggleAnswer(raw:string,value:string,multiple=false,exclusive:readonly string[]=[]):string {
  const values=raw.split('\n').filter(Boolean);
  if(values.includes(value))return values.filter(item=>item!==value).join('\n');
  return !multiple||exclusive.includes(value)?value:[...values.filter(item=>!exclusive.includes(item)),value].join('\n');
}

export function validateAnswers(answers:OnboardingAnswers,step?:OnboardingStep|'welcome'|'body'):string|null {
  if((!step||step==='welcome')&&(answers.adult_confirmed!=='Yes'||answers.consent!=='Yes'))return 'Confirm that you are 18 or older and how your answers are used to continue.';
  if((!step||step==='age')&&answers.age.trim()&&(!/^\d+$/.test(answers.age.trim())||Number(answers.age)<18||Number(answers.age)>120))return 'Forme is for adults 18 or older. Enter an age from 18 to 120, or skip this detail.';
  if(!step||step==='body'||step==='height') {
    if(answers.height_cm.trim()&&(!/^\d+(?:\.\d+)?$/.test(answers.height_cm.trim())||Number(answers.height_cm)<50||Number(answers.height_cm)>260))return 'Enter a height from 50 to 260 cm, or clear this detail.';
  }
  if(!step||step==='body'||step==='weight') {
    if(answers.weight_kg.trim()&&(!/^\d+(?:\.\d+)?$/.test(answers.weight_kg.trim())||Number(answers.weight_kg)<15||Number(answers.weight_kg)>500))return 'Enter a weight from 15 to 500 kg, or clear this detail.';
  }
  if((!step||step==='rest')&&answers.sleep_hours.trim()&&(!/^\d+(?:\.\d+)?$/.test(answers.sleep_hours.trim())||Number(answers.sleep_hours)<0||Number(answers.sleep_hours)>24))return 'Enter sleep hours from 0 to 24, or clear this detail.';
  return null;
}

export function profileDraftFromAnswers(answers:OnboardingAnswers,base:OnboardingDraft):OnboardingDraft {
  const initial=answersFromProfile(base),next={...base};
  for(const group of groups) {
    if([group.primary,...group.fields].every(key=>answers[key]===initial[key]))continue;
    const section=readSection(base[group.field],group);
    // JSON strings keep multi-select line breaks reversible, without creating section delimiters.
    const lines=group.fields.filter(key=>answers[key].trim()).map(key=>`${answerLabels[key]}: ${JSON.stringify(answers[key].trim())}`);
    const value=[answers[group.primary].trim(),...(lines.length||section.extra.length?[START,...lines,...section.extra,END]:[])].filter(Boolean).join('\n');
    if(value.length>TEXT_LIMIT)throw new RangeError(`${group.field==='considerations'?'Body details':group.field==='diet_preferences'?'Food preferences':group.field==='allergies'?'Food restrictions':'These preferences'} are too long. Shorten a detail before saving; your earlier answers have been kept.`);
    next[group.field]=value;
  }
  next.available_minutes=answers.minutes;
  next.meals_per_day=answers.meals;
  next.cuisine_preferences=answers.cuisines;
  return next;
}
export function onboardingProfilePatch(answers:OnboardingAnswers,base:OnboardingDraft,completedAt:string):ProfileInput {
  const error=validateAnswers(answers);if(error)throw new RangeError(error);
  const next=profileDraftFromAnswers(answers,base),patch=profilePatch(next,base,completedAt);
  // Legacy Notes normalization would flatten everything after the note, including our section.
  if(next.considerations!==base.considerations)patch.considerations=next.considerations||null;
  return patch;
}

/** Visual preference only. No gender/sex inference and no health-data fallback. */
export function presenterFromProfile(profile:Partial<WellnessProfile>|null|undefined):'woman'|'man'|'none' {
  const value=answersFromProfile(profile).presenter;
  return value==='Woman'?'woman':value==='Man'?'man':'none';
}

/** Settings change one preference without reopening onboarding or replacing other context. */
export function presenterPreferencePatch(profile:Partial<WellnessProfile>|null|undefined,presenter:'woman'|'man'|'none'):ProfileInput {
  const base=draftFromProfile(profile),answers=answersFromProfile(base);
  answers.presenter=presenter==='woman'?'Woman':presenter==='man'?'Man':'No preference';
  const next=profileDraftFromAnswers(answers,base);
  return next.experience===base.experience?{}:{experience:next.experience||null};
}

export type ProfileTextField=Carrier|'plan_period'|'assistant_name';
export function profileTextValue(profile:Partial<WellnessProfile>|null|undefined,field:ProfileTextField):string {
  const group=groups.find(item=>item.field===field);
  return group?answersFromProfile(profile)[group.primary]:profile?.[field]??'';
}
/** A short text edit changes the readable primary answer, retaining the structured detail. */
export function profileTextPatch(profile:Partial<WellnessProfile>|null|undefined,field:ProfileTextField,value:string):ProfileInput {
  const limit=field==='assistant_name'?80:TEXT_LIMIT;
  if(value.length>limit)throw new RangeError(`Keep this preference within ${limit} characters.`);
  const group=groups.find(item=>item.field===field);
  if(!group)return value.trim()===profileTextValue(profile,field).trim()?{}:{[field]:value.trim()||null};
  const base=draftFromProfile(profile),answers=answersFromProfile(base);
  answers[group.primary]=value;
  const next=profileDraftFromAnswers(answers,base);
  return next[group.field]===base[group.field]?{}:{[group.field]:next[group.field]||null};
}
