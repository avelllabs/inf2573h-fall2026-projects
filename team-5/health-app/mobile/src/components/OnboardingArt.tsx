import React from 'react';
import {StyleSheet,Text,View,type ViewStyle} from 'react-native';
import {DishImage} from './DishImage';

import {useI18n} from '../lib/i18n';
import mealCatalog from '../data/meal-inspiration.json';
import {selectMealIdeas, type InspirationItem} from '../lib/meal-inspiration';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';

export type OnboardingArtKind='welcome'|'goal'|'experience'|'available_minutes'|'equipment'|'considerations'|'plan_period'|'diet_preferences'|'cuisine_preferences'|'meals_per_day'|'allergies'|'sleep_target_hours'|'review';
type PlateKind='bowl'|'roast'|'soup'|'noodles';
const artPalette=(colors: AppColors)=>({blue:colors.accentContainer,lightBlue:colors.line,peach:colors.muted,green:colors.accent,lightGreen:colors.line,cream:colors.soft});

/** Small original illustrations made from native shapes; no network assets or new libraries. */
function Shape({x,y,w,h=w,color,r=w/2,rotate=0,style}:{x:number;y:number;w:number;h?:number;color?:string;r?:number;rotate?:number;style?:ViewStyle}){
 const { colors } = useAppTheme();
 color ??= colors.ink;

 return <View style={[{position:'absolute',left:x,top:y,width:w,height:h,borderRadius:r,backgroundColor:color,transform:[{rotate:`${rotate}deg`}]},style]}/>;
}
function Stroke({x1,y1,x2,y2,width=10,color}:{x1:number;y1:number;x2:number;y2:number;width?:number;color?:string}){
 const { colors } = useAppTheme();
 color ??= colors.ink;

 const length=Math.hypot(x2-x1,y2-y1);
 return <Shape x={(x1+x2-length)/2} y={(y1+y2-width)/2} w={length} h={width} color={color} rotate={Math.atan2(y2-y1,x2-x1)*180/Math.PI}/>;
}
function Leaf({x,y,rotate=0,color}:{x:number;y:number;rotate?:number;color?:string}){
 const { colors } = useAppTheme();
 color ??= colors.accent;
 return <Shape x={x} y={y} w={24} h={13} color={color} rotate={rotate} style={{borderTopLeftRadius:2,borderBottomRightRadius:2}}/>;
}
function Dumbbell({x,y,rotate=0}:{x:number;y:number;rotate?:number}){
 const { colors } = useAppTheme();
 const artColors = artPalette(colors);

 return <View style={{position:'absolute',left:x,top:y,width:90,height:48,transform:[{rotate:`${rotate}deg`}]}}>
  <Shape x={12} y={20} w={66} h={8} color={colors.accent}/>
  <Shape x={6} y={9} w={12} h={30} color={artColors.blue}/><Shape x={17} y={3} w={14} h={42} color={colors.accent}/>
  <Shape x={59} y={3} w={14} h={42} color={colors.accent}/><Shape x={72} y={9} w={12} h={30} color={artColors.blue}/>
 </View>;
}
function Plate({kind='bowl',size=112}:{kind?:PlateKind;size?:number}){
 const { colors } = useAppTheme();
 const artColors = artPalette(colors);

 return <View style={{width:size,height:size}}><View style={{width:112,height:112,transform:[{scale:size/112}],transformOrigin:'top left'}}>
  <Shape x={6} y={79} w={100} h={14} color={colors.line}/>
  <Shape x={6} y={14} w={100} h={78} color={colors.card}/>
  <Shape x={15} y={22} w={82} h={62} color={kind==='soup'?colors.surfaceContainer:artColors.cream}/>
  {kind==='noodles'?<>
   {[0,1,2,3].map(row=><Shape key={row} x={30+row*2} y={33+row*9} w={48-row*2} h={5} color={colors.paper} rotate={row%2===0?-12:7}/>)}
  </>:kind==='roast'?<>
   <Shape x={28} y={34} w={22} h={17} r={6} color={artColors.peach} rotate={-12}/><Shape x={57} y={51} w={23} h={18} r={6} color={artColors.peach} rotate={18}/>
   <Shape x={51} y={29} w={22} h={16} r={6} color={colors.surfaceContainer} rotate={12}/>
  </>:<>
   {[{x:32,y:34},{x:43,y:29},{x:48,y:43},{x:28,y:47},{x:39,y:58},{x:57,y:58}].map((point,index)=><Shape key={index} {...point} w={12} h={7} color={colors.paper} rotate={index*24}/>)}
  </>}
  <Leaf x={58} y={35} rotate={-30}/><Leaf x={62} y={47} rotate={25} color={artColors.lightGreen}/><Leaf x={30} y={64} rotate={8}/>
  <Shape x={23} y={31} w={9} color={artColors.peach}/><Shape x={75} y={58} w={9} color={artColors.peach}/>
  {kind==='bowl'&&<Shape x={7} y={67} w={98} h={28} r={35} color={artColors.blue} style={{borderTopLeftRadius:3,borderTopRightRadius:3}}/>}
 </View></View>;
}

