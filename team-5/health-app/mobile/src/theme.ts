import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState, Appearance, Platform, StyleSheet, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import * as SystemUI from 'expo-system-ui';
import { useAppleDesign } from './lib/apple-design';
import { contrastRatio, createThemePreferenceStore, localMinutes, mixHex, readableColor, resolveTheme, timeThemeFrame, type ThemePreference, type TimePalette } from './lib/theme-preference';
export { isThemePreference, resolveTheme, type ThemePreference } from './lib/theme-preference';

export type AppColors = {
 ink:string; muted:string; paper:string; card:string; accent:string; line:string; soft:string; error:string;
 onAccent:string; accentContainer:string; onAccentContainer:string; surfaceContainer:string;
 hero:string; onHero:string; heroMuted:string; heroAccent:string;
 success:string; successSoft:string; warning:string; warningSoft:string; errorSoft:string; scrim:string; shadow:string;
 ambient:string; action:string; onAction:string;
};
export const lightColors: AppColors = Object.freeze({ ink:'#172C39',muted:'#526372',paper:'#E5EDF1',card:'#FFFCF5',accent:'#285263',line:'#CBD5D9',soft:'#E9E9E1',error:'#A53E35',onAccent:'#FFFFFF',accentContainer:'#E8D3AE',onAccentContainer:'#30271D',surfaceContainer:'#EDF0EC',hero:'#BBD0DC',onHero:'#172C39',heroMuted:'#435767',heroAccent:'#665337',success:'#3D6F59',successSoft:'#E2ECE4',warning:'#805B2E',warningSoft:'#F3E9D9',errorSoft:'#F6E5E1',scrim:'rgba(8,25,35,0.48)',shadow:'#173341',ambient:'#F8F2E7',action:'#173F4D',onAction:'#FFFCF5' });
export const darkColors: AppColors = Object.freeze({ ink:'#F5F0E8',muted:'#B1C0C9',paper:'#0D202C',card:'#1B3341',accent:'#EDD4AF',line:'#3C515E',soft:'#263D48',error:'#F0ADA6',onAccent:'#24221E',accentContainer:'#E8D3AE',onAccentContainer:'#30271D',surfaceContainer:'#203846',hero:'#294657',onHero:'#F5F0E8',heroMuted:'#C1CED3',heroAccent:'#EDD4AF',success:'#A5C9B5',successSoft:'#243C34',warning:'#DCC29A',warningSoft:'#3C3529',errorSoft:'#462D30',scrim:'rgba(3,9,14,0.72)',shadow:'#000000',ambient:'#182D3B',action:'#173F4D',onAction:'#FFFCF5' });

const timePalettes: Record<TimePalette, AppColors> = {
 night:darkColors, morning:lightColors,
 midday:{...lightColors,paper:'#F1EEE5',ambient:'#F9F4E9',hero:'#D9E3E2'},
 dusk:{...lightColors,paper:'#EDDDD5',ambient:'#F6EBDD',hero:'#DEC8B9'},
};
export function timeColors(minutes: number): AppColors {
 const frame=timeThemeFrame(minutes), from=timePalettes[frame.from], to=timePalettes[frame.to];
 const base=resolveTheme('time',null,minutes)==='dark'?darkColors:lightColors;
 const palette={...base};
 for(const key of ['paper','ambient','card','soft','surfaceContainer','hero','line'] as const)palette[key]=mixHex(from[key],to[key],frame.progress);
 palette.ink=readableColor(base.ink,[palette.paper]);
 const semantic=contrastRatio(palette.ink,lightColors.card)>contrastRatio(palette.ink,darkColors.card)?lightColors:darkColors;
 for(const key of ['success','successSoft','warning','warningSoft','error','errorSoft'] as const)palette[key]=semantic[key];
 // At twilight, small tonal differences must not put a card and page on opposite
 // sides of the readable-text threshold. Nudge only the affected surface.
 for(const key of ['ambient','card','soft','surfaceContainer'] as const){
  const destination=contrastRatio(palette.ink,'#ffffff')>contrastRatio(palette.ink,'#000000')?'#ffffff':'#000000';
  const original=palette[key];
  for(let step=1;contrastRatio(palette.ink,palette[key])<4.5&&step<=100;step++)palette[key]=mixHex(original,destination,step/100);
 }
 const readingSurfaces=[palette.paper,palette.ambient,palette.card,palette.soft,palette.surfaceContainer,palette.successSoft,palette.warningSoft,palette.errorSoft];
 palette.muted=readableColor(base.muted,readingSurfaces);
 palette.onHero=readableColor(base.onHero,[palette.hero]);
 palette.heroMuted=readableColor(base.heroMuted,[palette.hero]);
 palette.accent=readableColor(base.accent,[palette.card,palette.paper,palette.soft]);
 palette.onAccent=readableColor(base.onAccent,[palette.accent]);
 return palette;
}

