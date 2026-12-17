import React, { useId } from 'react';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { getExerciseMotion, getExerciseMotionFrame, type ExerciseMotion, type MotionPose, type Point } from '../lib/exerciseMotion';
import { useAppTheme } from '../theme';
import { useExercisePresenter } from '../lib/exercise-presenter';

/** Original, flat studio illustration. Transparent ground keeps it part of the surface. */
function useFigurePalette() {
  const { colors, scheme } = useAppTheme();
  return { ink: colors.ink, shirt: scheme === 'dark' ? '#A7BCC8' : '#506B7D', back: scheme === 'dark' ? '#778C99' : '#8497A2', skin: '#D9B398', skinBack: '#AC8269', pale: colors.line, metal: scheme === 'dark' ? '#637785' : '#9FAEB7', steel: scheme === 'dark' ? '#B8C4CB' : '#647884', warm: colors.line, green: colors.accent };
}
const path=(points:readonly Point[])=>points.map((p,i)=>`${i?'L':'M'} ${p[0]} ${p[1]}`).join(' ');
const mid=(a:Point,b:Point):Point=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const add=(a:Point,x:number,y:number):Point=>[a[0]+x,a[1]+y];

function Rail({points,width=5,color}:{points:readonly Point[];width?:number;color?:string}) {
  const palette = useFigurePalette();
  return <Path d={path(points)} fill="none" stroke={color ?? palette.metal} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"/>;
}

function Seat({x=138,y=150,back=true}:{x?:number;y?:number;back?:boolean}) {
  const palette = useFigurePalette();
  return <G><Rail points={[[x-9,y+5],[x-9,211],[x+42,211]]}/><Rail points={[[x+32,y+5],[x+32,211]]}/><Rect x={x-19} y={y} width={68} height={10} rx={5} fill={palette.steel}/>{back&&<Rect x={x-19} y={y-80} width={13} height={77} rx={6} fill={palette.back}/>}</G>;
}

function CableFrame({high=false}:{high?:boolean}) {
  const palette = useFigurePalette();
  return <G><Rail points={[[256,211],[280,211],[280,29],[256,29],[256,211]]} width={4}/><Rect x={262} y={128} width={13} height={70} rx={4} fill={palette.pale}/>{[139,150,161,172,183].map(y=><Line key={y} x1={263} x2={274} y1={y} y2={y} stroke={palette.metal} strokeWidth={2}/>)}<Circle cx={257} cy={high?39:98} r={6} fill={palette.metal}/><Circle cx={257} cy={high?39:98} r={2} fill={palette.ink}/></G>;
}