function Ring({x,y,size,width=5,color}:{x:number;y:number;size:number;width?:number;color?:string}){
 const { colors } = useAppTheme();
 color ??= colors.accent;

 return <Shape x={x} y={y} w={size} color="transparent" style={{borderWidth:width,borderColor:color}}/>;
}
function Check({x,y,color,scale=1}:{x:number;y:number;color?:string;scale?:number}){
 const { colors } = useAppTheme();
 color ??= colors.accent;

 return <><Stroke x1={x} y1={y+6*scale} x2={x+7*scale} y2={y+13*scale} width={4*scale} color={color}/><Stroke x1={x+7*scale} y1={y+13*scale} x2={x+21*scale} y2={y} width={4*scale} color={color}/></>;
}
function Sun({x,y,size=25}:{x:number;y:number;size?:number}){
 const { colors } = useAppTheme();
 const artColors = artPalette(colors);
 return <>
  {Array.from({length:8},(_,index)=>{const angle=index*Math.PI/4;return <Stroke key={index} x1={x+size/2+Math.cos(angle)*(size/2+3)} y1={y+size/2+Math.sin(angle)*(size/2+3)} x2={x+size/2+Math.cos(angle)*(size/2+8)} y2={y+size/2+Math.sin(angle)*(size/2+8)} width={2.5} color={artColors.peach}/>;})}
  <Shape x={x} y={y} w={size} color={artColors.cream}/>
 </>;
}
function Moon({x,y,size=44,backdrop}:{x:number;y:number;size?:number;backdrop?:string}){
 const { colors } = useAppTheme();
 const artColors = artPalette(colors);
 backdrop ??= colors.soft;

 return <><Shape x={x} y={y} w={size} color={artColors.cream}/><Shape x={x+size*.3} y={y-size*.13} w={size*.88} color={backdrop}/></>;
}