export const typography = Object.freeze({ display: Platform.select({ ios:'Georgia', android:'serif', default:'Georgia' }) });

export const motion = Object.freeze({ pressScale:0.98, pressMs:110, pressSpeed:38, pressBounciness:0, navigationMs:180, modalMs:280, heroMs:2800 });

export function createStyles(colors: AppColors, target = 48) { return StyleSheet.create({
 safe:{flex:1,backgroundColor:colors.paper},
 page:{padding:20,paddingBottom:32,gap:24,maxWidth:1100,width:'100%',alignSelf:'center'},
 brand:{gap:6,paddingVertical:14},wordmark:{fontFamily:typography.display,fontSize:34,fontWeight:'400',letterSpacing:-1.3,color:colors.ink},
 eyebrow:{fontSize:12,lineHeight:18,fontWeight:'500',color:colors.muted},
 hero:{gap:12,paddingVertical:12},heroTitle:{fontFamily:typography.display,fontSize:34,fontWeight:'700',lineHeight:41,letterSpacing:-0.8,color:colors.ink},
 title:{fontSize:20,lineHeight:27,fontWeight:'600',letterSpacing:-0.5,color:colors.ink},
 body:{fontSize:16,lineHeight:24,color:colors.ink},footnote:{fontSize:13,lineHeight:19,color:colors.muted},label:{fontSize:14,lineHeight:20,fontWeight:'600',color:colors.ink},
 card:{backgroundColor:colors.card,borderRadius:24,padding:20,gap:16,boxShadow:[{offsetX:0,offsetY:9,blurRadius:26,color:'rgba(23,45,58,0.10)'}]},
 input:{minHeight:Math.max(target,52),borderWidth:1,borderColor:colors.line,borderRadius:16,padding:14,fontSize:16,lineHeight:23,color:colors.ink,backgroundColor:colors.paper,...(Platform.OS==='web'?{outlineColor:colors.accent,outlineOffset:2}:{})},
 button:{minHeight:target,minWidth:target,borderRadius:28,paddingHorizontal:22,paddingVertical:14,backgroundColor:colors.action,justifyContent:'center',alignItems:'center',borderWidth:1,borderColor:'transparent',
  boxShadow:[{offsetX:0,offsetY:4,blurRadius:10,color:'rgba(10,35,47,0.16)'},...(Platform.OS!=='android'||Number(Platform.Version)>=29?[{offsetX:0,offsetY:1,blurRadius:0,color:'rgba(255,255,255,0.18)',inset:true}]:[])],
  ...(Platform.OS==='web'?{backgroundImage:'linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0))'}:{})},
 secondary:{backgroundColor:colors.soft,borderColor:'transparent'},buttonText:{fontSize:15,lineHeight:21,fontWeight:'600',textAlign:'center',color:colors.onAction},
 row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'},
 tabs:{flexDirection:'row',backgroundColor:colors.soft,padding:5,borderRadius:18,gap:5},tab:{flex:1,minHeight:target,padding:13,justifyContent:'center',alignItems:'center',borderRadius:14},activeTab:{backgroundColor:colors.accent},
 coin:{backgroundColor:colors.soft,padding:18,borderRadius:22,alignItems:'center',minWidth:84},coinValue:{fontSize:28,fontWeight:'700',fontVariant:['tabular-nums'],color:colors.ink},
 energy:{minWidth:target,minHeight:target,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:colors.line,borderRadius:16,flex:1},history:{gap:8,borderBottomWidth:1,borderColor:colors.line,paddingBottom:16}
}); }
// Immutable defaults retain compatibility for non-rendering consumers. UI uses the hook.
export const colors = lightColors;
export const styles = createStyles(lightColors);
type AppTheme = { colors: AppColors; styles: ReturnType<typeof createStyles>; scheme:'light'|'dark'; preference:ThemePreference; setPreference:(value:ThemePreference)=>Promise<void>; timeMinutes:number; motionPaused:boolean; setMotionPaused:(paused:boolean)=>void; motionEnabled:boolean };
const ThemeContext = createContext<AppTheme>({ colors:lightColors, styles, scheme:'light', preference:'time', setPreference:async()=>{}, timeMinutes:480, motionPaused:false, setMotionPaused:()=>{}, motionEnabled:false });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
 const { isAppleDesign, reducedMotion } = useAppleDesign();
 const [store]=useState(()=>createThemePreferenceStore(AsyncStorage));
 const preference=useSyncExternalStore(store.subscribe,store.getSnapshot,()=>'time' as const);
 const [timeMinutes,setTimeMinutes]=useState(()=>localMinutes());
 const [motionPaused,setMotionPaused]=useState(false);
 const [active,setActive]=useState(AppState.currentState!=='background'&&AppState.currentState!=='inactive'&&(typeof document==='undefined'||!document.hidden));
 useEffect(()=>{
  const update=()=>{const visible=AppState.currentState!=='background'&&AppState.currentState!=='inactive'&&(typeof document==='undefined'||!document.hidden);setActive(visible);if(visible)setTimeMinutes(localMinutes());};
  const subscription=AppState.addEventListener('change',update);
  if(typeof document!=='undefined')document.addEventListener('visibilitychange',update);
  return()=>{subscription.remove();if(typeof document!=='undefined')document.removeEventListener('visibilitychange',update);};
 },[]);
 useEffect(()=>{
  if(!active||preference!=='time')return;
  const timer=setInterval(()=>setTimeMinutes(localMinutes()),60_000);
  return()=>clearInterval(timer);
 },[active,preference]);
 const systemScheme=useColorScheme();
 const setPreference=useCallback(async(value:ThemePreference)=>{setTimeMinutes(localMinutes());await store.setPreference(value);},[store]);
 useEffect(()=>{void store.load();},[store]);
 const resolvedScheme = resolveTheme(preference,systemScheme,timeMinutes);
 const palette = useMemo(()=>preference==='time'?timeColors(timeMinutes):resolvedScheme==='dark'?darkColors:lightColors,[preference,timeMinutes,resolvedScheme]);
 const scheme = preference==='time'?(contrastRatio('#ffffff',palette.paper)>contrastRatio('#000000',palette.paper)?'dark':'light'):resolvedScheme;
 const motionEnabled=active&&!reducedMotion&&!motionPaused;
 useEffect(() => { if(Platform.OS !== 'web') Appearance.setColorScheme(preference === 'system' ? 'unspecified' : scheme); }, [preference,scheme]);
 useEffect(() => {
  void SystemUI.setBackgroundColorAsync(palette.paper).catch(() => {});
  if(Platform.OS === 'web' && typeof document !== 'undefined') {
   document.documentElement.style.colorScheme = scheme; document.body.style.backgroundColor = palette.paper;
   if(typeof window !== 'undefined' && window.parent !== window) {
    window.parent.postMessage({type:'form-theme-preview',scheme},window.location.origin);
   }
  }
 }, [palette,scheme]);
 const themedStyles = useMemo(() => createStyles(palette,isAppleDesign ? 44 : 48), [palette,isAppleDesign]);
 const value = useMemo(() => ({ colors:palette,styles:themedStyles,scheme,preference,setPreference,timeMinutes,motionPaused,setMotionPaused,motionEnabled }), [palette,themedStyles,scheme,preference,setPreference,timeMinutes,motionPaused,motionEnabled]);
 const navigation = useMemo(() => ({ ...(scheme === 'dark' ? DarkTheme : DefaultTheme), colors:{ ...(scheme === 'dark' ? DarkTheme : DefaultTheme).colors, primary:palette.accent,background:palette.paper,card:palette.card,text:palette.ink,border:palette.line,notification:palette.error } }), [scheme,palette]);
 const navigationProps={value:navigation,children};
 return React.createElement(ThemeContext.Provider,{value},React.createElement(NavigationThemeProvider,navigationProps));
}
export const useAppTheme = () => useContext(ThemeContext);
export function useThemeStyles<T>(factory: (colors: AppColors, target: number) => T): T { const {colors} = useAppTheme(); const {isAppleDesign}=useAppleDesign(); const target=isAppleDesign?44:48; return useMemo(() => factory(colors,target),[factory,colors,target]); }
