import React, {useCallback, useEffect, useRef, useState} from 'react';
import {AccessibilityInfo, ActivityIndicator, AppState, BackHandler, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions} from 'react-native';
import {router, useFocusEffect} from 'expo-router';
import Svg, {Path} from 'react-native-svg';
import {MotionPressable} from '../components/MotionPressable';
import {LiquidGlassSurface} from '../components/LiquidGlassSurface';
import {ExerciseThumbnail} from '../components/ExerciseThumbnail';
import {OnboardingQuestionCard} from '../components/OnboardingQuestionCard';
import {OnboardingVisual} from '../components/OnboardingVisual';
import {WheelPicker} from '../components/WheelPicker';
import {DeleteAccount} from '../components/DeleteAccount';
import {PrivacyNotice} from '../components/PrivacyNotice';
import {HEALTH_PRIVACY_VERSION} from '../../../shared/health-privacy';
import {initialOnboardingSteps, visibleInitialOnboardingSteps, initialOnboardingAdjacent, initialConsentError, initialAnswersForSave, initialAnswersOnSkip, initialStepSummary, validateInitialStep} from '../lib/initial-onboarding';
import {useSession} from '../lib/session';
import {useProfile} from '../lib/profile';
import {draftFromProfile, readDraft, writeDraft, clearDraft, readOnboardingProgress, writeOnboardingProgress, clearOnboardingProgress} from '../lib/onboarding-draft';
import {answerLabels, answersFromProfile, imperialFromMetric, metricFromImperial, legacyOnboardingStep, onboardingBmi, onboardingSteps, onboardingProfilePatch, profileDraftFromAnswers, restoredOnboardingStep, toggleAnswer, type AnswerKey, type ImperialBody, type OnboardingAnswers, type OnboardingStep} from '../lib/onboarding-profile';
import type {ProfileInput, WellnessProfile} from '../lib/wellness';
import {typography, useAppTheme, useThemeStyles, type AppColors} from '../theme';

export type OnboardingProps = {
  editing?:boolean;
  onCancel?:()=>void;
  onComplete?:()=>void;
  /** Isolated preview: its own callback, no real draft storage or cloud save. */
  demo?:{initialProfile?:Partial<WellnessProfile>;onSave:(patch:ProfileInput)=>Promise<void>};
};
const unknownChoices=['None known','Not sure','Prefer not to say'];
const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const other='Something else';
const otherHint='Pick the closest. You can tell your coach the details anytime.';
const range=(from:number,to:number)=>Array.from({length:to-from+1},(_,i)=>from+i);
const ageValues=range(18,120),cmValues=range(50,260),feetValues=range(1,8),inchValues=range(0,11),kgValues=range(15,500),lbValues=range(34,1102);
/** A saved value outside the usual wheel range (still valid on the profile) stays selectable and shown as is. */
const spanning=(values:number[],value:number)=>{const n=Math.round(value);return !Number.isFinite(n)?values:n<values[0]?range(n,values[values.length-1]):n>values[values.length-1]?range(values[0],n):values;};
/** These only position an unanswered wheel. They never become saved answers. */
const wheelDefaults:Partial<Record<AnswerKey,string>>={age:'30',height_cm:'170',weight_kg:'70'};

