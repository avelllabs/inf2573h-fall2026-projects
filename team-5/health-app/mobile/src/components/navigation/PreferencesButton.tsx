import React from 'react';
import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import { useI18n } from '../../lib/i18n';
import { useAppleDesign } from '../../lib/apple-design';
import { useAppTheme } from '../../theme';
import { LiquidGlassSurface } from '../LiquidGlassSurface';
import { NavigationSymbol } from './NavigationSymbol';
import { MotionPressable } from '../MotionPressable';

/** Fits the page's own heading; there is no additional brand/title bar. */
export function PreferencesButton() {
 const {t}=useI18n(); const {colors}=useAppTheme(); const {isAppleDesign}=useAppleDesign();
 const size=isAppleDesign?44:48;
 const button=<MotionPressable accessibilityRole="button" accessibilityLabel={t('Preferences','偏好设置')} onPress={()=>router.navigate('/preferences')} android_ripple={{color:colors.line,borderless:true}} style={{width:size,minHeight:size,borderRadius:size/2,alignItems:'center',justifyContent:'center'}}><NavigationSymbol name="person" size={21} color={colors.ink}/></MotionPressable>;
 return Platform.OS==='ios'?<LiquidGlassSurface isInteractive style={{borderRadius:24}}>{button}</LiquidGlassSurface>:<View style={{borderRadius:24,backgroundColor:colors.soft,overflow:'hidden'}}>{button}</View>;
}
