import React, {useEffect, useRef} from 'react';
import {Platform, Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent} from 'react-native';
import {useAppTheme} from '../theme';
import {useAppleDesign} from '../lib/apple-design';

const ROW=44,VISIBLE=5;
type Props={
  values:readonly number[];value:number|null;onChange:(value:number)=>void;
  initialValue?:number;placeholder?:string;
  label:string;format?:(value:number)=>string;disabled?:boolean;width?:number;
};

export function nearestWheelIndex(values:readonly number[],value:number):number {
  let best=0;
  for(let i=1;i<values.length;i++)if(Math.abs(values[i]-value)<Math.abs(values[best]-value))best=i;
  return best;
}

/** A snapping wheel with keyboard and assistive adjustment; every row can also be tapped. */
export function WheelPicker({values,value,onChange,label,format=String,disabled=false,width=120,initialValue,placeholder='Select'}:Props) {
  const {colors}=useAppTheme();
  const {reducedMotion}=useAppleDesign();
  const scroll=useRef<ScrollView>(null),settled=useRef(-1),webTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const unselected=value===null;
  const positioning=useRef(unselected);
  // An unanswered wheel can start near a useful row without treating that position as an answer.
  const index=nearestWheelIndex(values,value??initialValue??values[0]);
  const valueText=value===null?'Not selected':format(values[index]);
  useEffect(()=>{
    // Only external changes (unit switch, restored draft) move the wheel; a user scroll already sits there.
    if(unselected)positioning.current=true;
    if(settled.current===index)return;
    settled.current=index;positioning.current=true;scroll.current?.scrollTo({y:index*ROW,animated:false});
  },[index,unselected]);
  useEffect(()=>()=>{if(webTimer.current)clearTimeout(webTimer.current);},[]);
  const select=(next:number)=>{
    if(disabled)return;
    const bounded=Math.max(0,Math.min(values.length-1,next));
    settled.current=bounded;
    // Landing on the row already shown is not an edit: programmatic positioning (and web scroll
    // events it fires) must not round an existing 170.125 cm to 170 or rewrite a unit-switched value.
    if(value===null||bounded!==index)onChange(values[bounded]);
  };
  const selectScrolled=(y:number)=>{
    const next=Math.round(y/ROW);
    // Scroll events from positioning and keyboard taps are not another user choice.
    // Ignore intermediate offsets (including a departing scroll view's zero offset).
    if(positioning.current)return;
    select(next);
  };
  const settle=(event:NativeSyntheticEvent<NativeScrollEvent>)=>selectScrolled(event.nativeEvent.contentOffset.y);
  const beginScroll=()=>{positioning.current=false;if(webTimer.current)clearTimeout(webTimer.current);};
  const tap=(next:number)=>{if(disabled)return;const bounded=Math.max(0,Math.min(values.length-1,next));positioning.current=true;if(webTimer.current)clearTimeout(webTimer.current);scroll.current?.scrollTo({y:bounded*ROW,animated:!reducedMotion&&Platform.OS!=='web'});select(bounded);};
  const keyboardProps=Platform.OS==='web'?{
    tabIndex:disabled?-1 as const:0 as const,
    'aria-disabled':disabled,
    'aria-valuemin':values[0],
    'aria-valuemax':values[values.length-1],
    ...(value===null?{}:{'aria-valuenow':values[index]}),
    'aria-valuetext':valueText,
    onWheel:beginScroll,
    onMouseDown:beginScroll,
    onKeyDown:(event:{key:string;preventDefault:()=>void})=>{
      const next=event.key==='ArrowUp'||event.key==='ArrowRight'?index+1:event.key==='ArrowDown'||event.key==='ArrowLeft'?index-1:event.key==='Home'?0:event.key==='End'?values.length-1:null;
      if(next!==null){event.preventDefault();tap(next);}
    },
  }:{};
  return <View
    {...keyboardProps} accessible accessibilityRole="adjustable" accessibilityLabel={label}
    accessibilityState={{disabled}} accessibilityValue={{min:values[0],max:values[values.length-1],...(value===null?{}:{now:values[index]}),text:valueText}}
    accessibilityActions={[{name:'increment'},{name:'decrement'}]}
    onAccessibilityAction={event=>{if(event.nativeEvent.actionName==='increment')tap(index+1);else if(event.nativeEvent.actionName==='decrement')tap(index-1);}}
    style={[styles.wheel,{width},Platform.OS==='web'&&{outlineColor:colors.accent,outlineOffset:-2}]}
  >
    <View pointerEvents="none" style={[styles.band,{backgroundColor:colors.accentContainer}]}/>
    <ScrollView
      ref={scroll} nestedScrollEnabled scrollEnabled={!disabled} showsVerticalScrollIndicator={false}
      snapToInterval={ROW} decelerationRate="fast" contentOffset={{x:0,y:index*ROW}}
      onLayout={()=>{positioning.current=true;scroll.current?.scrollTo({y:index*ROW,animated:false});}}
      onScrollBeginDrag={beginScroll} onTouchStart={beginScroll}
      onMomentumScrollEnd={settle}
      onScrollEndDrag={event=>{if(Math.abs(event.nativeEvent.velocity?.y??0)<.05)settle(event);}}
      onScroll={Platform.OS==='web'?event=>{const y=event.nativeEvent.contentOffset.y;if(webTimer.current)clearTimeout(webTimer.current);webTimer.current=setTimeout(()=>selectScrolled(y),140);}:undefined}
      scrollEventThrottle={Platform.OS==='web'?32:undefined}
      contentContainerStyle={styles.content}
    >
      {values.map((item,i)=><Pressable key={item} accessible={false} importantForAccessibility="no" onPress={()=>tap(i)} style={styles.row}>
        <Text style={[styles.text,{color:i===index?colors.onAccentContainer:colors.muted},i===index&&styles.current]}>{i===index&&value===null?placeholder:format(item)}</Text>
      </Pressable>)}
    </ScrollView>
  </View>;
}
const styles=StyleSheet.create({
  wheel:{height:ROW*VISIBLE,alignSelf:'center',overflow:'hidden',borderRadius:16},
  band:{position:'absolute',left:0,right:0,top:ROW*2,height:ROW,borderRadius:14},
  content:{paddingVertical:ROW*2},
  row:{height:ROW,alignItems:'center',justifyContent:'center'},
  text:{fontSize:19,lineHeight:26,fontVariant:['tabular-nums']},
  current:{fontSize:24,lineHeight:30,fontWeight:'600'},
});
