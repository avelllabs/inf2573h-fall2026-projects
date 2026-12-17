import React, { useRef, useState } from 'react';
import { Switch, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { router, useLocalSearchParams } from 'expo-router';
import { useI18n } from '../../lib/i18n';
import { useProfile } from '../../lib/profile';
import { Button, Message, Page, errorText } from '../../components/ui';
import { PersonalDetailEditor, personalDetailLabels, type PersonalDetail } from '../../components/PersonalDetailEditor';
import { typography, useAppTheme, useThemeStyles, type AppColors } from '../../theme';
import Onboarding from '../../features/Onboarding';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChatTextSizePreferences } from '../../components/ChatTextSizePreferences';
import { MotionPressable } from '../../components/MotionPressable';
import { summaryValue } from '../../lib/onboarding-options';
import { answersFromProfile, presenterFromProfile, presenterPreferencePatch } from '../../lib/onboarding-profile';
import { ExerciseThumbnail } from '../../components/ExerciseThumbnail';
import { ReminderPreferences } from '../../components/ReminderPreferences';
import { signOutAndClearReminders } from '../../lib/notifications';
import { useSession } from '../../lib/session';
import { DeleteAccount } from '../../components/DeleteAccount';
import { AnalyticsPreferences } from '../../components/AnalyticsPreferences';
import { HealthCollectionGate, HealthPrivacyPreferences } from '../../components/HealthPrivacyPreferences';
import { AccountCategories, accountCategories, type AccountCategory } from '../../components/AccountCategories';
import { PrivacyNotice } from '../../components/PrivacyNotice';
import { ExportAccountData } from '../../components/ExportAccountData';

export default function Preferences() {
 const { colors, styles } = useAppTheme();
 const settings = useThemeStyles(createSettingsStyles);
 const { t, language } = useI18n();
 const { profile, ready, error: profileError, refresh } = useProfile();
 const { session } = useSession();
 const params = useLocalSearchParams<{ category?: string }>();
 const [category, setCategory] = useState<AccountCategory | null>(() => accountCategories.some(item => item.id === params.category) ? params.category as AccountCategory : null);
 const [edit, setEdit] = useState(false);
 const [detail, setDetail] = useState<PersonalDetail | null>(null);
 const [showDetails, setShowDetails] = useState(false);
 const [showType, setShowType] = useState(false);
 const [error, setError] = useState('');
 const [success, setSuccess] = useState('');
 const editable = ready && !profileError;
 const goal = answersFromProfile(profile).goal;
 function openDetail(field: PersonalDetail) { setError(''); setSuccess(''); setDetail(field); }
 if (edit) return <SafeAreaView edges={['bottom','left','right']} style={styles.safe}><Onboarding editing onCancel={() => setEdit(false)} /></SafeAreaView>;
 if (detail) return <SafeAreaView edges={['bottom','left','right']} style={styles.safe}><HealthCollectionGate required={detail === 'allergies' || detail === 'considerations'} onCancel={() => setDetail(null)}><PersonalDetailEditor key={detail} field={detail} onCancel={() => setDetail(null)} onSaved={() => { setDetail(null); setSuccess(t('Your preference has been saved.', '偏好已保存。')); }} /></HealthCollectionGate></SafeAreaView>;
 return <SafeAreaView edges={['bottom','left','right']} style={styles.safe}><Page>
  {category && <Button secondary title="All settings" onPress={()=>setCategory(null)}/>}
  <Text accessibilityRole="header" style={settings.heading}>{accountCategories.find(item=>item.id===category)?.title ?? 'Make it yours.'}</Text>
  <Message text={success}/>
  {!category && <AccountCategories onOpen={setCategory}/>}
  {category==='you' && <><View style={[styles.card,settings.goal]}>
   <MotionPressable accessibilityRole="button" accessibilityLabel={t('Edit goal','编辑目标')} accessibilityState={{disabled:!editable}} disabled={!editable} onPress={()=>openDetail('goal')} style={settings.goalRow}>
    <View style={settings.goalCopy}><Text style={styles.label}>{t('Your goal','你的目标')}</Text><Text style={settings.goalTitle}>{goal ? summaryValue('goal',goal,language) : t('Choose what matters to you.','选一个你在意的目标。')}</Text></View><SettingsChevron color={colors.muted}/>
   </MotionPressable>
   <MotionPressable accessibilityRole="button" accessibilityState={{disabled:!editable}} disabled={!editable} onPress={()=>{setSuccess('');setEdit(true);}} style={settings.preferenceLink}><Text style={settings.linkText}>{t('Review my preferences','查看个人偏好')}</Text><SettingsChevron color={colors.muted}/></MotionPressable>
  </View><SettingsGroup title={t('Personal context','个人情况')}>
   <Disclosure title={t('Optional details','可选补充')} open={showDetails} onPress={()=>setShowDetails(v=>!v)} disabled={!editable}/>
   {showDetails&&<View style={{gap:8}}>{(['goal','allergies','considerations','diet_preferences','equipment','plan_period'] as const).map(field=><MotionPressable key={field} accessibilityRole="button" disabled={!editable} onPress={()=>openDetail(field)} style={[styles.card,{minHeight:52,flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:14}]}><Text style={styles.label}>{t(...personalDetailLabels[field])}</Text><SettingsChevron color={colors.muted}/></MotionPressable>)}</View>}
  </SettingsGroup></>}
  {category==='app' && <><SettingsGroup title={t('Display','显示')}>
   <AppearancePreferences/>
  </SettingsGroup>
  <SettingsGroup title="Reminders"><ReminderPreferences/></SettingsGroup>
  <SettingsGroup title="Movement demo"><MovementDemoPreferences/></SettingsGroup>
  <SettingsGroup title="ForMe">
   <Disclosure title={t('Conversation text size','对话字号')} open={showType} onPress={()=>setShowType(v=>!v)}/>
   <View style={{display:showType?'flex':'none'}}><ChatTextSizePreferences/></View>
  </SettingsGroup></>}
  {category==='health' && <><SettingsGroup title="Your records"><Button secondary title="Body journal" onPress={()=>router.push('/body')}/><Button secondary title="Food diary" onPress={()=>router.push({pathname:'/nutrition',params:{section:'diary',context:'day'}})}/><Button secondary title="Sleep & recovery" onPress={()=>router.navigate({pathname:'/me',params:{section:'recovery'}})}/></SettingsGroup><SettingsGroup title="Watch"><Text style={styles.footnote}>Take a saved routine to your wrist and review completed sets here.</Text><Button secondary title="Manage watch workouts" onPress={()=>router.push('/watch')}/></SettingsGroup><SettingsGroup title="Health connections"><Text style={styles.body}>Apple Health and Health Connect are not connected in this version.</Text><Text style={styles.footnote}>No health permission is requested here.</Text></SettingsGroup></>}
  {category==='privacy' && <><SettingsGroup title="Health data choices"><HealthPrivacyPreferences/></SettingsGroup><SettingsGroup title="Product analytics"><AnalyticsPreferences/></SettingsGroup><SettingsGroup title="Your data"><ExportAccountData/></SettingsGroup><SettingsGroup title="Account"><Button title={t('Sign out','退出登录')} secondary onPress={()=>void signOutAndClearReminders(session?.user.id).then(result=>{if(result?.error)setError(errorText(result.error));})}/><DeleteAccount/></SettingsGroup></>}
  {category==='help' && <><SettingsGroup title="Training & records"><Text style={styles.body}>Tap a movement during training to see its demo. Finish and save your workout to keep completed sets in Journal and collect badges.</Text></SettingsGroup><SettingsGroup title="Plans"><Button secondary title="Compare Free & Plus" onPress={()=>router.push('/subscription')}/></SettingsGroup><SettingsGroup title="Terms & privacy"><PrivacyNotice/></SettingsGroup></>}
  {Boolean(profileError)&&<><Message text={t('Refresh your preferences before editing.','请先刷新偏好，再进行编辑。')} error/><Button title={t('Refresh preferences','刷新偏好')} secondary onPress={()=>void refresh()}/></>}
  <Message text={error} error/>
  <Button title="Back to Me" secondary onPress={()=>router.navigate('/me')}/>
 </Page></SafeAreaView>;
}

