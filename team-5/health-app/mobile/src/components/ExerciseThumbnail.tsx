import React from 'react';
import { Image, View } from 'react-native';
import { useExercisePresenter, type Presenter } from '../lib/exercise-presenter';
import { exerciseAtlasFrame, exerciseImageCell } from '../lib/exercise-images';
import { useAppTheme } from '../theme';
import { NavigationSymbol } from './navigation/NavigationSymbol';

// Preserve existing consumers while the context itself stays outside components.
export { PresenterContext, useExercisePresenter, type Presenter } from '../lib/exercise-presenter';
const portraits = { woman: require('../../assets/forme/presenter-woman.png'), man: require('../../assets/forme/presenter-man.png') };
const atlases = {
 woman: { 1: require('../../assets/forme/exercises-woman-01.png'), 2: require('../../assets/forme/exercises-woman-02.png'), 3: require('../../assets/forme/exercises-woman-03.png'), 4: require('../../assets/forme/exercises-woman-04.png') },
 man: { 1: require('../../assets/forme/exercises-man-01.png'), 2: require('../../assets/forme/exercises-man-02.png'), 3: require('../../assets/forme/exercises-man-03.png'), 4: require('../../assets/forme/exercises-man-04.png') },
};
const legacyCells: Record<string,number> = { floor_press: 2, presenter: 5 };
/** Studio-photo availability only: the motion player uses this for its Studio tab. */
export const hasExerciseThumbnail = (id:string) => Boolean(exerciseImageCell(id)) || Object.hasOwn(legacyCells,id);
/** Every released exercise has both presenter stills. Unknown IDs stay neutral. */
export function ExerciseThumbnail({exerciseId,width=80,height=80,presenter}:{exerciseId:string;width?:number;height?:number;presenter?:Presenter}) {
 const {colors}=useAppTheme(); const saved=useExercisePresenter();
 const choice=presenter??saved; const cell=exerciseImageCell(exerciseId);
 const legacy=Object.hasOwn(legacyCells,exerciseId)?legacyCells[exerciseId]:undefined;
 const side=Math.min(width,height);
 const frame=cell?exerciseAtlasFrame(side,cell.row,cell.column,choice,cell.atlas):null;
 return <View accessible accessibilityRole="image" accessibilityLabel={cell||legacy!==undefined?`${choice==='man'?'Man':'Woman'} · illustrative ${exerciseId==='presenter'?'presenter':exerciseId.replace(/_/g,' ')} still`:'Movement preview unavailable'} style={{width,height,overflow:'hidden',borderRadius:16,backgroundColor:colors.soft,alignItems:'center',justifyContent:'center'}}>
  {cell&&frame?<View style={{width:frame.clipWidth,height:frame.clipHeight,overflow:'hidden'}}><Image accessible={false} source={atlases[choice][cell.atlas]} resizeMode="stretch" fadeDuration={0} style={{position:'absolute',...frame.image}}/></View>:legacy!==undefined?<View style={{width:side,height:side,overflow:'hidden'}}><Image accessible={false} source={portraits[choice]} resizeMode="stretch" fadeDuration={0} style={{position:'absolute',width:side*2,height:side*3,left:-(legacy%2)*side,top:-Math.floor(legacy/2)*side}}/></View>:<NavigationSymbol name="train" size={28} color={colors.muted}/>}
 </View>;
}
