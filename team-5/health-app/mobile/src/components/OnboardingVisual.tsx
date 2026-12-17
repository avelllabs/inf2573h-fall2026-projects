import React, {useEffect, useState} from 'react';
import {Animated, AppState, Easing, Platform, StyleSheet, View} from 'react-native';
import {useIsFocused} from 'expo-router';
import Svg, {Circle, G, Path, Rect} from 'react-native-svg';
import {useAppTheme, type AppColors} from '../theme';

type Motif = 'path'|'focus'|'steps'|'timeline'|'identity'|'height'|'balance'|'care'|'calendar'|'flexible'|'clock'|'equipment'|'location'|'review';

/** Question meaning only: never read an answer or imply a chosen age, size or health state. */
export function onboardingVisualMotif(questionId:string):Motif {
  switch(questionId){
    case 'goal':return 'focus';
    case 'experience':return 'steps';
    case 'age':return 'timeline';
    case 'gender':case 'gender_detail':return 'identity';
    case 'height':return 'height';
    case 'weight':return 'balance';
    case 'health':case 'injury_area':case 'injury_stage':case 'avoid_movements':case 'access_needs':case 'access_equipment':case 'health_context':case 'health_details':case 'clinician_guidance':case 'legacy_considerations':return 'care';
    case 'week':return 'calendar';
    case 'flexible_days':return 'flexible';
    case 'minutes':return 'clock';
    case 'equipment':return 'equipment';
    case 'location':return 'location';
    case 'review':return 'review';
    default:return 'path';
  }
}

function artwork(motif:Motif,colors:AppColors,accent:boolean):React.ReactNode {
  const ink=colors.ink,mist=colors.hero,gold=colors.accentContainer;
  if(accent){
    switch(motif){
      case 'path':return <Circle cx={70} cy={28} r={5} fill={gold} stroke={ink} strokeWidth={1}/>;
      case 'focus':return <Circle cx={70} cy={32} r={6} fill={gold} stroke={ink} strokeWidth={1}/>;
      case 'steps':return <Path d="M88 18h15" stroke={gold} strokeWidth={5} strokeLinecap="round"/>;
      case 'timeline':return <Path d="m66 19 4 5 4-5Z" fill={gold} stroke={ink} strokeWidth={1}/>;
      case 'identity':return <Circle cx={85} cy={27} r={15} fill={gold} fillOpacity={.8} stroke={ink} strokeWidth={1.4}/>;
      case 'height':return <Path d="M67 21h20m-4-4 4 4-4 4" fill="none" stroke={gold} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"/>;
      case 'balance':return <Path d="M45 25h50" stroke={gold} strokeWidth={4} strokeLinecap="round"/>;
      case 'care':return <Circle cx={70} cy={31} r={6} fill={gold} stroke={ink} strokeWidth={1}/>;
      case 'calendar':return <Rect x={61} y={27} width={13} height={12} rx={3} fill={gold}/>;
      case 'flexible':return <Circle cx={69} cy={34} r={5} fill={gold} stroke={ink} strokeWidth={1}/>;
      case 'clock':return <Path d="M70 32V20m0 12 10 6" fill="none" stroke={gold} strokeWidth={3} strokeLinecap="round"/>;
      case 'equipment':return <Rect x={70} y={15} width={19} height={26} rx={8} fill={gold} stroke={ink} strokeWidth={1.4}/>;
      case 'location':return <Circle cx={70} cy={26} r={5} fill={gold} stroke={ink} strokeWidth={1}/>;
      case 'review':return <Path d="M60 32h24" stroke={gold} strokeWidth={4} strokeLinecap="round"/>;
    }
  }
  switch(motif){
    case 'path':return <><Path d="M37 46c11 0 12-22 32-22s21 15 35 15" fill="none" stroke={ink} strokeWidth={1.6}/><Circle cx={37} cy={46} r={5} fill={mist}/><Circle cx={104} cy={39} r={7} fill={mist} stroke={ink} strokeWidth={1.3}/></>;
    case 'focus':return <><Circle cx={70} cy={32} r={25} fill={mist} fillOpacity={.35}/><Circle cx={70} cy={32} r={24} fill="none" stroke={ink} strokeWidth={1.4}/><Circle cx={70} cy={32} r={15} fill="none" stroke={ink} strokeWidth={1.1}/></>;
    case 'steps':return <><Path d="M37 49h66" stroke={ink} strokeWidth={1.4}/><Rect x={40} y={37} width={15} height={12} rx={3} fill={mist}/><Rect x={63} y={27} width={15} height={22} rx={3} fill={mist}/><Rect x={87} y={21} width={16} height={28} rx={3} fill={mist} stroke={ink} strokeWidth={1.2}/></>;
    case 'timeline':return <><Path d="M32 39h76M38 32v14m16-11v8m16-14v20m16-14v8m16-11v14" stroke={ink} strokeWidth={1.4} strokeLinecap="round"/><Circle cx={70} cy={39} r={12} fill={mist} fillOpacity={.35}/></>;
    case 'identity':return <><Circle cx={52} cy={34} r={15} fill={mist} fillOpacity={.6} stroke={ink} strokeWidth={1.4}/><Circle cx={70} cy={39} r={15} fill="none" stroke={ink} strokeWidth={1.4}/></>;
    case 'height':return <><Rect x={51} y={7} width={14} height={49} rx={4} fill={mist} fillOpacity={.5} stroke={ink} strokeWidth={1.4}/><Path d="M52 16h7m-7 10h4m-4 10h7m-7 10h4M76 9v45m-4-41 4-4 4 4m-8 37 4 4 4-4" fill="none" stroke={ink} strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round"/></>;
    case 'balance':return <><Path d="M61 50h18m-9-22v22M45 28l-8 13h16Zm50 0-8 13h16Z" fill={mist} fillOpacity={.5} stroke={ink} strokeWidth={1.4} strokeLinejoin="round"/><Circle cx={70} cy={25} r={4} fill={ink}/></>;
    case 'care':return <><Path d="M42 44c4-15 9-25 25-25m6 27c16 0 22-12 25-26" fill="none" stroke={ink} strokeWidth={1.8} strokeLinecap="round"/><Circle cx={42} cy={44} r={6} fill={mist} stroke={ink} strokeWidth={1.3}/><Circle cx={98} cy={20} r={6} fill={mist} stroke={ink} strokeWidth={1.3}/><Path d="m57 36 9-5m9-1 9-4" stroke={ink} strokeWidth={1.2} strokeLinecap="round"/></>;
    case 'calendar':return <><Rect x={43} y={12} width={55} height={42} rx={8} fill={mist} fillOpacity={.25} stroke={ink} strokeWidth={1.4}/><Path d="M43 23h55M55 8v9m31-9v9" stroke={ink} strokeWidth={1.5} strokeLinecap="round"/>{[51,68,85].map(x=><G key={x}><Circle cx={x} cy={33} r={2} fill={ink}/><Circle cx={x} cy={45} r={2} fill={ink}/></G>)}</>;
    case 'flexible':return <><Path d="M36 24c16-19 37 35 65 16m-7-4 7 4-1 8M38 43c18 16 35-32 63-22" fill="none" stroke={ink} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round"/><Circle cx={36} cy={24} r={5} fill={mist}/></>;
    case 'clock':return <><Circle cx={70} cy={32} r={24} fill={mist} fillOpacity={.25} stroke={ink} strokeWidth={1.4}/><Path d="M70 11v3m21 18h-3M70 53v-3M49 32h3" stroke={ink} strokeWidth={1.4} strokeLinecap="round"/><Circle cx={70} cy={32} r={2.5} fill={ink}/></>;
    case 'equipment':return <><Rect x={37} y={39} width={68} height={12} rx={6} fill={mist} fillOpacity={.6} stroke={ink} strokeWidth={1.4}/><Path d="M47 42h45" stroke={ink} strokeWidth={1}/><Rect x={45} y={16} width={17} height={25} rx={7} fill="none" stroke={ink} strokeWidth={1.4}/></>;
    case 'location':return <><Path d="M70 54S50 39 50 26a20 20 0 0 1 40 0c0 13-20 28-20 28Z" fill={mist} fillOpacity={.35} stroke={ink} strokeWidth={1.4}/><Path d="M46 55h48" stroke={ink} strokeWidth={1} opacity={.35}/></>;
    case 'review':return <><Rect x={47} y={8} width={46} height={48} rx={7} fill={mist} fillOpacity={.25} stroke={ink} strokeWidth={1.4}/><Path d="M59 20h23M59 32h23M59 44h17" stroke={ink} strokeWidth={1.4} strokeLinecap="round"/><Circle cx={54} cy={20} r={1.5} fill={ink}/><Circle cx={54} cy={32} r={1.5} fill={ink}/><Circle cx={54} cy={44} r={1.5} fill={ink}/></>;
  }
}