function Apparatus({definition,body,progress,exerciseId}:{definition:ExerciseMotion;body:MotionPose;progress:number;exerciseId:string}) {
  const palette = useFigurePalette();
  const scene=definition.scene;
  const hand=mid(body.leftHand,body.rightHand);
  const foot=mid(body.leftFoot,body.rightFoot);
  switch(scene) {
    case 'mat': return <Rect x={36} y={210} width={242} height={8} rx={4} fill={palette.warm}/>;
    case 'bench': return <G><Rail points={[[99,168],[87,213],[107,213]]}/><Rail points={[[182,168],[201,213],[216,213]]}/><Rect x={77} y={160} width={116} height={11} rx={5} fill={palette.steel}/>{exerciseId==='barbell_bench_press'&&<Rail points={[[73,210],[73,93],[90,93]]} width={4}/>}</G>;
    case 'inclineBench': return <G><Rail points={[[120,125],[105,211],[133,211]]}/><Rail points={[[163,161],[190,211],[211,211]]}/><Rail points={[[100,99],[153,161],[177,161]]} width={12} color={palette.steel}/></G>;
    case 'seat': return <G><Seat x={146} y={145}/><Rect x={131} y={64} width={52} height={82} rx={10} fill={palette.pale}/></G>;
    case 'rack': return <G opacity={0.8}><Rail points={[[75,214],[75,35],[96,35]]} width={5}/><Rail points={[[241,214],[241,35],[220,35]]} width={5}/><Rail points={[[65,213],[98,213]]}/><Rail points={[[225,213],[251,213]]}/>{[80,102,124,146].map(y=><G key={y}><Circle cx={75} cy={y} r={2} fill={palette.steel}/><Circle cx={241} cy={y} r={2} fill={palette.steel}/></G>)}</G>;
    case 'pullup': return <G><Rail points={[[82,213],[82,29],[232,29],[232,213]]} width={5}/><Rail points={[[71,213],[93,213]]}/><Rail points={[[221,213],[245,213]]}/><Rail points={[[112,35],[200,35]]} color={palette.ink} width={6}/></G>;
    case 'pulldown': return <G><Rail points={[[87,214],[87,17],[226,17],[226,214]]} width={4}/><Rect x={215} y={105} width={20} height={93} rx={5} fill={palette.pale}/><Circle cx={158} cy={20} r={7} fill={palette.metal}/><Line x1={158} y1={20} x2={hand[0]} y2={hand[1]} stroke={palette.steel} strokeWidth={2}/><Seat x={147} y={151} back={false}/><Rail points={[[body.leftHand[0]-11,body.leftHand[1]+4],body.leftHand,body.rightHand,[body.rightHand[0]+11,body.rightHand[1]+4]]} color={palette.ink} width={5}/><Rail points={[[124,166],[192,166]]} color={palette.steel} width={9}/></G>;
    case 'cable': return <G><CableFrame/><Line x1={257} y1={98} x2={body.rightHand[0]} y2={body.rightHand[1]} stroke={palette.steel} strokeWidth={2}/></G>;
    case 'highCable': return <G><CableFrame high/><Line x1={257} y1={39} x2={hand[0]} y2={hand[1]} stroke={palette.steel} strokeWidth={2}/><Rail points={[[hand[0]-12,hand[1]], [hand[0]+12,hand[1]]]} color={palette.ink} width={5}/></G>;
    case 'legPress': return <G><Rail points={[[85,131],[125,177],[160,177]]} width={14} color={palette.steel}/><Rail points={[[102,173],[82,213],[271,213]]}/><Rail points={[[165,181],[260,87]]} width={7}/><Rail points={[[foot[0]-14,foot[1]-18],[foot[0]+15,foot[1]+15]]} width={10} color={palette.ink}/><Circle cx={218} cy={171} r={18} fill={palette.pale}/><Circle cx={218} cy={171} r={5} fill={palette.metal}/></G>;
    case 'legExtension':
    case 'legCurl': return <G><Seat x={138} y={151}/><Rail points={[[186,154],foot]} width={5}/><Circle cx={187} cy={153} r={9} fill={palette.pale} stroke={palette.steel} strokeWidth={3}/><Rail points={[[foot[0]-11,foot[1]-7],[foot[0]+10,foot[1]+2]]} width={14} color={palette.back}/>{scene==='legCurl'&&<Rail points={[[162,138],[183,138]]} width={12} color={palette.steel}/>}</G>;
    case 'chestPress': return <G><Seat x={138} y={150}/><Rail points={[[90,212],[90,53],[109,53]]}/><Rail points={[[93,65],body.leftHand,[body.leftHand[0],body.leftHand[1]+9]]} width={6}/><Rail points={[[104,75],body.rightHand,[body.rightHand[0],body.rightHand[1]+9]]} width={5}/><Rect x={71} y={115} width={16} height={83} rx={5} fill={palette.pale}/></G>;
    case 'shoulderPress': return <G><Seat x={145} y={148}/><Rect x={129} y={78} width={58} height={70} rx={9} fill={palette.pale}/><Rail points={[[91,211],[91,23],[216,23],[216,211]]} width={4}/><Rail points={[[92,43],body.leftHand]} width={6}/><Rail points={[[216,43],body.rightHand]} width={6}/></G>;
    case 'highRow': return <G><Seat x={136} y={152} back={false}/><Rail points={[[164,209],[164,111]]} width={5}/><Rect x={158} y={91} width={12} height={44} rx={6} fill={palette.steel}/><Rail points={[[242,211],[242,60],[220,60]]}/><Rail points={[[240,72],body.leftHand]} width={4}/><Rail points={[[245,79],body.rightHand]} width={4}/></G>;
    case 'abduction': return <G><Seat x={148} y={149}/><Rect x={126} y={66} width={66} height={80} rx={10} fill={palette.pale}/><Rail points={[[155,158],[body.leftKnee[0]-9,body.leftKnee[1]+7],body.leftFoot]} width={5}/><Rail points={[[164,158],[body.rightKnee[0]+9,body.rightKnee[1]+7],body.rightFoot]} width={5}/><Rail points={[[body.leftKnee[0]-12,body.leftKnee[1]-8],[body.leftKnee[0]-9,body.leftKnee[1]+10]]} width={10} color={palette.steel}/><Rail points={[[body.rightKnee[0]+12,body.rightKnee[1]-8],[body.rightKnee[0]+9,body.rightKnee[1]+10]]} width={10} color={palette.steel}/></G>;
    case 'step': return <G><Rect x={180} y={176} width={81} height={38} rx={5} fill={palette.metal}/><Rect x={177} y={172} width={87} height={8} rx={4} fill={palette.steel}/><Line x1={192} y1={185} x2={192} y2={206} stroke={palette.pale} strokeWidth={3}/></G>;
    case 'treadmill': return <G><Rail points={[[235,204],[231,94],[210,87]]} width={6}/><Rect x={216} y={78} width={33} height={20} rx={4} fill={palette.steel}/><Rect x={80} y={212} width={168} height={12} rx={6} fill={palette.metal}/><Line x1={93} y1={213} x2={227} y2={213} stroke={palette.ink} strokeWidth={3}/>{[0,1,2,3].map(i=><Line key={i} x1={92+i*35-((progress%1)*35)} y1={219} x2={101+i*35-((progress%1)*35)} y2={219} stroke={palette.pale} strokeWidth={2}/>)}</G>;
    case 'bike': return <G><Ellipse cx={188} cy={192} rx={26} ry={25} fill={palette.pale} stroke={palette.metal} strokeWidth={4}/><Rail points={[[119,214],[221,214]]} width={6}/><Rail points={[[143,143],[181,191],[224,145],[226,118]]} width={6}/><Rail points={[[146,139],[133,188],[125,214]]} width={5}/><Rail points={[[132,141],[158,141]]} width={9} color={palette.ink}/><Rail points={[[207,114],[231,114]]} color={palette.ink}/><Rail points={[body.leftFoot,[184,191],body.rightFoot]} width={3} color={palette.steel}/><Circle cx={184} cy={191} r={5} fill={palette.ink}/></G>;
    case 'elliptical': return <G><Ellipse cx={105} cy={205} rx={31} ry={19} fill={palette.pale} stroke={palette.metal} strokeWidth={3}/><Rail points={[[81,224],[239,224]]} width={6}/><Rail points={[[109,204],[210,171],[229,218]]}/><Rail points={[body.leftHand,[183,166],body.leftFoot]} width={5}/><Rail points={[body.rightHand,[197,170],body.rightFoot]} width={5}/><Rail points={[[body.leftFoot[0]-12,body.leftFoot[1]+5],[body.leftFoot[0]+11,body.leftFoot[1]+5]]} width={6} color={palette.ink}/><Rail points={[[body.rightFoot[0]-12,body.rightFoot[1]+5],[body.rightFoot[0]+11,body.rightFoot[1]+5]]} width={6} color={palette.ink}/></G>;
    case 'rower': return <G><Rail points={[[64,184],[239,184]]} width={9}/><Rail points={[[83,187],[77,211],[66,211]]}/><Rail points={[[215,190],[223,213],[239,213]]}/><Circle cx={268} cy={173} r={24} fill={palette.pale} stroke={palette.metal} strokeWidth={5}/><Circle cx={268} cy={173} r={15} fill="none" stroke={palette.metal} strokeWidth={2}/><Rect x={body.hip[0]-18} y={body.hip[1]+8} width={37} height={11} rx={5} fill={palette.steel}/><Line x1={251} y1={161} x2={hand[0]} y2={hand[1]} stroke={palette.ink} strokeWidth={2}/><Rail points={[[224,173],[241,197]]} width={8} color={palette.steel}/></G>;
    case 'stairs': return <G><Path d="M 111 219 L 111 210 L 175 210 L 175 175 L 232 175 L 232 219 Z" fill={palette.metal}/><Rail points={[[119,208],[177,208],[177,171],[233,171]]} color={palette.steel} width={6}/><Rail points={[[233,213],[233,84],[203,80]]} width={5}/><Rect x={218} y={61} width={28} height={20} rx={4} fill={palette.steel}/></G>;
    case 'wall': return <G><Rect x={229} y={34} width={11} height={182} rx={5} fill={palette.metal}/>{[56,84,112,140,168,196].map(y=><Line key={y} x1={242} y1={y+8} x2={250} y2={y} stroke={palette.pale} strokeWidth={2}/>)}</G>;
    case 'hamstringWall': return <G><Rect x={179} y={73} width={10} height={112} rx={4} fill={palette.metal}/><Path d="M 189 76 L 226 54 L 226 163 L 189 186 Z" fill={palette.pale}/><Rect x={44} y={211} width={219} height={8} rx={4} fill={palette.warm}/></G>;
    case 'bandAnchor': return <G><Rect x={259} y={61} width={9} height={155} rx={4} fill={palette.metal}/><Circle cx={260} cy={106} r={5} fill={palette.ink}/><Rail points={[body.leftHand,[260,106],body.rightHand]} width={3} color={palette.green}/></G>;
    default: return null;
  }
}