function SettingsGroup({title,children}:{title:string;children:React.ReactNode}){
 const {colors,styles}=useAppTheme();const [open,setOpen]=useState(false);
 return <View style={[styles.card,{padding:18,gap:open?16:0}]}>
  <MotionPressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>setOpen(value=>!value)} style={{minHeight:48,flexDirection:'row',alignItems:'center',gap:12}}><Text style={[styles.title,{fontSize:18,lineHeight:25,flex:1}]}>{title}</Text><SettingsChevron color={colors.muted} open={open}/></MotionPressable>{open&&<View style={{minWidth:0,gap:14}}>{children}</View>}
 </View>;
}
function Disclosure({title,open,onPress,disabled=false}:{title:string;open:boolean;onPress:()=>void;disabled?:boolean}){
 const {styles,colors}=useAppTheme();
 return <MotionPressable accessibilityRole="button" accessibilityState={{expanded:open,disabled}} disabled={disabled} onPress={onPress} style={{minHeight:52,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:16}}>
  <Text style={styles.label}>{title}</Text><SettingsChevron color={colors.muted} open={open}/>
 </MotionPressable>;
}
function Choice({title,selected,onPress}:{title:string;selected:boolean;onPress:()=>void}){
 const {styles,colors}=useAppTheme();
 return <MotionPressable accessibilityRole="radio" accessibilityLabel={title} accessibilityState={{checked:selected}} aria-checked={selected} onPress={onPress} style={{flex:1,minHeight:48,padding:10,borderRadius:12,borderWidth:1,borderColor:selected?colors.accent:colors.line,backgroundColor:selected?colors.accentContainer:colors.card,alignItems:'center',justifyContent:'center'}}><Text style={[styles.label,{textAlign:'center',fontWeight:selected?'600':'400',color:selected?colors.onAccentContainer:colors.ink}]}>{title}</Text></MotionPressable>;
}
function AppearancePreferences(){
 const {t}=useI18n();const {styles,preference,setPreference,motionPaused,setMotionPaused}=useAppTheme();const [error,setError]=useState('');
 return <View style={{gap:12}}><Text style={styles.label}>{t('Appearance','外观')}</Text><View accessibilityRole="radiogroup" accessibilityLabel={t('Color theme','颜色主题')} style={{flexDirection:'row',gap:6}}>{(['time','system','light','dark'] as const).map(value=><Choice key={value} selected={preference===value} title={value==='time'?'Time':value==='system'?'System':value==='light'?'Light':'Dark'} onPress={()=>{setError('');void setPreference(value).catch(()=>setError(t('Appearance could not be saved.','外观设置保存失败。')));}}/>)}</View><View style={styles.row}><Text style={styles.label}>Pause ambient motion</Text><Switch accessibilityLabel="Pause ambient motion" value={motionPaused} onValueChange={setMotionPaused}/></View><Message text={error} error/></View>;
}

