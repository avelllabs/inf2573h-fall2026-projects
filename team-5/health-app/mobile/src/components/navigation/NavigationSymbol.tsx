import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type NavigationSymbolName = 'chat' | 'today' | 'plans' | 'journal' | 'person' | 'meals' | 'train' | 'arrowUpRight' | 'chevronRight' | 'chevronLeft' | 'plus' | 'minus' | 'bell' | 'more' | 'replay';
/** Original web-preview glyphs. The actual iOS tab bar uses system SF Symbols. */
export function NavigationSymbol({ name, color, size = 23 }: { name: NavigationSymbolName; color: string; size?: number }) {
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" focusable={false}>
      {name === 'chat' && <Path d="M20.5 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-2.8-.3-4-1L3 20.5l1.5-4.8A8.5 8.5 0 1 1 20.5 11.5Z"/>}
      {name === 'today' && <><Rect x={3.5} y={5} width={17} height={16} rx={3}/><Path d="M8 3v4m8-4v4M3.5 11h17m-12 4h1m5 0h1m-7 3h1"/></>}
      {name === 'plans' && <><Rect x={3.5} y={5} width={17} height={16} rx={3} /><Path d="M 7.5 3v4M 16.5 3v4M 3.5 10h17M 7.5 14h3M 13.5 14h3M 7.5 17.5h3" /></>}
      {name === 'journal' && <><Path d="M 5.5 3.5h13v17h-13a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2ZM 7 3.5v17M 10.5 8h4.5M 10.5 11.5h4.5M 10.5 15h3" /></>}
      {name === 'person' && <><Circle cx={12} cy={6.5} r={3.2} /><Path d="M4.8 22v-2.2a7.2 7.2 0 0 1 14.4 0V22" /></>}
      {name === 'meals' && <><Path d="M3 10h18c0 6.7-3.2 11-9 11S3 16.7 3 10Z" /><Path d="m9 2-1 4m6-4-1 4" /></>}
      {name === 'train' && <><Path d="M6.5 6.5v11m11-11v11M3.5 9v6m17-6v6M6.5 12h11M8.5 5v14m7-14v14" /></>}
      {name === 'arrowUpRight' && <Path d="M6 18 18 6M6 6h12v12"/>}
      {name === 'chevronRight' && <Path d="m9 5 7 7-7 7"/>}
      {name === 'chevronLeft' && <Path d="m15 5-7 7 7 7"/>}
      {(name === 'plus' || name === 'minus') && <Path d={name === 'plus' ? 'M5 12h14M12 5v14' : 'M5 12h14'}/>}
      {name === 'bell' && <><Path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5l-2 3Zm5 3a2 2 0 0 0 4 0"/></>}
      {name === 'more' && <>{[5,12,19].map(cx=><Circle key={cx} cx={cx} cy={12} r={1} fill={color}/>)}</>}
      {name === 'replay' && <Path d="M4 10a8 8 0 1 1 2 8M4 4v6h6"/>}
    </Svg>
  </View>;
}