function Dumbbell({at,vertical=false}:{at:Point;vertical?:boolean}) {
  const palette = useFigurePalette();
  return <G transform={`translate(${at[0]} ${at[1]}) rotate(${vertical?90:0})`}><Rect x={-12} y={-2} width={24} height={4} rx={2} fill={palette.ink}/><Rect x={-14} y={-9} width={7} height={18} rx={3} fill={palette.ink}/><Rect x={7} y={-9} width={7} height={18} rx={3} fill={palette.ink}/><Line x1={-10} x2={-10} y1={-5} y2={5} stroke={palette.steel} strokeWidth={1.5}/><Line x1={10} x2={10} y1={-5} y2={5} stroke={palette.steel} strokeWidth={1.5}/></G>;
}

function Load({definition,body,progress,exerciseId}:{definition:ExerciseMotion;body:MotionPose;progress:number;exerciseId:string}) {
  const palette = useFigurePalette();
  const hand=mid(body.leftHand,body.rightHand);
  if(definition.load==='dumbbells')return <G><Dumbbell at={body.leftHand} vertical={definition.grip==='neutral'}/><Dumbbell at={body.rightHand} vertical={definition.grip==='neutral'}/></G>;
  if(definition.load==='singleDumbbell')return <Dumbbell at={exerciseId==='dumbbell_single_arm_row'?body.rightHand:hand} vertical={exerciseId==='dumbbell_goblet_squat'}/>;
  if(definition.load==='barbell'||definition.load==='backBarbell') {
    const at=definition.load==='backBarbell'?add(body.shoulder,0,-3):hand;
    const half=definition.view==='front'?55:34;
    return <G><Rail points={[[at[0]-half-12,at[1]],[at[0]+half+12,at[1]]]} color={palette.ink} width={4}/>{[-half,half].map(offset=><G key={offset}><Rect x={at[0]+offset-4} y={at[1]-16} width={8} height={32} rx={3} fill={palette.ink}/><Rect x={at[0]+offset-8} y={at[1]-11} width={4} height={22} rx={2} fill={palette.steel}/></G>)}</G>;
  }
  if(definition.load==='kettlebell')return <G><Circle cx={hand[0]} cy={hand[1]+4} r={8} stroke={palette.ink} strokeWidth={4} fill="none"/><Path d={`M ${hand[0]-10} ${hand[1]+10} Q ${hand[0]-16} ${hand[1]+27} ${hand[0]} ${hand[1]+28} Q ${hand[0]+16} ${hand[1]+27} ${hand[0]+10} ${hand[1]+10} Z`} fill={palette.ink}/></G>;
  if(definition.load==='band')return <Path d={`M ${body.leftKnee[0]-5} ${body.leftKnee[1]-5} Q 165 ${body.leftKnee[1]+7} ${body.rightKnee[0]+5} ${body.rightKnee[1]-5} L ${body.rightKnee[0]+5} ${body.rightKnee[1]+3} Q 164 ${body.leftKnee[1]+14} ${body.leftKnee[0]-5} ${body.leftKnee[1]+3} Z`} fill={palette.green}/>;
  if(definition.load==='rope') {
    const arc=105*Math.cos(progress*2*Math.PI);
    return <G><Path d={`M ${body.leftHand[0]} ${body.leftHand[1]} C 36 ${body.leftHand[1]+arc}, 278 ${body.rightHand[1]+arc}, ${body.rightHand[0]} ${body.rightHand[1]}`} stroke={palette.green} strokeWidth={3} fill="none"/><Circle cx={body.leftHand[0]} cy={body.leftHand[1]} r={4} fill={palette.ink}/><Circle cx={body.rightHand[0]} cy={body.rightHand[1]} r={4} fill={palette.ink}/></G>;
  }
  return null;
}


