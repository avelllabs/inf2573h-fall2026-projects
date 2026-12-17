import React, {useCallback, useEffect, useId, useRef, useState} from 'react';
import {Animated, AppState, Easing, PanResponder, Platform, StyleSheet, Text, View, type PanResponderGestureState, type ViewStyle} from 'react-native';
import Svg, {Defs, LinearGradient, Rect, Stop} from 'react-native-svg';
import {completedCardSwipe, shouldCaptureCardSwipe} from '../lib/onboarding-navigation';
import {typography, useAppTheme} from '../theme';

type Props={
  questionId:string;direction:-1|1;reduceMotion:boolean;disabled:boolean;width:number;
  title:string;compact:boolean;onNavigate:(direction:-1|1)=>boolean;children:React.ReactNode;
  swipeEnabled:boolean;visual?:React.ReactNode;
};

/** The title and lower grip are the drag regions. Inputs and options retain every native gesture. */
export function OnboardingQuestionCard(props:Props) {
  const {colors,scheme}=useAppTheme(),gradient=useId().replace(/:/g,'');
  const latest=useRef(props);useEffect(()=>{latest.current=props;},[props]);
  const [x]=useState(()=>new Animated.Value(0)),[opacity]=useState(()=>new Animated.Value(1));
  const key=useRef(props.questionId),active=useRef(true),dragging=useRef(false),vertical=useRef(false);
  const reset=useCallback(()=>{dragging.current=false;x.stopAnimation();opacity.stopAnimation();x.setValue(0);opacity.setValue(1);},[x,opacity]);
  useEffect(()=>{
    if(key.current===props.questionId)return;
    key.current=props.questionId;reset();
    if(props.reduceMotion)return;
    x.setValue(props.direction*38);opacity.setValue(.72);
    Animated.parallel([
      Animated.timing(x,{toValue:0,duration:240,easing:Easing.out(Easing.cubic),useNativeDriver:Platform.OS!=='web',isInteraction:false}),
      Animated.timing(opacity,{toValue:1,duration:180,useNativeDriver:Platform.OS!=='web',isInteraction:false}),
    ]).start();
  },[props.questionId,props.direction,props.reduceMotion,x,opacity,reset]);
  useEffect(()=>{if(props.reduceMotion||props.disabled)reset();},[props.reduceMotion,props.disabled,reset]);
  useEffect(()=>{
    const listener=AppState.addEventListener('change',state=>{active.current=state==='active';if(!active.current)reset();});
    return()=>{listener.remove();reset();};
  },[reset]);
  const settle=()=>{dragging.current=false;Animated.timing(x,{toValue:0,duration:160,easing:Easing.out(Easing.cubic),useNativeDriver:Platform.OS!=='web',isInteraction:false}).start();};
  // PanResponder registers these handlers; it never invokes their ref reads during render.
  // eslint-disable-next-line react-hooks/refs
  const [responder]=useState(()=>PanResponder.create({
    onStartShouldSetPanResponder:()=>{vertical.current=false;return false;},
    onMoveShouldSetPanResponder:(_event,gesture)=>{
      if(Math.abs(gesture.dy)>12&&Math.abs(gesture.dy)>Math.abs(gesture.dx))vertical.current=true;
      return active.current&&!latest.current.disabled&&latest.current.swipeEnabled&&!vertical.current&&shouldCaptureCardSwipe(gesture);
    },
    onPanResponderGrant:()=>{dragging.current=true;x.stopAnimation();},
    onPanResponderMove:(_event,gesture)=>{if(dragging.current&&!latest.current.reduceMotion)x.setValue(Math.max(-96,Math.min(96,gesture.dx*.45)));},
    onPanResponderRelease:(_event,gesture:PanResponderGestureState)=>{
      if(!dragging.current||!active.current){reset();return;}
      dragging.current=false;
      const direction=completedCardSwipe(gesture,latest.current.width);
      if(direction&&latest.current.onNavigate(direction))reset();else settle();
    },
    onPanResponderTerminationRequest:()=>true,
    onPanResponderTerminate:()=>reset(),
    onShouldBlockNativeResponder:()=>false,
  }));
  const dark=scheme==='dark';
  const dragStyle=Platform.OS==='web'?{touchAction:'pan-y',userSelect:'none'} as ViewStyle:undefined;
  return <View style={styles.deck}>
    <View pointerEvents="none" style={[styles.underCard,{backgroundColor:dark?'#172D36':'#E7DED1'}]}/>
    <Animated.View style={[styles.card,{backgroundColor:colors.card,shadowColor:colors.shadow,shadowOpacity:dark?.28:.10,opacity,transform:[{translateX:x}]}]}>
      <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%"><Defs><LinearGradient id={gradient} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={dark?'#27404A':'#FFFFFF'} stopOpacity={dark?.60:.85}/><Stop offset=".58" stopColor={colors.card} stopOpacity="0"/><Stop offset="1" stopColor={dark?'#081923':'#E8DBC8'} stopOpacity={dark?.14:.25}/></LinearGradient></Defs><Rect width="100%" height="100%" fill={`url(#${gradient})`}/></Svg>
      </View>
      <View {...responder.panHandlers} style={[styles.titleRegion,Boolean(props.visual)&&styles.withVisual,Boolean(props.visual)&&props.compact&&styles.compactVisual,dragStyle]}>
        {Boolean(props.visual)&&<View style={styles.visual}>{props.visual}</View>}
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.title,{color:colors.ink},props.compact&&styles.compactTitle]}>{props.title}</Text>
      </View>
      {props.children}
      {props.swipeEnabled&&<View {...responder.panHandlers} accessibilityLabel="Swipe area. Swipe left for the next question or right to go back. You can also use the navigation buttons." style={[styles.gripRegion,dragStyle]}>
        <View pointerEvents="none" style={[styles.grip,{backgroundColor:colors.line}]}/><Text pointerEvents="none" style={[styles.hint,{color:colors.muted}]}>Swipe here to move between questions</Text>
      </View>}
    </Animated.View>
  </View>;
}
const styles=StyleSheet.create({
  deck:{flex:1,marginTop:14,marginBottom:17},
  underCard:{position:'absolute',top:18,bottom:-7,left:12,right:12,borderRadius:28,opacity:.65},
  card:{flex:1,borderRadius:28,shadowOffset:{width:0,height:12},shadowRadius:24,elevation:5,overflow:'hidden'},
  titleRegion:{paddingHorizontal:24,paddingTop:28,paddingBottom:22},
  withVisual:{paddingTop:14,paddingBottom:16},compactVisual:{paddingTop:10,paddingBottom:12},visual:{marginBottom:8},
  title:{fontFamily:typography.display,fontWeight:'700',fontSize:34,lineHeight:40,letterSpacing:-.7},
  compactTitle:{fontSize:29,lineHeight:35},
  gripRegion:{minHeight:48,alignItems:'center',justifyContent:'center',gap:6,paddingVertical:9,paddingHorizontal:16},
  grip:{width:32,height:3,borderRadius:2},hint:{fontSize:12,lineHeight:18,textAlign:'center'},
});