/** Each question owns a distinct composition; shared primitives are only drawing tools. */
function QuestionArtwork({kind}:{kind:OnboardingArtKind}){
 const { colors } = useAppTheme();
 const artColors = artPalette(colors);

 switch(kind){
  case 'goal':return <>
   <Shape x={134} y={24} w={108} color={colors.card}/><Ring x={141} y={31} size={94} color={artColors.blue}/><Ring x={155} y={45} size={66} color={artColors.peach}/><Ring x={170} y={60} size={36}/><Shape x={182} y={72} w={12}/>
   <Stroke x1={188} y1={78} x2={220} y2={38} width={5}/><Stroke x1={216} y1={41} x2={215} y2={28} width={5}/><Stroke x1={219} y1={40} x2={231} y2={38} width={5}/>
   {[{x:46,y:128},{x:62,y:117},{x:80,y:120},{x:98,y:105},{x:113,y:89}].map((point,index)=><Shape key={index} {...point} w={index===0?13:7} color={index===0?colors.accent:artColors.blue}/>)}
   <Stroke x1={105} y1={34} x2={105} y2={68} width={4}/><Shape x={106} y={34} w={24} h={16} r={3} color={artColors.green} style={{borderBottomRightRadius:13}}/>
  </>;
  case 'experience':return <>
   <Shape x={54} y={116} w={46} h={24} r={5} color={artColors.lightBlue}/><Shape x={100} y={94} w={46} h={46} r={5} color={artColors.blue}/><Shape x={146} y={72} w={46} h={68} r={5} color={colors.accent}/>
   <Stroke x1={113} y1={76} x2={110} y2={96} width={12}/><Stroke x1={110} y1={96} x2={102} y2={111} width={10}/><Stroke x1={113} y1={77} x2={142} y2={67} width={12}/><Stroke x1={142} y1={67} x2={151} y2={70} width={10}/>
   <Stroke x1={119} y1={48} x2={113} y2={77} width={24} color={artColors.blue}/><Stroke x1={127} y1={50} x2={147} y2={44} width={9} color={artColors.peach}/><Stroke x1={147} y1={44} x2={151} y2={31} width={9} color={artColors.peach}/><Stroke x1={109} y1={51} x2={91} y2={66} width={9} color={artColors.peach}/>
   <Shape x={111} y={18} w={24} h={28} color={artColors.peach}/><Shape x={109} y={17} w={27} h={13} color={colors.accent} rotate={-10}/>
   <Stroke x1={211} y1={84} x2={211} y2={54} width={4} color={artColors.green}/><Stroke x1={211} y1={54} x2={203} y2={63} width={4} color={artColors.green}/><Stroke x1={211} y1={54} x2={219} y2={63} width={4} color={artColors.green}/>
  </>;
  case 'available_minutes':return <>
   <Shape x={126} y={14} w={20} h={19} r={5}/><Shape x={116} y={10} w={40} h={9} r={4} color={artColors.blue}/><Shape x={180} y={32} w={16} h={10} r={3} rotate={45}/>
   <Shape x={82} y={29} w={108} color={colors.accent}/><Shape x={90} y={37} w={92} color={colors.card}/>
   {Array.from({length:12},(_,index)=>{const angle=index*Math.PI/6;return <Stroke key={index} x1={136+Math.cos(angle)*34} y1={83+Math.sin(angle)*34} x2={136+Math.cos(angle)*39} y2={83+Math.sin(angle)*39} width={index%3===0?3:2} color={artColors.blue}/>;})}
   <Stroke x1={136} y1={83} x2={136} y2={52} width={5}/><Stroke x1={136} y1={83} x2={158} y2={96} width={5} color={artColors.peach}/><Shape x={130} y={77} w={12}/>
   <Stroke x1={50} y1={61} x2={66} y2={61} width={4} color={artColors.blue}/><Stroke x1={42} y1={79} x2={63} y2={79} width={4} color={artColors.blue}/><Stroke x1={52} y1={97} x2={67} y2={97} width={4} color={artColors.blue}/>
   <Shape x={204} y={98} w={26} h={35} r={8} color={artColors.peach}/><Shape x={208} y={93} w={18} h={7} r={3} color={colors.accent}/>
  </>;
  case 'equipment':return <>
   <Shape x={56} y={99} w={160} h={33} color={artColors.lightBlue} rotate={-7}/><Shape x={191} y={97} w={29} h={34} color={artColors.blue} style={{borderWidth:6,borderColor:colors.line}}/>
   <Dumbbell x={65} y={44} rotate={-17}/><Dumbbell x={123} y={82} rotate={12}/>
   <Shape x={181} y={28} w={25} h={56} r={9} color={artColors.peach}/><Shape x={187} y={20} w={13} h={12} r={4} color={colors.accent}/><Shape x={185} y={41} w={17} h={16} r={5} color={colors.card}/>
  </>;
  case 'considerations':return <>
   <Shape x={89} y={59} w={10} h={50} r={4} color={artColors.blue}/><Shape x={91} y={99} w={70} h={10} r={4} color={artColors.blue}/><Stroke x1={98} y1={105} x2={94} y2={137} width={6} color={artColors.blue}/><Stroke x1={153} y1={105} x2={160} y2={137} width={6} color={artColors.blue}/>
   <Stroke x1={117} y1={62} x2={120} y2={89} width={25} color={artColors.lightGreen}/><Stroke x1={120} y1={94} x2={153} y2={94} width={13}/><Stroke x1={153} y1={94} x2={151} y2={125} width={11}/><Stroke x1={149} y1={129} x2={168} y2={132} width={10}/>
   <Shape x={107} y={30} w={27} h={29} color={artColors.peach}/><Shape x={107} y={29} w={28} h={12} color={colors.accent} rotate={-7}/>
   <Stroke x1={126} y1={63} x2={149} y2={61} width={9} color={artColors.peach}/><Stroke x1={149} y1={61} x2={165} y2={45} width={9} color={artColors.peach}/>
   <Stroke x1={197} y1={116} x2={195} y2={68} width={4} color={artColors.green}/><Leaf x={177} y={69} rotate={35}/><Leaf x={195} y={87} rotate={-29}/><Shape x={180} y={118} w={33} h={18} r={5} color={artColors.peach}/>
   <Stroke x1={65} y1={57} x2={74} y2={51} width={3} color={artColors.blue}/><Stroke x1={67} y1={71} x2={77} y2={71} width={3} color={artColors.blue}/>
  </>;
  case 'plan_period':return <>
   <View style={{position:'absolute',left:52,top:35,width:166,height:102,borderRadius:17,backgroundColor:colors.card,transform:[{rotate:'-4deg'}]}}>
    <Shape x={0} y={0} w={166} h={30} r={17} color={artColors.blue} style={{borderBottomLeftRadius:0,borderBottomRightRadius:0}}/><Shape x={27} y={-7} w={6} h={20}/><Shape x={130} y={-7} w={6} h={20}/>
    {[0,1,2,3,4,5,6].map(index=><Shape key={index} x={14+index*20} y={44} w={15} h={14} r={4} color={index<3?artColors.lightGreen:colors.soft}/>)}
    {[0,1,2,3,4,5,6].map(index=><Shape key={index} x={14+index*20} y={66} w={15} h={14} r={4} color={colors.soft}/>)}
    <Stroke x1={18} y1={51} x2={68} y2={51} width={3} color={artColors.green}/><Shape x={15} y={47} w={8} color={artColors.green}/><Shape x={64} y={47} w={8} color={artColors.green}/>
   </View>
   <Shape x={198} y={100} w={31} color={artColors.peach}/><Check x={205} y={108} scale={.7}/>
  </>;
  case 'diet_preferences':return <>
   <Shape x={81} y={22} w={115} color={colors.card}/><Ring x={90} y={31} size={97} color={artColors.blue} width={3}/>
   <View style={{position:'absolute',left:99,top:40,width:79,height:79,borderRadius:40,overflow:'hidden',backgroundColor:artColors.cream}}>
    <Shape x={0} y={0} w={39} h={79} r={0} color={artColors.lightGreen}/><Stroke x1={39} y1={0} x2={39} y2={79} width={3} color={colors.card}/><Leaf x={7} y={21} rotate={-26}/><Leaf x={8} y={40} rotate={29}/>
    {[{x:50,y:17},{x:62,y:28},{x:49,y:37},{x:60,y:50},{x:46,y:57}].map((point,index)=><Shape key={index} {...point} w={11} h={6} color={colors.card} rotate={index*21}/>)}
   </View>
   <Stroke x1={62} y1={64} x2={62} y2={129} width={5}/><Shape x={54} y={37} w={17} h={29} color={colors.accent}/><Stroke x1={57} y1={36} x2={57} y2={53} width={2} color={colors.soft}/><Stroke x1={65} y1={36} x2={65} y2={53} width={2} color={colors.soft}/>
   <Stroke x1={214} y1={39} x2={214} y2={129} width={5}/><Shape x={205} y={36} w={11} h={46} r={5}/>
   <Leaf x={174} y={114} rotate={-22}/><Leaf x={188} y={122} rotate={15} color={artColors.lightGreen}/>
  </>;
  case 'cuisine_preferences':return <>
   <Shape x={67} y={21} w={112} color={artColors.blue}/><Ring x={69} y={23} size={108} width={2} color={colors.accent}/>
   <Shape x={94} y={23} w={56} h={108} color="transparent" style={{borderWidth:2,borderColor:colors.card}}/><Shape x={71} y={52} w={104} h={43} color="transparent" style={{borderWidth:2,borderColor:colors.card}}/>
   <Shape x={79} y={41} w={32} h={18} r={5} rotate={-15} color={artColors.green}/><Shape x={91} y={55} w={24} h={28} r={9} rotate={20} color={artColors.green}/><Shape x={122} y={87} w={20} h={30} r={7} rotate={-24} color={artColors.lightGreen}/><Shape x={144} y={44} w={24} h={17} r={6} color={artColors.lightGreen}/>
   <View style={{position:'absolute',left:159,top:82}}><Plate size={76}/></View><Stroke x1={214} y1={48} x2={194} y2={95} width={4}/><Stroke x1={224} y1={51} x2={202} y2={96} width={4}/>
   <Shape x={44} y={84} w={14} h={20} color={artColors.peach}/><Stroke x1={51} y1={104} x2={55} y2={135} width={4} color={artColors.peach}/>
  </>;
  case 'meals_per_day':return <>
   <Stroke x1={52} y1={128} x2={222} y2={128} width={3} color={artColors.blue}/>
   {[67,137,207].map(x=><Shape key={x} x={x-4} y={124} w={8} color={colors.accent}/>)}
   <View style={{position:'absolute',left:36,top:62}}><Plate kind="bowl" size={64}/></View><View style={{position:'absolute',left:100,top:50}}><Plate kind="roast" size={75}/></View><View style={{position:'absolute',left:176,top:64}}><Plate kind="soup" size={64}/></View>
   <Shape x={54} y={45} w={26} h={14} color={artColors.peach} style={{borderBottomLeftRadius:0,borderBottomRightRadius:0}}/><Stroke x1={46} y1={59} x2={89} y2={59} width={3} color={artColors.blue}/><Sun x={127} y={22} size={22}/><Moon x={197} y={38} size={25}/>
  </>;
  case 'allergies':return <>
   <View style={{position:'absolute',left:72,top:24,width:99,height:113,borderRadius:12,backgroundColor:colors.card,transform:[{rotate:'-8deg'}]}}>
    <Shape x={16} y={14} w={67} h={17} r={5} color={artColors.peach}/><Shape x={17} y={43} w={7} h={7} r={2} color={artColors.blue}/><Shape x={32} y={44} w={49} h={5} color={artColors.blue}/><Shape x={17} y={59} w={7} h={7} r={2} color={artColors.blue}/><Shape x={32} y={60} w={43} h={5} color={artColors.blue}/><Shape x={17} y={75} w={7} h={7} r={2} color={artColors.blue}/><Shape x={32} y={76} w={47} h={5} color={artColors.blue}/>
    {[0,1,2,3,4,5,6,7].map(index=><Shape key={index} x={20+index*6} y={94} w={index%3===0?3:2} h={9} r={0} color={artColors.blue}/>)}
   </View>
   <Shape x={155} y={69} w={56} color={colors.paper}/><Ring x={155} y={69} size={56} width={7}/><Stroke x1={202} y1={115} x2={222} y2={135} width={11}/>
   <Shape x={179} y={82} w={7} h={18} color={artColors.peach}/><Shape x={179} y={104} w={7} color={artColors.peach}/><Leaf x={44} y={91} rotate={-45}/>
  </>;
  case 'sleep_target_hours':return <>
   <Moon x={107} y={19} size={59}/><Shape x={178} y={31} w={5} color={colors.card}/><Shape x={193} y={57} w={4} color={colors.card}/><Shape x={76} y={50} w={4} color={colors.card}/>
   <Shape x={63} y={97} w={148} h={36} r={15} color={artColors.blue} rotate={-4}/><Shape x={70} y={88} w={61} h={29} r={12} color={colors.card} rotate={-8}/>
   <Shape x={146} y={101} w={61} h={14} r={7} color={artColors.lightBlue} rotate={-4}/>
   <Stroke x1={100} y1={146} x2={175} y2={146} width={3} color={artColors.blue}/>{[100,115,130,145,160,175].map(x=><Stroke key={x} x1={x} y1={142} x2={x} y2={149} width={2} color={colors.accent}/>)}
  </>;
  case 'review':return <>
   <Shape x={69} y={27} w={112} h={119} r={14} color={artColors.blue} rotate={-12}/>
   <View style={{position:'absolute',left:91,top:25,width:110,height:115,borderRadius:13,backgroundColor:colors.card,transform:[{rotate:'5deg'}]}}>
    <Shape x={29} y={-7} w={52} h={16} r={6} color={colors.accent}/>
    {[0,1,2].map(index=><React.Fragment key={index}><Shape x={16} y={27+index*25} w={19} color={artColors.lightGreen}/><Check x={20} y={31+index*25} scale={.5}/><Shape x={46} y={34+index*25} w={45-index*6} h={5} color={artColors.blue}/></React.Fragment>)}
   </View>
   <Leaf x={204} y={104} rotate={-26}/><Leaf x={206} y={119} rotate={18} color={artColors.lightGreen}/>
  </>;
  case 'welcome':return <>
   <View style={{position:'absolute',left:76,top:26}}><Plate kind="roast" size={118}/></View>
   <Dumbbell x={31} y={111} rotate={-14}/>
   <Moon x={201} y={25} size={36} backdrop={colors.surfaceContainer}/>
   <Leaf x={199} y={123} rotate={-25}/><Leaf x={213} y={111} rotate={-60}/>
  </>;
 }
}