export default function Onboarding({editing=false,onCancel,onComplete,demo}:OnboardingProps) {
  const {session}=useSession(),profileState=useProfile();
  const profile=demo?(demo.initialProfile??null):profileState.profile;
  const owner=demo?'preview':session?.user.id??'guest';
  const ownerRef=useRef(owner);
  useEffect(()=>{ownerRef.current=owner;},[owner]);
  const {colors,scheme}=useAppTheme(),ui=useThemeStyles(createStyles);
  const {height,width,fontScale}=useWindowDimensions();
  const compact=height<760||fontScale>1.15;
  const [base,setBase]=useState(()=>draftFromProfile(profile));
  const [answers,setAnswers]=useState<OnboardingAnswers>(()=>answersFromProfile(profile));
  const [step,setStep]=useState<OnboardingStep|'welcome'>('welcome'),[ready,setReady]=useState(false),[loadedOwner,setLoadedOwner]=useState('');
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[details,setDetails]=useState(false);
  const [accountOptions,setAccountOptions]=useState(false);
  const [bodyUnits,setBodyUnits]=useState<'metric'|'imperial'>('metric');
  const [imperialBody,setImperialBody]=useState<ImperialBody>(()=>imperialFromMetric(answers));
  const [measurementError,setMeasurementError]=useState<string|null>(null);
  const [expanded,setExpanded]=useState<Record<string,boolean>>({}),[returnToReview,setReturnToReview]=useState(false);
  const [reduceMotion,setReduceMotion]=useState(true),[direction,setDirection]=useState<-1|1>(1);
  const mounted=useRef(true),initialized=useRef(''),saving=useRef(false),queue=useRef(Promise.resolve());
  const navigationLock=useRef(false),motionTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const scroll=useRef<ScrollView>(null),back=useRef<()=>boolean>(()=>false);
  const steps=visibleInitialOnboardingSteps(answers),position=steps.findIndex(item=>item.id===step);
  const current=step==='welcome'?null:initialOnboardingSteps.find(item=>item.id===step)??onboardingSteps.find(item=>item.id===step);
  const title=current?.title??'A plan that starts with you.';

  useEffect(()=>{
    mounted.current=true;
    let active=true;
    AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(active)setReduceMotion(value);}).catch(()=>{});
    const listener=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduceMotion);
    const appState=AppState.addEventListener('change',state=>{if(state!=='active'){navigationLock.current=false;if(motionTimer.current)clearTimeout(motionTimer.current);}});
    return()=>{active=false;mounted.current=false;listener.remove();appState.remove();if(motionTimer.current)clearTimeout(motionTimer.current);};
  },[]);

  useEffect(()=>{
    if(initialized.current===owner||(!demo&&session&&!profileState.ready))return;
    initialized.current=owner;
    let active=true;
    const initial=draftFromProfile(profile),accountCompleted=Boolean(profile?.onboarding_completed_at);
    setReady(false);setMessage('');setExpanded({});setReturnToReview(false);setBodyUnits('metric');setMeasurementError(null);setAccountOptions(false);
    const load=async()=>{
      let next=answersFromProfile(initial),nextStep:OnboardingStep|'welcome'=editing?'goal':'welcome';
      if(!demo){
        const cached=await readOnboardingProgress(session?.user.id);
        if(cached&&JSON.stringify(cached.base)===JSON.stringify(initial)){next=answersFromProfile(cached.draft);nextStep=restoredOnboardingStep(cached,next);}
        else if(!accountCompleted&&!editing){
          const guest=session?await readOnboardingProgress():null;
          const old=guest?.draft??await readDraft();
          if(old){const restored=answersFromProfile(old);for(const key of Object.keys(next) as AnswerKey[])if(restored[key])next[key]=restored[key];nextStep=session?'review':restoredOnboardingStep(guest,next);}
        }
      }
      if(nextStep!=='welcome'&&!visibleInitialOnboardingSteps(next).some(item=>item.id===nextStep))nextStep='review';
      if(next.terms_version!==HEALTH_PRIVACY_VERSION){next.health_storage_consent='';next.health_ai_consent='';}
      if(initialConsentError(next)){nextStep='welcome';next.consent='';}
      if(active&&ownerRef.current===owner){setBase(initial);setAnswers(next);setImperialBody(imperialFromMetric(next));setMeasurementError(null);setStep(nextStep);setLoadedOwner(owner);setReady(true);}
    };
    void load().catch(()=>{if(active&&ownerRef.current===owner){setBase(initial);setAnswers(answersFromProfile(initial));setStep('welcome');setLoadedOwner(owner);setReady(true);setMessage('Your saved draft could not be loaded. Your account preferences are still available.');}});
    return()=>{active=false;};
  // Snapshot the account only after its profile loads. Callback/object identity changes
  // must not cancel the in-flight initial read and strand the screen in loading.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[owner,profileState.ready]);

  async function remember(nextAnswers=answers,nextStep=step) {
    if(demo)return;
    const draft=profileDraftFromAnswers(nextAnswers,base),userId=session?.user.id;
    queue.current=queue.current.catch(()=>{}).then(async()=>{
      await writeOnboardingProgress({draft,base,step:legacyOnboardingStep(nextStep),questionId:nextStep},userId);
      // Native expanded drafts use the chunked encrypted progress store; the old
      // single-item guest cache may be too large for some keychains.
      if(!userId&&Platform.OS==='web')await writeDraft(draft);
    });
    await queue.current;
  }
  useEffect(()=>{
    if(!ready||loadedOwner!==owner||demo||busy)return;
    const token=owner;
    const timer=setTimeout(()=>{void remember().catch(error=>{if(mounted.current&&ownerRef.current===token)setMessage(error instanceof RangeError?error.message:'Device storage is unavailable. Keep this page open to retain your answers.');});},300);
    return()=>clearTimeout(timer);
  // The draft is persisted on each answer/step, not on provider callback identity changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[answers,base,step,ready,loadedOwner,owner,demo,busy]);

  function change(key:AnswerKey,value:string) {
    if(busy||saving.current)return;
    setAnswers(previous=>({...previous,[key]:value}));setMessage('');
  }
  function choose(key:AnswerKey,value:string,multiple=false,exclusive:readonly string[]=[]) {
    if(busy||saving.current)return;
    setAnswers(previous=>{
      const next={...previous,[key]:toggleAnswer(previous[key],value,multiple,exclusive)};
      if(key==='consent')next.terms_version=next.consent==='Yes'?HEALTH_PRIVACY_VERSION:'';
      if(key==='health_storage_consent'&&next.health_storage_consent!=='Yes')next.health_ai_consent='';
      if(key==='physical_state'){
        if(previous.physical_state.includes('Pain or injury')&&!next.physical_state.includes('Pain or injury')){next.injury_area='';next.injury_stage='';}
        if(previous.physical_state.includes('Disability or access needs')&&!next.physical_state.includes('Disability or access needs')){next.access_needs='';next.access_equipment='';}
        if(previous.physical_state.includes('Health considerations')&&!next.physical_state.includes('Health considerations')){next.health_context='';next.health_details='';}
      }
      if(key==='physical_state'&&unknownChoices.includes(value)&&next.physical_state===value){for(const item of ['injury_area','injury_stage','avoid_movements','access_needs','access_equipment','health_context','health_details','clinician_guidance'] as AnswerKey[])next[item]='';}
      if(key==='physical_state'&&value==='None known'&&next.physical_state===value)next.legacy_considerations='';
      if(key==='health_context'&&['None to add','Not sure','Prefer not to say'].includes(value))next.health_details='';
      if(key==='gender')next.gender_detail='';
      if(key==='allergy_state'&&value==='None known'&&next.allergy_state===value){next.food_allergies='';next.intolerances='';next.legacy_allergies='';}
      return next;
    });setMessage('');
  }
  function move(next:OnboardingStep|'welcome',validate=false):boolean {
    if(busy||saving.current||navigationLock.current||step===next)return false;
    const check=validate||next==='review';
    const error=check?(step==='height'&&measurementError?measurementError:validateInitialStep(answers,current?.id??'welcome')):null;
    if(error){setMessage(error);return false;}
    // Eligibility is never bypassed by a gesture, a review shortcut or restored progress.
    if(next!=='welcome'&&initialConsentError(answers)){setMessage(initialConsentError(answers)!);return false;}
    if(!reduceMotion){navigationLock.current=true;motionTimer.current=setTimeout(()=>{navigationLock.current=false;},260);}
    setDirection(next==='welcome'||steps.findIndex(item=>item.id===next)<position?-1:1);
    Keyboard.dismiss();setMessage('');setStep(next);scroll.current?.scrollTo({y:0,animated:false});return true;
  }
  function navigate(delta:-1|1):boolean {
    if(step==='welcome'||(current?.id==='review'&&delta===1))return false;
    const next=delta===1&&returnToReview?'review':initialOnboardingAdjacent(step,delta,answers);
    if(!next)return false;
    const moved=move(next,delta===1);
    if(moved)setReturnToReview(false);return moved;
  }
  useEffect(()=>{back.current=()=>{if(saving.current)return true;if(step!=='welcome'){navigate(-1);return true;}return false;};});
  useFocusEffect(useCallback(()=>{const listener=BackHandler.addEventListener('hardwareBackPress',()=>back.current());return()=>listener.remove();},[]));

  async function finish() {
    if(saving.current||navigationLock.current)return;
    const consentError=initialConsentError(answers);if(consentError){setMessage(consentError);return;}
    const answerError=validateInitialStep(answers,'review');if(answerError){setMessage(answerError);return;}
    let patch:ProfileInput;
    try{patch=onboardingProfilePatch(initialAnswersForSave(answers,base),base,new Date().toISOString());}catch(error){setMessage(error instanceof Error?error.message:'Check your answers and try again.');return;}
    const token=owner;saving.current=true;setBusy(true);setMessage('');
    try{
      if(demo){await demo.onSave(patch);if(ownerRef.current===token)onComplete?.();}
      else if(!session){await remember(answers,'review');if(ownerRef.current===token)router.push('/sign-in');}
      else{
        await profileState.save(patch);
        await queue.current.catch(()=>{});
        await clearOnboardingProgress(session.user.id).catch(()=>{});
        await clearDraft().catch(()=>{});
        if(ownerRef.current!==token)return;
        if(onComplete)onComplete();else if(editing){if(onCancel)onCancel();else router.back();}else router.replace('/today');
      }
    }catch{if(ownerRef.current===token)setMessage('Your preferences could not be saved. Your answers are still here; please try again.');}
    finally{saving.current=false;if(mounted.current&&ownerRef.current===token)setBusy(false);}
  }
  async function cancel(){
    if(busy||saving.current)return;
    if(!demo){await queue.current.catch(()=>{});await clearOnboardingProgress(session?.user.id).catch(()=>{});}
    if(onCancel)onCancel();else router.back();
  }
  function skipCurrent(){
    if(busy||saving.current||navigationLock.current||!current||current.id==='review')return;
    const nextAnswers=initialAnswersOnSkip(answers,current.id,{preserveExisting:editing||returnToReview});
    setAnswers(nextAnswers);
    if(current.id==='height'){setImperialBody(imperialFromMetric(nextAnswers));setMeasurementError(null);}
    const next=returnToReview?'review':initialOnboardingAdjacent(current.id,1,nextAnswers);
    // Skip explicitly clears only this answer. Validation of the old text must not block it.
    if(next){setDirection(1);setMessage('');Keyboard.dismiss();setStep(next);scroll.current?.scrollTo({y:0,animated:false});if(!reduceMotion){navigationLock.current=true;motionTimer.current=setTimeout(()=>{navigationLock.current=false;},260);}}setReturnToReview(false);
  }
  function wheel(key:AnswerKey,label:string,values:number[],format:(value:number)=>string){
    const raw=answers[key],anchor=Number(wheelDefaults[key]??values[0]);
    return <WheelPicker key={key} label={label} values={raw?spanning(values,Number(raw)):values} value={raw?Number(raw):null} initialValue={anchor} placeholder="Select" format={value=>raw&&value===Math.round(Number(raw))?format(Number(raw)):format(value)} disabled={busy} onChange={value=>change(key,String(value))}/>;
  }
  function selectBodyUnits(value:'metric'|'imperial'){
    if(busy||bodyUnits===value)return;
    const error=measurementError??validateInitialStep(answers,current?.id==='weight'?'weight':'height');
    if(error){setMessage(error);return;}
    if(value==='imperial')setImperialBody(imperialFromMetric(answers));
    setBodyUnits(value);setMessage('');
  }
  function changeImperial(key:keyof ImperialBody,value:string){
    if(busy||saving.current)return;
    const next={...imperialBody,[key]:value},parsed=metricFromImperial(next);
    setImperialBody(next);setMeasurementError(parsed.error);
    setAnswers(previous=>({...previous,...(key==='pounds'?{weight_kg:parsed.weight_kg}:{height_cm:parsed.height_cm})}));setMessage('');
  }
  const entryProps={ui,colors,busy};
  function privacyChoices(){return <>
    {options('health_storage_consent',['Yes'],{multiple:true,labels:{Yes:'Save optional body & health details'}})}
    {answers.health_storage_consent==='Yes'&&options('health_ai_consent',['Yes'],{multiple:true,labels:{Yes:'Let AI use my saved health context'}})}
    <Text style={ui.small}>{answers.health_storage_consent!=='Yes'?'New body & health details won’t be saved. Existing account details stay unchanged.':answers.health_ai_consent!=='Yes'?'Your saved body & health details won’t be added to AI requests.':'Your saved body & health details can be used to tailor AI drafts.'}</Text>
  </>;}
  function bodyWheels(isHeight:boolean){
    if(bodyUnits==='metric')return isHeight?wheel('height_cm','Height in centimetres',cmValues,value=>`${value} cm`):wheel('weight_kg','Weight in kilograms',kgValues,value=>`${value} kg`);
    if(!isHeight){
      const pounds=imperialBody.pounds?Number(imperialBody.pounds):null;
      return <WheelPicker label="Weight in pounds" values={pounds===null?lbValues:spanning(lbValues,pounds)} value={pounds} initialValue={154} placeholder="Select" format={value=>`${pounds!==null&&value===Math.round(pounds)?pounds:value} lb`} disabled={busy} onChange={value=>changeImperial('pounds',String(value))}/>;
    }
    const feet=imperialBody.feet?Number(imperialBody.feet):null,inches=imperialBody.inches?Number(imperialBody.inches):null;
    return <View style={ui.wheelRow}>
      <WheelPicker label="Height, feet" values={feet===null?feetValues:spanning(feetValues,feet)} value={feet} initialValue={5} placeholder="Select" format={value=>`${value} ft`} disabled={busy} width={104} onChange={value=>changeImperial('feet',String(value))}/>
      <WheelPicker label="Height, inches" values={inchValues} value={inches} initialValue={7} placeholder="Select" format={value=>`${inches!==null&&value===Math.round(inches)?inches:value} in`} disabled={busy} width={104} onChange={value=>changeImperial('inches',String(value))}/>
    </View>;
  }
  function options(key:AnswerKey,values:readonly string[],{multiple=false,chips=false,exclusive=[] as readonly string[],labels={}}:{multiple?:boolean;chips?:boolean;exclusive?:readonly string[];labels?:Record<string,string>}={}) {
    const selected=answers[key].split('\n').filter(Boolean);
    const legacy=selected.filter(value=>!values.includes(value));
    return <View style={[ui.options,chips&&ui.chips]} accessibilityRole={multiple?undefined:'radiogroup'} accessibilityLabel={answerLabels[key]}>
      {legacy.map(value=><MotionPressable key={'saved-'+value} accessibilityRole="checkbox" accessibilityState={{checked:true,disabled:busy}} accessibilityLabel={'Remove saved answer: '+value} disabled={busy} onPress={()=>change(key,selected.filter(item=>item!==value).join('\n'))} style={[ui.option,ui.selected,chips&&ui.chip]}><Mark selected multiple={multiple} color={colors.onAccentContainer}/><Text style={[ui.optionText,ui.selectedText]}>{value}</Text><Text style={[ui.small,ui.selectedText]}>Saved</Text></MotionPressable>)}
      {values.map(value=>{const checked=selected.includes(value);return <MotionPressable key={value} accessibilityRole={multiple?'checkbox':'radio'} accessibilityLabel={labels[value]??value} accessibilityState={{checked,disabled:busy}} aria-checked={checked} disabled={busy} onPress={()=>choose(key,value,multiple,exclusive)} style={[ui.option,chips&&ui.chip,checked&&ui.selected]}>
        {!chips&&<Mark selected={checked} multiple={multiple} color={checked?colors.onAccentContainer:colors.muted}/>}<Text style={[ui.optionText,chips&&ui.chipText,checked&&ui.selectedText]}>{labels[value]??value}</Text>
      </MotionPressable>;})}
    </View>;
  }
  function disclosure(id:string,title:string,children:React.ReactNode){return <View style={ui.disclosure}><Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{expanded:Boolean(expanded[id])}} onPress={()=>setExpanded(value=>({...value,[id]:!value[id]}))} style={ui.disclosureButton}><Text style={ui.link}>{title}</Text><Arrow color={colors.muted} down={Boolean(expanded[id])}/></Pressable>{expanded[id]&&<View style={ui.detailContent}>{children}</View>}</View>;}
  function content(){
    if(!current)return <>
      <Text style={ui.intro}>Your next small step starts here.</Text>
      <View style={ui.welcomeDivider}/><Text style={ui.body}>Your goals, your routine, and what your plan should account for.</Text>
      <Pressable accessibilityRole="button" accessibilityState={{expanded:details}} onPress={()=>setDetails(!details)} style={ui.textButton}><Text style={ui.link}>How your answers are used</Text></Pressable>
      {details&&<Text style={ui.small}>Training preferences are saved only after confirmation. Optional health storage and AI health context are separate choices. Messages you send to ForMe are shared with the AI service. You review every plan before saving.</Text>}
      <PrivacyNotice/>
      {options('adult_confirmed',['Yes'],{multiple:true,labels:{Yes:'I’m 18 or older'}})}
      {options('consent',['Yes'],{multiple:true,labels:{Yes:'I accept the terms and have read the privacy notice'}})}
      {disclosure('privacy','Optional health permissions',privacyChoices())}
    </>;
    switch(current.id){
      case 'age':return <><Text style={ui.small}>Scroll or tap to select. No date of birth needed.</Text>{wheel('age','Age in years',ageValues,value=>`${value}`)}{Boolean(answers.age)&&<Pressable accessibilityRole="button" accessibilityLabel="Clear age" onPress={()=>change('age','')} style={ui.textButton}><Text style={ui.link}>Clear selection</Text></Pressable>}</>;
      case 'gender':return <><Text style={ui.small}>Optional. Choose what fits you.</Text>{options('gender',['Woman','Man','Non-binary','Another identity','Prefer not to say'],{labels:{'Prefer not to say':'Prefer not to share'}})}</>;
      case 'gender_detail':return <><Text style={ui.small}>Only if you want to add your own words.</Text>{expanded['gender-text']?<OnboardingEntry {...entryProps} label="Your description" value={answers.gender_detail} onChangeText={value=>change('gender_detail',value)}/>:<>{Boolean(answers.gender_detail)&&<Text style={ui.body}>{answers.gender_detail}</Text>}<Pressable accessibilityRole="button" accessibilityLabel="Type a description (optional)" onPress={()=>setExpanded(value=>({...value,'gender-text':true}))} style={ui.textButton}><Text style={ui.link}>Type a description (optional)</Text></Pressable></>}</>;
      case 'height':case 'weight':{
        const isHeight=current.id==='height',field=isHeight?'height_cm':'weight_kg';
        const bmi=onboardingBmi(answers);
        return <><View accessibilityRole="radiogroup" accessibilityLabel="Body measurement units" style={ui.units}>{(['metric','imperial'] as const).map(value=><MotionPressable key={value} accessibilityRole="radio" accessibilityLabel={value==='metric'?'Metric · cm and kg':'Imperial · ft, in and lb'} accessibilityState={{checked:bodyUnits===value,disabled:busy}} disabled={busy} onPress={()=>selectBodyUnits(value)} style={[ui.unitButton,bodyUnits===value&&ui.unitSelected]}><Text style={[ui.optionText,bodyUnits===value&&ui.selectedText]}>{value==='metric'?'cm / kg':'ft / lb'}</Text></MotionPressable>)}</View>
          <Text style={ui.small}>Optional. Scroll or tap to select.</Text>
          {bodyWheels(isHeight)}
          {Boolean(answers[field]||(isHeight&&(imperialBody.feet||imperialBody.inches)))&&<Pressable accessibilityRole="button" accessibilityLabel={isHeight?'Clear height':'Clear weight'} onPress={()=>{change(field,'');setImperialBody(previous=>isHeight?{...previous,feet:'',inches:''}:{...previous,pounds:''});if(isHeight)setMeasurementError(null);}} style={ui.textButton}><Text style={ui.link}>Clear selection</Text></Pressable>}
          {!isHeight&&bmi!==null&&!measurementError&&<View style={ui.bmi}><View style={{flex:1,gap:4}}><Text style={ui.label}>Calculated BMI</Text><Text style={ui.small}>A reference, not a diagnosis.</Text></View><Text style={ui.bmiValue}>{bmi.toFixed(1)}</Text></View>}
          {disclosure('body-use','How these details are used',<Text style={ui.small}>These values can add context to your profile when you allow saving and AI use. They do not determine a lifting weight or create a dated Body journal record.</Text>)}
        </>;}
      case 'goal':return <><Text style={ui.small}>Choose all that matter to you.</Text>{options('goal',['Build strength','Improve fitness','Feel more energetic','Build a routine','Change body composition'],{multiple:true})}</>;
      case 'obstacle':return options('obstacle',['A busy schedule','Low energy','Not knowing what to do','Plans that feel too strict','Nothing in particular']);
      case 'experience':return options('training',['New to training','Getting back into it','Training regularly']);
      case 'active_days':return <><Text style={ui.small}>Active days per week, lately.</Text>{options('active_days',['0','1–2','3–4','5+'],{chips:true})}</>;
      case 'daily_movement':return options('daily_movement',['Mostly seated','On my feet','Very active']);
      case 'week':return <><Text style={ui.small}>Choose any days that usually work.</Text>{options('weekdays',weekdays,{multiple:true,chips:true})}</>;
      case 'flexible_days':return options('flexible_days',['Yes','No'],{labels:{Yes:'Keep my days flexible',No:'I prefer set days'}});
      case 'minutes':return <><Text style={ui.small}>For one training session.</Text>{options('minutes',['10','20','30','45','60'],{chips:true,labels:{10:'10 min',20:'20 min',30:'30 min',45:'45 min',60:'60 min'}})}</>;
      case 'location':return options('location',['Home','Gym','Outdoors','A mix']);
      case 'equipment':return <>
        <Text style={ui.small}>Choose what you can use. No need to own it.</Text>{options('equipment',['Bodyweight only','Bands','Dumbbells','Kettlebell','Bench','Pull-up bar','Machines','Cardio machine',other],{multiple:true,chips:true,exclusive:['Bodyweight only']})}
      </>;
      case 'health':return <>
        <Text style={ui.small}>Share current limits or support needs, not your full medical history.</Text>
        {options('physical_state',['None known','Pain or injury','Disability or access needs','Health considerations','Not sure','Prefer not to say'],{multiple:true,exclusive:unknownChoices,labels:{'None known':'No known limitations','Pain or injury':'Pain or an injury','Disability or access needs':'Movement adaptations','Health considerations':'Health or clinician guidance','Not sure':'I’m not sure','Prefer not to say':'Prefer not to share'}})}
        {disclosure('movement-limits','About these questions',<Text style={ui.small}>These are training preferences, not a medical readiness assessment. Skipped or uncertain answers stay unknown. Existing guidance can be used as a limit only when you allow saved health context to be shared with AI.</Text>)}
      </>;
      case 'injury_area':return <><Text style={ui.small}>Choose any areas to account for.</Text>{options('injury_area',['Shoulder','Back','Knee','Hip','Ankle','Other','Not sure'],{multiple:true,chips:true,exclusive:['Not sure']})}</>;
      case 'injury_stage':return options('injury_stage',['Current','Recovering','Past injury, no current pain','Not sure'],{labels:{Current:'Pain now'}});
      case 'avoid_movements':return <>{options('avoid_movements',['Jumping','Running','Overhead pressing','Deep squats','Kneeling','Floor work','Heavy lifting','Twisting',other,'Not sure'],{multiple:true,chips:true,exclusive:['Not sure']})}<Text style={ui.small}>Choose all that apply, or skip.</Text></>;
      case 'access_needs':return options('access_needs',['Seated options','Step-free setup','Balance support','Help getting to the floor','Larger text or audio','Not sure'],{multiple:true,exclusive:['Not sure']});
      case 'access_equipment':return <>{options('access_equipment',['Chair','Wall or rail','Walking aid','Wheelchair',other,'None needed','Not sure'],{multiple:true,chips:true,exclusive:['None needed','Not sure']})}</>;
      case 'health_context':return <>{options('health_context',['Add a condition','Pregnancy or postpartum','Breastfeeding','None to add','Not sure','Prefer not to say'],{multiple:true,exclusive:['None to add','Not sure','Prefer not to say']})}<Text style={ui.small}>For movement and meals. This is not a medical assessment.</Text></>;
      case 'health_details':return <>{options('health_details',['Heart condition','High blood pressure','Diabetes','Asthma','Joint condition','Pregnancy or postpartum',other,'Not sure','Prefer not to say'],{multiple:true,chips:true,exclusive:['Not sure','Prefer not to say']})}<Text style={ui.small}>Only share what you already know. You can skip.</Text></>;
      case 'clinician_guidance':return <>{options('clinician_guidance',['Keep intensity light','Avoid high impact','Avoid heavy lifting','Keep sessions short','No specific guidance','Not sure'],{multiple:true,exclusive:['No specific guidance','Not sure']})}<Text style={ui.small}>Select existing guidance, if any.</Text></>;
      case 'legacy_considerations':return <>{options('legacy_considerations',[])}<Text style={ui.small}>An earlier answer. Tap it to remove it.</Text></>;
      case 'diet':return options('diet',['No set style','Vegetarian','Vegan','Pescatarian','Something else']);
      case 'dietary_details':return <>{options('dietary_details',['Halal','Kosher','No pork','No beef','No alcohol','Low sodium','Low sugar',other,'None'],{multiple:true,chips:true,exclusive:['None']})}<Text style={ui.small}>Allergies are asked separately next.</Text></>;
      case 'allergies':return <>{options('allergy_state',['None known','Add a restriction','Not sure','Prefer not to say'])}<Text style={ui.small}>Unanswered does not mean none.</Text></>;
      case 'food_allergies':return <>{options('food_allergies',['Peanuts','Tree nuts','Milk','Eggs','Wheat','Soy','Fish','Shellfish','Sesame',other],{multiple:true,chips:true})}<Text style={ui.small}>For restrictions, not dislikes.</Text></>;
      case 'intolerances':return <>{options('intolerances',['Lactose','Gluten','Fructose','Caffeine',other,'None'],{multiple:true,chips:true,exclusive:['None']})}<Text style={ui.small}>{otherHint}</Text></>;
      case 'legacy_allergies':return <>{options('legacy_allergies',[])}<Text style={ui.small}>An earlier answer. Tap it to remove it.</Text></>;
      case 'flavours':return options('cuisines',['Chinese','Japanese','Korean','Mediterranean','South Asian','Western / simple','Open to anything'],{multiple:true,chips:true,exclusive:['Open to anything']});
      case 'likes':return <>{options('likes',['Chicken','Beef','Pork','Fish','Seafood','Eggs','Tofu','Beans','Rice','Noodles','Pasta','Bread','Vegetables','Salads','Soups','Fruit','Yogurt','Spicy food'],{multiple:true,chips:true})}<Text style={ui.small}>Choose as many as you like.</Text></>;
      case 'dislikes':return <>{options('dislikes',['Spicy food','Seafood','Mushrooms','Cilantro','Onion or garlic','Eggplant','Bitter greens','Red meat','Dairy','Sweet food','Nothing in particular'],{multiple:true,chips:true,exclusive:['Nothing in particular']})}<Text style={ui.small}>These are preferences, separate from allergies.</Text></>;
      case 'kitchen':return options('cooking',['Mostly cook','Mix of cooking and prepared meals','Mostly eat out']);
      case 'cooking_minutes':return options('cooking_minutes',['10','20','30+'],{chips:true,labels:{10:'10 min',20:'20 min','30+':'30+ min'}});
      case 'budget':return options('budget',['Keep it economical','A little flexibility','No preference']);
      case 'appliances':return options('appliances',['Stovetop','Oven','Microwave','Air fryer','Fridge','No cooking equipment'],{multiple:true,exclusive:['No cooking equipment']});
      case 'meals':return options('meals',['1','2','3','4','5','6'],{chips:true});
      case 'rest':return <>{options('sleep_hours',['4','5','6','7','8','9','10'],{chips:true,labels:{4:'4 h',5:'5 h',6:'6 h',7:'7 h',8:'8 h',9:'9 h',10:'10 h'}})}{Boolean(base.usual_bedtime||base.usual_wake_time||base.sleep_target_hours)&&<Text style={ui.small}>Your earlier sleep schedule and target are kept.</Text>}</>;
      case 'sleep_quality':return options('sleep_quality',['Restful','Mixed','Restless']);
      case 'energy':return options('energy',['Low','Steady','High']);
      case 'stress':return options('stress',['Low','Moderate','High']);
      case 'support':return options('support',['Small achievable goals','Gentle encouragement','A clear structure','Room to adapt']);
      case 'fallback_minutes':return <>{options('fallback_minutes',['5','10','15'],{chips:true,labels:{5:'5 min',10:'10 min',15:'15 min'}})}<Text style={ui.small}>A shorter option keeps your plan flexible.</Text></>;
      case 'presenter':return <><View style={ui.presenterRow}>{(['Woman','Man'] as const).map(value=><MotionPressable key={value} accessibilityRole="radio" accessibilityLabel={value+' movement demo'} accessibilityState={{checked:answers.presenter===value,disabled:busy}} disabled={busy} onPress={()=>change('presenter',value)} style={[ui.presenter,answers.presenter===value&&ui.selected]}><ExerciseThumbnail exerciseId="presenter" presenter={value==='Woman'?'woman':'man'} width={Math.max(110,(Math.min(width,600)-104)/2)} height={compact?185:225}/><View style={ui.presenterLabel}><Text style={[ui.optionText,answers.presenter===value&&ui.selectedText]}>{value}</Text><Mark selected={answers.presenter===value} color={answers.presenter===value?colors.onAccentContainer:colors.muted}/></View></MotionPressable>)}</View>{options('presenter',['No preference'])}<Text style={ui.small}>Only the demo changes. Choose independently of your gender.</Text></>;
      case 'review':{
        const saved=initialAnswersForSave(answers,base);
        return <><View style={ui.fieldGroup}><Text style={ui.label}>Your data choices</Text>{privacyChoices()}</View>
          <Text style={ui.label}>What will be saved</Text>{steps.filter(item=>item.id!=='review').map(item=>{
            const changedByConsent=item.fields.some(field=>answers[field]!==saved[field]);
            return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={'Edit '+item.review} disabled={busy} onPress={()=>{if(move(item.id))setReturnToReview(true);}} style={ui.summaryRow}><View style={ui.summaryContent}><Text style={ui.label}>{item.review}</Text><Text style={ui.small}>{initialStepSummary(item.id,saved)||'Not shared yet'}</Text>{changedByConsent&&<Text style={ui.small}>New changes not saved · health storage is off</Text>}</View><Arrow color={colors.muted}/></Pressable>;
          })}<Text style={ui.small}>You can change your preferences later. Saving does not create a plan, workout or Body journal record.</Text></>;
      }
    }
  }
  if(!ready||loadedOwner!==owner)return <View style={ui.loading}><ActivityIndicator color={colors.accent} accessibilityLabel="Loading your preferences"/></View>;
  const isReview=current?.id==='review';
  const actionTitle=isReview?(demo?'Save preview preferences':session?'Save my preferences':'Sign in & save'):step==='welcome'?'Get started':returnToReview?'Back to review':'Continue';
  return <KeyboardAvoidingView behavior={Platform.OS==='web'?undefined:'padding'} style={ui.screen}>
    <View style={ui.header}><Pressable accessibilityRole="button" accessibilityLabel={step==='welcome'&&onCancel?'Close onboarding':'Previous question'} disabled={busy||(step==='welcome'&&!onCancel)} onPress={()=>{if(step==='welcome')void cancel();else navigate(-1);}} style={[ui.back,step==='welcome'&&!onCancel&&ui.hidden]}>{step==='welcome'&&onCancel?<Text style={ui.small}>Close</Text>:<Arrow back color={colors.ink}/>}</Pressable><Text style={ui.wordmark}>Forme</Text><View style={ui.headerEnd}>{step!=='welcome'&&!isReview&&<Pressable accessibilityRole="button" accessibilityLabel="Review answers" disabled={busy} onPress={()=>move('review')} style={ui.reviewLink}><Text style={ui.small}>Review</Text></Pressable>}</View></View>
    <View style={ui.progressRow}><Text style={ui.chapterName}>{current?isReview?'Your preferences':'Your starting point':'Made for your everyday'}</Text>{current&&!isReview&&<Text accessibilityLabel={`Question ${Math.max(1,position+1)} of ${steps.length-1}`} style={ui.stepCount}>{Math.max(1,position+1)} <Text style={ui.small}>/ {steps.length-1}</Text></Text>}</View>
    <View style={ui.progress} accessibilityRole="progressbar" accessibilityLabel="Onboarding progress" accessibilityValue={{min:0,max:steps.length,now:current?Math.max(1,position+1):0}}>{steps.filter(item=>item.id!=='review').map((item,index)=><View key={item.id} style={[ui.progressPart,current&&index<=position?ui.progressFilled:undefined]}/>)}</View>
    <OnboardingQuestionCard questionId={step} direction={direction} reduceMotion={reduceMotion} disabled={busy} width={width} title={title} compact={compact} onNavigate={navigate} swipeEnabled={step!=='welcome'&&!isReview} visual={<OnboardingVisual questionId={step} compact={compact}/> }>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={ui.content}>
        <View style={ui.answers}>{content()}</View>
        {!demo&&session&&!busy&&<View style={ui.disclosure}>
          <Pressable accessibilityRole="button" accessibilityLabel="Account options" accessibilityState={{expanded:accountOptions}} onPress={()=>setAccountOptions(value=>!value)} style={ui.disclosureButton}><Text style={ui.small}>Account options</Text><Arrow down color={colors.muted}/></Pressable>
          {accountOptions&&<View style={ui.detailContent}><Text style={ui.small}>You can delete your account without finishing these questions.</Text><DeleteAccount/></View>}
        </View>}
      </ScrollView>
    </OnboardingQuestionCard>
    <LiquidGlassSurface style={[ui.footer,scheme==='dark'&&ui.footerDark]} contentStyle={ui.footerContent}>
      {Boolean(message)&&<Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={ui.error}>{message}</Text>}
      <MotionPressable accessibilityRole="button" accessibilityLabel={actionTitle} disabled={busy} accessibilityState={{disabled:busy,busy}} onPress={()=>{if(isReview)void finish();else if(step==='welcome')move(steps[0].id,true);else navigate(1);}} style={ui.continueButton}><Text style={ui.continueText}>{busy?'Saving…':actionTitle}</Text>{busy?<ActivityIndicator color={colors.onAccentContainer}/>:<Arrow color={colors.onAccentContainer}/>}</MotionPressable>
      {step!=='welcome'&&!isReview&&<Pressable accessibilityRole="button" disabled={busy} onPress={skipCurrent} style={ui.secondaryButton}><Text style={ui.link}>Skip for now</Text></Pressable>}
      {step==='welcome'&&!session&&!demo&&<Pressable accessibilityRole="button" disabled={busy} onPress={()=>router.push('/sign-in')} style={ui.secondaryButton}><Text style={ui.small}>Already have an account? Sign in</Text></Pressable>}
      {(editing||(isReview&&onCancel))&&<Pressable accessibilityRole="button" accessibilityLabel="Cancel changes" disabled={busy} onPress={()=>void cancel()} style={ui.secondaryButton}><Text style={ui.small}>Cancel changes</Text></Pressable>}
    </LiquidGlassSurface>
  </KeyboardAvoidingView>;
}

/** The input receives event callbacks as props; rendering never invokes a guarded mutation. */
function OnboardingEntry({label,value,onChangeText,numeric=false,multiline=false,busy,colors,ui}:{
  label:string;value:string;onChangeText:(value:string)=>void;numeric?:boolean;multiline?:boolean;busy:boolean;colors:AppColors;ui:ReturnType<typeof createStyles>;
}) {
  return <View style={ui.entry}><Text style={ui.label}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} editable={!busy} keyboardType={numeric?'decimal-pad':'default'} multiline={multiline} maxLength={numeric?8:200} autoComplete="off" autoCorrect={!numeric} underlineColorAndroid="transparent" placeholder="Optional" placeholderTextColor={colors.muted} selectionColor={colors.accent} style={[ui.entryInput,multiline&&ui.entryMultiline]}/></View>;
}

function Arrow({color,back=false,down=false}:{color:string;back?:boolean;down?:boolean}) {return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Svg width={22} height={22} viewBox="0 0 24 24" fill="none" focusable={false}><Path d={back?'m14 5-7 7 7 7':down?'m5 9 7 7 7-7':'M5 12h14m-6-6 6 6-6 6'} stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"/></Svg></View>;}
function Mark({selected,multiple=false,color}:{selected:boolean;multiple?:boolean;color:string}) {return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{width:22,height:22,borderRadius:multiple?6:11,borderWidth:1.4,borderColor:color,alignItems:'center',justifyContent:'center'}}>{selected&&(multiple?<Svg width={14} height={14} viewBox="0 0 16 16" focusable={false}><Path d="m3 8 3 3 7-7" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"/></Svg>:<View style={{width:12,height:12,borderRadius:6,backgroundColor:color}}/>)}</View>;}

const createStyles=(colors:AppColors,target:number)=>StyleSheet.create({
  screen:{flex:1,width:'100%',maxWidth:600,alignSelf:'center',backgroundColor:colors.paper,paddingHorizontal:20},loading:{flex:1,justifyContent:'center',alignItems:'center'},
  header:{minHeight:62,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},back:{width:target,height:target,borderRadius:target/2,alignItems:'center',justifyContent:'center',backgroundColor:colors.card},hidden:{opacity:0},wordmark:{fontFamily:typography.display,fontSize:26,letterSpacing:-0.6,color:colors.ink},headerEnd:{width:60,alignItems:'flex-end'},reviewLink:{minHeight:target,justifyContent:'center'},
  progressRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingTop:9,paddingBottom:12},progress:{flexDirection:'row',gap:6},progressPart:{height:3,borderRadius:2,flex:1,backgroundColor:colors.line},progressFilled:{backgroundColor:colors.accent},chapterName:{fontSize:13,lineHeight:20,color:colors.muted},stepCount:{fontSize:14,lineHeight:20,fontVariant:['tabular-nums'],color:colors.ink},
  content:{paddingHorizontal:22,paddingTop:2,paddingBottom:22},answers:{gap:16},intro:{fontSize:19,lineHeight:28,color:colors.ink},body:{fontSize:15,lineHeight:23,color:colors.ink},small:{fontSize:13,lineHeight:20,color:colors.muted},label:{fontSize:14,lineHeight:21,color:colors.ink,fontWeight:'500'},sectionLabel:{fontSize:15,lineHeight:22,color:colors.ink,fontWeight:'500',marginTop:12,marginBottom:2},
  welcomeDivider:{height:1,backgroundColor:colors.line,marginVertical:2},field:{gap:10},input:{minHeight:64,borderBottomWidth:1,borderColor:colors.muted,paddingHorizontal:2,paddingVertical:14,fontSize:26,lineHeight:34,color:colors.ink,backgroundColor:'transparent'},multiline:{minHeight:116,textAlignVertical:'top',fontSize:17,lineHeight:26},
  fieldGroup:{gap:12,paddingTop:8},entry:{gap:8,minWidth:0},entryInput:{minHeight:54,borderWidth:1,borderColor:colors.line,borderRadius:12,paddingHorizontal:14,paddingVertical:12,fontSize:18,lineHeight:25,color:colors.ink,backgroundColor:colors.card,fontVariant:['tabular-nums']},entryMultiline:{minHeight:86,textAlignVertical:'top',fontSize:16,lineHeight:23},measurementRow:{flexDirection:'row',gap:12,alignItems:'flex-start'},measurementCell:{flex:1,minWidth:0},
  options:{gap:7},chips:{flexDirection:'row',flexWrap:'wrap',gap:10},option:{flexDirection:'row',alignItems:'center',gap:14,paddingHorizontal:12,paddingVertical:14,minHeight:56,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:colors.line,borderRadius:12},chip:{minWidth:64,minHeight:52,paddingHorizontal:18,paddingVertical:14,justifyContent:'center',borderBottomWidth:0,backgroundColor:colors.soft},selected:{borderColor:'transparent',backgroundColor:colors.accentContainer},optionText:{fontSize:15,lineHeight:22,color:colors.ink,flexShrink:1},chipText:{fontSize:15,lineHeight:22},selectedText:{fontWeight:'500',color:colors.onAccentContainer},
  wheelRow:{flexDirection:'row',justifyContent:'center',gap:12},units:{flexDirection:'row',alignSelf:'flex-start',gap:4,padding:4,borderRadius:24,backgroundColor:colors.soft},unitButton:{minWidth:76,minHeight:target,paddingHorizontal:16,paddingVertical:10,borderRadius:21,alignItems:'center',justifyContent:'center'},unitSelected:{backgroundColor:colors.accentContainer},
  disclosure:{borderTopWidth:StyleSheet.hairlineWidth,borderColor:colors.line,marginTop:8},disclosureButton:{minHeight:target,flexDirection:'row',gap:12,alignItems:'center',justifyContent:'space-between'},detailContent:{gap:12,paddingTop:10,paddingBottom:8},link:{fontSize:14,lineHeight:21,color:colors.ink},textButton:{minHeight:target,justifyContent:'center'},
  bmi:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',borderTopWidth:1,borderColor:colors.line,paddingTop:20,marginTop:12},bmiValue:{fontSize:32,fontFamily:typography.display,color:colors.ink,fontVariant:['tabular-nums']},
  presenterRow:{flexDirection:'row',gap:12},presenter:{flex:1,borderWidth:1,borderColor:colors.line,borderRadius:16,overflow:'hidden',minHeight:74,backgroundColor:colors.card},presenterLabel:{padding:13,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6},
  reviewChapter:{gap:2,paddingTop:14},summaryRow:{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:16,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:colors.line},summaryContent:{flex:1,gap:5},
  footer:{borderRadius:26,marginBottom:8,overflow:'hidden',backgroundColor:colors.paper},footerDark:{backgroundColor:colors.paper},footerContent:{padding:7,gap:2},continueButton:{minHeight:56,borderRadius:28,backgroundColor:colors.accentContainer,paddingHorizontal:22,paddingVertical:14,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},continueText:{fontSize:17,lineHeight:24,color:colors.onAccentContainer,flex:1,textAlign:'center'},secondaryButton:{minHeight:target,alignItems:'center',justifyContent:'center'},error:{fontSize:13,lineHeight:19,color:colors.error,padding:8},
});