/** A tapered contour gives limbs volume without adding skeletal/medical claims. */
function Limb({from,to,start=6,end=4,fill,highlight=false}:{from:Point;to:Point;start?:number;end?:number;fill:string;highlight?:boolean}) {
  const length=Math.max(1,Math.hypot(to[0]-from[0],to[1]-from[1]));
  const ux=(to[0]-from[0])/length,uy=(to[1]-from[1])/length,nx=-uy,ny=ux;
  const a=add(from,nx*start,ny*start),b=add(to,nx*end,ny*end);
  const c=add(to,-nx*end,-ny*end),d=add(from,-nx*start,-ny*start);
  return <G><Path d={`M ${a} L ${b} Q ${to[0]+ux*end*1.6} ${to[1]+uy*end*1.6} ${c} L ${d} Q ${from[0]-ux*start*1.6} ${from[1]-uy*start*1.6} ${a} Z`} fill={fill}/>{highlight&&<Path d={path([add(from,nx*start*0.55,ny*start*0.55),add(to,nx*end*0.55,ny*end*0.55)])} fill="none" stroke="#FFFFFF" strokeOpacity={0.19} strokeWidth={1.6} strokeLinecap="round"/>}</G>;
}

function Shoe({at,rear=false,calf=false}:{at:Point;rear?:boolean;calf?:boolean}) {
  const palette = useFigurePalette();
  const heel=add(at,-4,1),toe:Point=calf?[at[0]+10,212]:add(at,10,2);
  const angle=Math.atan2(toe[1]-heel[1],toe[0]-heel[0])*180/Math.PI;
  return <G transform={`translate(${heel[0]} ${heel[1]}) rotate(${angle})`}>
    <Path d="M -2 -4 Q 2 -7 6 -4 L 11 -2 Q 19 -2 19 3 L -3 3 Z" fill={rear?palette.back:palette.pale} stroke={palette.steel} strokeWidth={0.7}/>
    <Path d="M -3 3 L 19 3" stroke={rear?palette.steel:palette.ink} strokeWidth={2} strokeLinecap="round"/>
    <Path d="M 7 -3 L 5 0 M 11 -1 L 9 1" stroke={rear?palette.pale:palette.steel} strokeWidth={1.2}/>
  </G>;
}