export function OnboardingArt({kind,compact=false}:{kind:OnboardingArtKind;compact?:boolean}){
 const art = useThemeStyles(createArtStyles);

 return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[art.frame,compact&&art.compact]}>
  <View style={[art.canvas,compact&&{transform:[{scale:.64}]}]}>
   <QuestionArtwork kind={kind}/>
  </View>
 </View>;
}

/** Small reviewed catalog export; full source candidates remain in the data workspace. */
export function MealInspiration({cuisines,diet,allergies}:{cuisines:string;diet:string;allergies:string}){
 const art = useThemeStyles(createArtStyles);

 const {t}=useI18n();
 const namedIdeas=selectMealIdeas(mealCatalog.items as InspirationItem[],cuisines,diet,allergies);
 const needsClarification=namedIdeas.length===0;
 const ideas=needsClarification?[
  {id:'warm-bowl',titleEn:'A warm bowl',titleZh:'一碗暖暖的料理',illustrationKind:'bowl' as PlateKind},
  {id:'tray-bake',titleEn:'A simple tray bake',titleZh:'一盘轻松的烤箱料理',illustrationKind:'roast' as PlateKind},
 ]:namedIdeas;
 return <View style={art.inspiration}>
  <View style={art.dishes}>{ideas.map(idea=><View key={idea.id} style={art.dish}>
   <DishImage dishId={idea.id} size={78}/>
   <Text style={art.dishName}>{t(idea.titleEn,idea.titleZh)}</Text>
  </View>)}</View>
  <Text style={art.note}>{needsClarification?t('Just a little inspiration. Your coach will clarify ingredients and food needs before a plan.','先找一点灵感。教练会先确认食材、过敏与饮食要求，再安排计划。'):t('Plant-based ideas from our food catalog. Ingredients and preparation still need checking.','来自菜品库的植物料理灵感；食材与做法仍需确认。')}</Text>
  {!needsClarification&&<Text style={art.note}>{t('A little inspiration, ready to make your own.','给日常餐桌一点灵感，做成你喜欢的样子。')}</Text>}
 </View>;
}

const createArtStyles=(colors: AppColors) => StyleSheet.create({
 frame:{height:208,alignItems:'center',justifyContent:'center'},compact:{height:104},canvas:{width:272,height:164,transform:[{scale:1.12}]},
 inspiration:{gap:13},dishes:{flexDirection:'row',gap:12},dish:{flex:1,minWidth:0,alignItems:'center',borderRadius:20,backgroundColor:colors.surfaceContainer,paddingHorizontal:10,paddingTop:6,paddingBottom:15,gap:4},
 plate:{height:82,justifyContent:'center'},dishName:{fontSize:14,lineHeight:20,fontWeight:'600',color:colors.ink,textAlign:'center'},note:{fontSize:12,lineHeight:18,color:colors.muted},
});
