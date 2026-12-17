import React, { useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { MotionPressable as Pressable } from './MotionPressable';
import { typography, useAppTheme } from '../theme';

/** Media and its information share one surface. The caller owns truthful labels and image matching. */
export function PlanMediaCard({ title, subtitle, label, media, actionLabel = 'View details', onPress, disabled = false, interactiveMedia = false }: {
  title: string; subtitle?: string; label?: string; media: React.ReactNode; actionLabel?: string; onPress: () => void; disabled?: boolean; interactiveMedia?: boolean;
}) {
  const { colors, scheme, styles } = useAppTheme();
  const gradientId = useId().replace(/:/g, '');
  const cardStyle=[ui.card,{backgroundColor:colors.card,shadowColor:colors.shadow,shadowOpacity:scheme==='dark'?0.24:0.13,shadowOffset:{width:0,height:10},shadowRadius:24,elevation:3}];
  const content=<View style={ui.clip}>
      <View style={ui.media} accessibilityElementsHidden={!interactiveMedia} importantForAccessibility={interactiveMedia?'auto':'no-hide-descendants'}>{media}
        <Svg pointerEvents="none" width="100%" height={72} style={ui.fade}>
          <Defs><LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={colors.card} stopOpacity={0} /><Stop offset="1" stopColor={colors.card} stopOpacity={1} /></LinearGradient></Defs>
          <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
        </Svg>
      </View>
      <View style={[ui.copy, { backgroundColor: colors.card }]}>
        {label && <Text style={[ui.label, { color: colors.muted }]}>{label}</Text>}
        <Text style={[ui.title, { color: colors.ink, fontWeight:interactiveMedia?'700':'400' }]}>{title}</Text>
        {interactiveMedia ? <>
         {subtitle&&<Text style={[ui.subtitle,{color:colors.muted,marginTop:3}]}>{subtitle}</Text>}
         <Pressable accessibilityRole="button" accessibilityLabel={actionLabel} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[styles.button,{marginTop:12,minHeight:52,paddingVertical:13,paddingHorizontal:18,flexDirection:'row',gap:10,opacity:disabled?0.55:1}]}><Text style={{fontSize:15,lineHeight:22,fontWeight:'600',color:colors.onAction,flexShrink:1}}>{actionLabel}</Text><Svg width={19} height={19} viewBox="0 0 24 24" fill="none" focusable={false}><Path d="M4 12h15m-5-5 5 5-5 5" stroke={colors.onAction} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"/></Svg></Pressable>
        </> :
        <View style={ui.bottom}>
          {subtitle ? <Text style={[ui.subtitle, { color: colors.muted }]}>{subtitle}</Text> : <View style={{ flex: 1 }} />}
          <View style={ui.action}><Text style={[ui.actionText, { color: colors.accent }]}>{actionLabel}</Text><Svg width={19} height={19} viewBox="0 0 24 24" fill="none" focusable={false}><Path d="M4 12h15m-5-5 5 5-5 5" stroke={colors.accent} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" /></Svg></View>
        </View>}
      </View>
    </View>;
  return interactiveMedia?<View style={cardStyle}>{content}</View>:<Pressable accessibilityRole="button" accessibilityLabel={[label,title,subtitle,actionLabel].filter(Boolean).join(', ')} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[cardStyle,{opacity:disabled?0.55:1}]}>{content}</Pressable>;
}
const ui = StyleSheet.create({
  card: { borderRadius: 24 }, clip: { borderRadius: 24, overflow: 'hidden' }, media: { position: 'relative' }, fade: { position: 'absolute', bottom: -1, left: 0 },
  copy: { paddingHorizontal: 20, paddingTop: 1, paddingBottom: 20, gap: 5 }, label: { fontSize: 13, lineHeight: 19 },
  title: { fontFamily: typography.display, fontSize: 28, lineHeight: 35, fontWeight: '400', letterSpacing: -0.6 },
  bottom: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 4 },
  subtitle: { flex: 1, minWidth: 100, fontSize: 13, lineHeight: 19 }, action: { flexDirection: 'row', gap: 7, alignItems: 'center', minHeight: 24 }, actionText: { fontSize: 13, lineHeight: 19 },
});
