import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, router, Tabs, usePathname } from 'expo-router';
import { useI18n } from '../../lib/i18n';
import { NavigationSymbol, type NavigationSymbolName } from './NavigationSymbol';
import { typography, useAppTheme, useThemeStyles, type AppColors } from '../../theme';
import { MotionPressable } from '../MotionPressable';
import { useAppleDesign } from '../../lib/apple-design';
import { FormeDock, formeTabs } from './FormeDock';

export const tabs = [
 {label:'Today',zh:'今天',href:'/today',icon:'today'}, {label:'Meals',zh:'饮食',href:'/meals',icon:'meals'},
 {label:'ForMe',zh:'ForMe',href:'/',icon:'chat'}, {label:'Train',zh:'训练',href:'/train',icon:'train'}, {label:'Me',zh:'我',href:'/me',icon:'person'},
] as const satisfies readonly {label:string;zh:string;href:'/'|'/today'|'/meals'|'/train'|'/me';icon:NavigationSymbolName}[];

/** Mobile keeps a thumb-level dock; a wide workspace gets a quiet, labelled rail. */
export default function TabLayout(){
 const {t}=useI18n(); const pathname=usePathname();
 const {reducedMotion}=useAppleDesign();
 const {colors,styles}=useAppTheme(); const shell=useThemeStyles(createShellStyles);
 const wide=useWindowDimensions().width>=960;
 const buttons=tabs.map(tab=>{const selected=pathname===tab.href;return <Link key={tab.href} href={tab.href} asChild>
  <MotionPressable accessibilityRole="tab" accessibilityLabel={t(tab.label,tab.zh)} accessibilityState={{selected}} aria-selected={selected}
   android_ripple={{color:colors.line,borderless:false}} style={StyleSheet.flatten([shell.tab,wide&&shell.railTab,selected&&(wide?shell.selectedRail:shell.selectedTab)])}>
   <View style={shell.symbol}><NavigationSymbol name={tab.icon} color={selected?colors.accent:colors.muted} size={22}/></View>
   <Text style={[shell.label,wide&&shell.railLabel,selected&&shell.selectedLabel]}>{t(tab.label,tab.zh)}</Text>
   {wide&&selected&&<View style={shell.currentDot}/>}
  </MotionPressable>
 </Link>;});
 return <SafeAreaView style={[styles.safe,wide&&shell.wideShell]}>
  {wide&&<View style={shell.rail}>
   <View accessibilityRole="tablist" style={shell.railNav}>{buttons}</View>
   <View style={{flex:1}}/>
   <Link href="/preferences" asChild><MotionPressable accessibilityRole="link" style={shell.settings}><Text style={shell.railLabel}>App &amp; account</Text></MotionPressable></Link>
  </View>}
  <View style={[shell.canvas,wide&&shell.wideCanvas]}><Tabs backBehavior="history" tabBar={()=>null} screenOptions={{headerShown:false,animation:reducedMotion?'none':'fade',sceneStyle:{backgroundColor:colors.paper}}}><Tabs.Screen name="today"/><Tabs.Screen name="meals"/><Tabs.Screen name="index"/><Tabs.Screen name="train"/><Tabs.Screen name="me"/></Tabs></View>
  {!wide&&<FormeDock active={pathname} onSelect={name => { const tab = formeTabs.find(value => value.name === name); if (tab) router.navigate(tab.href); }} />}
 </SafeAreaView>;
}
const createShellStyles=(colors:AppColors)=>StyleSheet.create({
 wideShell:{flexDirection:'row',backgroundColor:colors.soft},
 rail:{width:224,paddingHorizontal:18,paddingTop:32,paddingBottom:24,gap:36},
 brand:{flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:12},wordmark:{fontFamily:typography.display,fontSize:30,letterSpacing:-1.2,fontWeight:'400',color:colors.ink},
 railNav:{gap:6},canvas:{flex:1,minHeight:0,minWidth:0},wideCanvas:{margin:8,marginLeft:0,borderRadius:24,overflow:'hidden',backgroundColor:colors.paper},
 dock:{flexDirection:'row',alignItems:'stretch',paddingHorizontal:12,paddingTop:8,paddingBottom:8,backgroundColor:colors.paper,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:colors.line,gap:4},
 tab:{flex:1,minWidth:44,minHeight:56,alignItems:'center',justifyContent:'center',gap:3,borderRadius:16,padding:2},
 symbol:{width:44,height:30,alignItems:'center',justifyContent:'center'},
 railTab:{flex:0,flexDirection:'row',minHeight:50,justifyContent:'flex-start',gap:14,paddingHorizontal:14,borderRadius:12},
 selectedTab:{backgroundColor:'transparent'},selectedRail:{backgroundColor:colors.paper},
 label:{fontSize:11,lineHeight:16,fontWeight:'500',color:colors.muted},railLabel:{fontSize:14,lineHeight:20,color:colors.muted},selectedLabel:{color:colors.accent,fontWeight:'600'},
 currentDot:{width:5,height:5,borderRadius:3,backgroundColor:colors.accent,marginLeft:'auto'},
 settings:{minHeight:48,flexDirection:'row',alignItems:'center',gap:14,paddingHorizontal:14,borderRadius:12},
});