function Person({body,front,exerciseId,progress}:{body:MotionPose;front:boolean;exerciseId:string;progress:number}) {
  const palette = useFigurePalette();
  const presenter = useExercisePresenter();
  const id = useId().replace(/:/g,'');
  const {shoulder:s,hip:h}=body;
  const length=Math.max(1,Math.hypot(s[0]-h[0],s[1]-h[1]));
  const ux=(s[0]-h[0])/length,uy=(s[1]-h[1])/length,px=-uy,py=ux;
  const across=(point:Point,width:number):Point=>add(point,px*width,py*width);
  const leftShoulder=across(s,front?-12:-4),rightShoulder=across(s,front?12:4);
  const leftHip=across(h,front?-8:-3),rightHip=across(h,front?8:3);
  const head=exerciseId==='glute_bridge'?add(s,-24,-3):add(s,ux*25,uy*25);
  const torsoLeft=across(s,-14),torsoRight=across(s,14),hipLeft=across(h,-11),hipRight=across(h,11);
  const waist=add(h,ux*17,uy*17),spineBend=exerciseId==='cat_cow'?8*Math.cos(progress*2*Math.PI):0;
  const shirt=`url(#${id}shirt)`,skin=`url(#${id}skin)`,pants=`url(#${id}pants)`;
  const headAngle=exerciseId==='glute_bridge'?-90:Math.atan2(uy,ux)*180/Math.PI+90;
  const prone=['push_up','knee_push_up','front_plank','bird_dog','cat_cow','child_pose','bear_crawl'].includes(exerciseId);
  return <G>
    <Defs>
      <LinearGradient id={`${id}shirt`} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor="#7D98A9"/><Stop offset="0.45" stopColor="#506C7F"/><Stop offset="1" stopColor="#293F50"/></LinearGradient>
      <LinearGradient id={`${id}skin`} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor="#E7C6AA"/><Stop offset="0.65" stopColor="#CCA183"/><Stop offset="1" stopColor="#A77E65"/></LinearGradient>
      <LinearGradient id={`${id}pants`} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor="#A79887"/><Stop offset="0.6" stopColor="#766D64"/><Stop offset="1" stopColor="#4C4945"/></LinearGradient>
    </Defs>
    <Limb from={leftHip} to={body.leftKnee} start={8} end={5.5} fill={palette.back}/>
    <Limb from={body.leftKnee} to={body.leftFoot} start={5.5} end={3.5} fill={palette.back}/>
    <Limb from={leftShoulder} to={body.leftElbow} start={6} end={4.8} fill={palette.back}/>
    <Limb from={body.leftElbow} to={body.leftHand} start={4.8} end={3.4} fill={palette.skinBack}/>
    <Circle cx={body.leftHand[0]} cy={body.leftHand[1]} r={4} fill={palette.skinBack}/>
    <Shoe at={body.leftFoot} rear calf={exerciseId==='standing_calf_raise'}/>
    <Path d={`M ${torsoLeft} Q ${waist[0]-px*(11+spineBend)} ${waist[1]-py*(11+spineBend)} ${hipLeft} Q ${h[0]-ux*9} ${h[1]-uy*9} ${hipRight} Q ${waist[0]+px*(10-spineBend)} ${waist[1]+py*(10-spineBend)} ${torsoRight} Q ${s[0]+ux*8} ${s[1]+uy*8} ${torsoLeft} Z`} fill={shirt}/>
    <Path d={path([across(add(s,-ux*11,-uy*11),-9),across(waist,-7),across(h,-8)])} fill="none" stroke={palette.back} strokeOpacity={0.34} strokeWidth={1.3} strokeLinecap="round"/>
    <Path d={path([hipLeft,across(add(h,ux*2,uy*2),0),hipRight])} fill="none" stroke={palette.ink} strokeOpacity={0.5} strokeWidth={4} strokeLinecap="round"/>
    <Limb from={rightHip} to={body.rightKnee} start={8.5} end={5.8} fill={pants} highlight/>
    <Limb from={body.rightKnee} to={body.rightFoot} start={5.8} end={3.7} fill={pants} highlight/>
    <Circle cx={body.rightKnee[0]} cy={body.rightKnee[1]} r={5.6} fill={pants}/>
    <Shoe at={body.rightFoot} calf={exerciseId==='standing_calf_raise'}/>
    <Limb from={rightShoulder} to={body.rightElbow} start={6.4} end={4.6} fill={shirt} highlight/>
    <Limb from={body.rightElbow} to={body.rightHand} start={4.7} end={3.5} fill={skin} highlight/>
    <Circle cx={body.rightHand[0]} cy={body.rightHand[1]} r={4.3} fill={skin}/>
    <Limb from={add(s,ux*3,uy*3)} to={add(head,-ux*8,-uy*8)} start={4.5} end={4.1} fill={skin}/>
    <G transform={`translate(${head[0]} ${head[1]}) rotate(${headAngle}) scale(${prone?-1:1} 1)`}>
      {presenter==='woman'&&<Path d="M -9 -9 Q -24 -15 -23 -2 Q -23 9 -18 14 Q -12 7 -14 -2 Z" fill="#35312E"/>}
      <Path d="M -10 -7 Q -9 -14 1 -13 Q 12 -12 12 -2 L 14 2 L 11 4 Q 10 12 2 12 L -7 7 Z" fill={skin}/>
      <Path d="M -10 3 Q -15 -4 -10 -12 Q -4 -17 5 -14 Q 13 -14 12 -7 Q 7 -10 2 -6 L -4 -5 L -5 3 Z" fill="#35312E"/>
      <Ellipse cx={-5} cy={3} rx={2.8} ry={3.5} fill={palette.skin}/>
      {!front&&<G><Circle cx={8} cy={0} r={1} fill={palette.ink}/><Path d="M 7 7 L 10 6" stroke="#AA7861" strokeWidth={0.8} strokeLinecap="round"/></G>}
    </G>
  </G>;
}