/** Small topic cues, not readings, progress, medical clearance or exercise demonstrations. */
export function OnboardingVisual({questionId,compact=false}:{questionId:string;compact?:boolean}) {
  const {colors,motionEnabled}=useAppTheme();
  const focused=useIsFocused();
  const [foreground,setForeground]=useState(()=>AppState.currentState!=='background'&&AppState.currentState!=='inactive');
  const [phase]=useState(()=>new Animated.Value(0));
  const motif=onboardingVisualMotif(questionId),height=compact?44:64;
  useEffect(()=>{
    const listener=AppState.addEventListener('change',state=>setForeground(state==='active'));
    return()=>listener.remove();
  },[]);
  useEffect(()=>{
    phase.stopAnimation();phase.setValue(0);
    if(!motionEnabled||!foreground||!focused)return;
    const timing={duration:2400,easing:Easing.inOut(Easing.sin),useNativeDriver:Platform.OS!=='web',isInteraction:false};
    const cycle=Animated.loop(Animated.sequence([Animated.timing(phase,{...timing,toValue:1}),Animated.timing(phase,{...timing,toValue:0})]));
    cycle.start();
    return()=>{cycle.stop();phase.stopAnimation();phase.setValue(0);};
  },[phase,motionEnabled,foreground,focused,questionId]);
  const travel=phase.interpolate({inputRange:[0,1],outputRange:[0,compact?2:3]});
  const turn=phase.interpolate({inputRange:[0,1],outputRange:['0deg',motif==='clock'?'24deg':motif==='balance'?'4deg':'-3deg']});
  const scale=phase.interpolate({inputRange:[0,1],outputRange:[1,1.08]});
  const transform=motif==='focus'?[{scale}]:['clock','balance','identity'].includes(motif)?[{rotate:turn}]:['path','timeline','calendar','flexible','review'].includes(motif)?[{translateX:travel}]:[{translateY:travel}];
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={`onboarding-visual-${motif}`} style={{width:height*140/64,height}}>
    <Svg width="100%" height="100%" viewBox="0 0 140 64" focusable={false}>{artwork(motif,colors,false)}</Svg>
    <Animated.View style={[StyleSheet.absoluteFill,{transform}]}><Svg width="100%" height="100%" viewBox="0 0 140 64" focusable={false}>{artwork(motif,colors,true)}</Svg></Animated.View>
  </View>;
}
