import React, { useEffect, useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useAppTheme } from '../theme';

/** Decorative only: never captures input, never carries a score or activity data. */
export function AmbientBackground({ quiet = false }: { quiet?: boolean }) {
 const { colors, motionEnabled } = useAppTheme();
 const id=useId().replace(/:/g,'');
 const drift=useSharedValue(0);
 useEffect(()=>{
  cancelAnimation(drift);drift.value=0;
  if(motionEnabled&&!quiet)drift.value=withRepeat(withTiming(1,{duration:18000,easing:Easing.inOut(Easing.sin)}),-1,true);
  return()=>cancelAnimation(drift);
 },[drift,motionEnabled,quiet]);
 const floating=useAnimatedStyle(()=>({transform:[{translateY:-drift.value*12}],opacity:quiet?0:0.35+drift.value*0.15}));
 return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
  <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 400 850" focusable={false}>
   <Defs><LinearGradient id={id} x1="0" y1="0" x2="0.8" y2="1"><Stop offset="0" stopColor={colors.paper}/><Stop offset="1" stopColor={colors.ambient}/></LinearGradient></Defs>
   <Rect width={400} height={850} fill={`url(#${id})`}/>
   {!quiet&&<Path d="M-80 330C30 200 205 280 440 82M-30 770C110 640 300 710 460 485" fill="none" stroke={colors.card} strokeWidth={1} opacity={0.25}/>}
  </Svg>
  <Animated.View style={[StyleSheet.absoluteFill,floating]}>{[[12,14,3],[84,23,2],[7,57,2],[91,73,3],[62,5,2],[39,88,2]].map(([left,top,size],index)=><View key={index} style={{position:'absolute',left:`${left}%`,top:`${top}%`,width:size,height:size,borderRadius:size,backgroundColor:colors.onHero}}/>)}</Animated.View>
 </View>;
}