export function ExerciseMotionFigure({exerciseId,progress,height=220}:{exerciseId:string;progress:number;height?:number}) {
  const palette = useFigurePalette();
  const definition=getExerciseMotion(exerciseId),body=getExerciseMotionFrame(exerciseId,progress);
  if(!definition||!body)return null;
  const normalized=Number.isFinite(progress)?((progress%1)+1)%1:0;
  return <Svg width="100%" height={height} viewBox="0 0 320 240" focusable={false} pointerEvents="none">
    <Ellipse cx={160} cy={223} rx={106} ry={7} fill={palette.ink} opacity={0.06}/>
    <Line x1={36} y1={220} x2={284} y2={220} stroke={palette.metal} strokeOpacity={0.45} strokeWidth={1}/>
    <Apparatus definition={definition} body={body} progress={normalized} exerciseId={exerciseId}/>
    <Person body={body} front={definition.view==='front'} exerciseId={exerciseId} progress={normalized}/>
    <Load definition={definition} body={body} progress={normalized} exerciseId={exerciseId}/>
    {definition.kind==='hold'&&<G opacity={0.5+0.2*Math.sin(normalized*Math.PI*2)}><Circle cx={268} cy={53} r={10+4*Math.sin(normalized*Math.PI*2)} stroke={palette.green} strokeWidth={1.4} fill="none"/><Circle cx={268} cy={53} r={4.5} fill={palette.green}/></G>}
  </Svg>;
}