export function MovementDemoPreferences(){
 const {profile,ready,error:profileError,save}=useProfile();const {colors,styles}=useAppTheme();
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);const pending=useRef(false);
 const selected=presenterFromProfile(profile),disabled=!ready||Boolean(profileError)||busy;
 const imageWidth=Math.max(100,Math.min(180,(useWindowDimensions().width-72)/2));
 async function choose(value:'woman'|'man'|'none'){
  if(disabled||pending.current||value===selected)return;
  pending.current=true;setBusy(true);setError('');setSaved(false);
  try{await save(presenterPreferencePatch(profile,value));setSaved(true);}
  catch(error){setError(error instanceof RangeError?error.message:'Your demo preference could not be saved. Try again.');}
  finally{pending.current=false;setBusy(false);}
 }
 return <View style={{gap:12}}>
  <Text style={styles.footnote}>Choose who appears in exercise demos.</Text>
  <View accessibilityRole="radiogroup" accessibilityLabel="Exercise demo presenter" style={{gap:10}}>
   <View style={{flexDirection:'row',gap:10}}>{(['woman','man'] as const).map(value=><MotionPressable key={value} accessibilityRole="radio" accessibilityLabel={`${value==='woman'?'Woman':'Man'} movement demo`} accessibilityState={{checked:selected===value,disabled}} aria-checked={selected===value} disabled={disabled} onPress={()=>void choose(value)} style={{flex:1,alignItems:'center',gap:8,paddingBottom:14,borderRadius:14,overflow:'hidden',borderWidth:1,borderColor:selected===value?colors.accent:colors.line,backgroundColor:selected===value?colors.accentContainer:colors.card,opacity:disabled?0.6:1}}>
    <ExerciseThumbnail exerciseId="presenter" presenter={value} width={imageWidth} height={156}/><Text style={[styles.label,{color:selected===value?colors.onAccentContainer:colors.ink,fontWeight:selected===value?'600':'400'}]}>{value==='woman'?'Woman':'Man'}</Text>
   </MotionPressable>)}</View>
   <MotionPressable accessibilityRole="radio" accessibilityLabel="No presenter preference" accessibilityState={{checked:selected==='none',disabled}} aria-checked={selected==='none'} disabled={disabled} onPress={()=>void choose('none')} style={{minHeight:48,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:16,paddingHorizontal:4,opacity:disabled?0.6:1}}><Text style={styles.label}>No preference</Text><View style={{width:18,height:18,borderRadius:9,borderWidth:1.5,borderColor:selected==='none'?colors.accent:colors.muted,alignItems:'center',justifyContent:'center'}}>{selected==='none'&&<View style={{width:8,height:8,borderRadius:4,backgroundColor:colors.accent}}/>}</View></MotionPressable>
  </View>
  {(busy||saved)&&<Text accessibilityLiveRegion="polite" style={styles.footnote}>{busy?'Saving…':'Demo preference saved.'}</Text>}
  <Message text={error} error/>
 </View>;
}

function SettingsChevron({color,open}:{color:string;open?:boolean}){
 const path = open === undefined ? 'm9 5 7 7-7 7' : open ? 'm5 15 7-7 7 7' : 'm5 9 7 7 7-7';
 return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Svg width={20} height={20} viewBox="0 0 24 24" fill="none" focusable={false}><Path d={path} stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"/></Svg></View>;
}
const createSettingsStyles=(colors:AppColors,target:number)=>({
 heading:{fontFamily:typography.display,fontSize:36,lineHeight:43,fontWeight:'400',letterSpacing:-0.6,color:colors.ink,paddingTop:12},
 goal:{gap:8,paddingBottom:8},
 goalRow:{minHeight:target,flexDirection:'row',alignItems:'center',gap:24,paddingVertical:8},
 goalCopy:{flex:1,minWidth:0,gap:8},
 goalTitle:{fontSize:20,lineHeight:29,fontWeight:'400',color:colors.ink},
 preferenceLink:{minHeight:target,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:16},
 linkText:{fontSize:14,lineHeight:20,color:colors.muted},
} as const);
