import React, { useId, useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { typography, useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { useI18n } from '../lib/i18n';
import { useAppleDesign } from '../lib/apple-design';
import { MotionPressable } from './MotionPressable';
import { NavigationSymbol } from './navigation/NavigationSymbol';
import { Button } from './ui';
import { FormMark } from './FormMark';

export type ConversationEntry = { id: string; text: string; updatedAt?: string };

/** Shared by the account conversation and the explicitly synthetic preview. */
export function CoachConversationHeader({ entries, onHistory, onAbout, onRefresh, onNew, onDelete, activeId, busy = false, status }: {
  entries: ConversationEntry[]; onHistory: (id: string) => void; onAbout: () => void;
  onRefresh: () => void; busy?: boolean; status?: string;
  onNew?: () => void; onDelete?: (id: string) => Promise<boolean>; activeId?: string;
}) {
  const { colors } = useAppTheme(); const ui = useThemeStyles(conversationStyles);
  const { t } = useI18n(); const { reducedMotion } = useAppleDesign();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null), [deleteBusy, setDeleteBusy] = useState(false), [deleteError, setDeleteError] = useState(false);
  return <>
    <View style={ui.header}>
      <View style={ui.utilitySlot}/>
      <View style={ui.identity}>
        <FormMark size={64} color={colors.ink}/>
        <View style={ui.namePlate}><Text accessibilityRole="header" style={ui.name}>ForMe</Text>{status ? <Text accessibilityLiveRegion="polite" style={ui.status}>{status}</Text> : null}</View>
      </View>
      <MotionPressable accessibilityRole="button" accessibilityLabel={t('Conversation history', '对话历史')} onPress={() => setHistoryOpen(true)} style={ui.historyControl}>
        <View style={ui.utility} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Svg width={23} height={23} viewBox="0 0 24 24" fill="none" focusable={false}><Path d="M3 10a9 9 0 1 1 2 8M3 4v6h6m3-4v6l4 2" stroke={colors.ink} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"/></Svg></View>
        <Text style={ui.utilityLabel}>{t('History', '历史')}</Text>
      </MotionPressable>
    </View>
    <Modal visible={historyOpen} transparent animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={() => setHistoryOpen(false)}>
      <View style={ui.modal}>
        <MotionPressable accessibilityRole="button" accessibilityLabel={t('Close conversation menu', '关闭对话菜单')} onPress={() => setHistoryOpen(false)} style={ui.scrim}/>
        <View accessibilityViewIsModal onAccessibilityEscape={() => setHistoryOpen(false)} style={ui.sheet}>
          <Text accessibilityRole="header" style={ui.sheetTitle}>{deleting ? t('Delete conversation?', '删除这段对话？') : t('Your conversations', '你的对话')}</Text>
          {deleting ? <>
            <Text style={ui.note}>{t('This permanently removes its messages and draft cards. Saved plans and workout records stay. Requests already used still count.', '将永久删除消息和草稿卡片。已保存的计划与训练记录保留，已使用的请求次数不变。')}</Text>
            {deleteError && <Text accessibilityLiveRegion="polite" style={[ui.note, { color: colors.error }]}>{t('Could not verify deletion. Try again.', '暂时无法确认删除结果，请重试。')}</Text>}
            <Button title={deleteBusy ? t('Deleting…', '正在删除…') : t('Delete conversation', '删除对话')} disabled={deleteBusy} onPress={() => { if (!onDelete) return; setDeleteBusy(true); setDeleteError(false); void onDelete(deleting).then(ok => { if (ok) setDeleting(null); else setDeleteError(true); }).catch(() => setDeleteError(true)).finally(() => setDeleteBusy(false)); }}/>
            <Button title={t('Keep conversation', '保留对话')} secondary disabled={deleteBusy} onPress={() => { setDeleting(null); setDeleteError(false); }}/>
          </> : <>
          {onNew && <Button title={t('New conversation', '新对话')} disabled={busy} onPress={() => { setHistoryOpen(false); onNew(); }}/>}
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 8 }}>
            {!entries.length && <Text style={ui.note}>{t('Your messages will appear here.', '你的消息会显示在这里。')}</Text>}
            {[...entries].reverse().map(entry => <View key={entry.id} style={[ui.historyRow, activeId === entry.id && { backgroundColor: colors.accentContainer }]}><MotionPressable accessibilityRole="button" disabled={busy} onPress={() => { setHistoryOpen(false); onHistory(entry.id); }} style={ui.historyOpen}><View style={{ flex: 1 }}><Text numberOfLines={2} style={ui.historyText}>{entry.text}</Text>{entry.updatedAt && <Text style={ui.utilityLabel}>{new Date(entry.updatedAt).toLocaleDateString()}</Text>}</View><NavigationSymbol name="chevronRight" color={colors.muted} size={18}/></MotionPressable>{onDelete && <MotionPressable accessibilityRole="button" accessibilityLabel={t('Delete conversation: ', '删除对话：') + entry.text} disabled={busy} onPress={() => { setDeleting(entry.id); setDeleteError(false); }} style={ui.deleteControl}><Svg width={20} height={20} viewBox="0 0 24 24" fill="none"><Path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6" stroke={colors.muted} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"/></Svg></MotionPressable>}</View>)}
          </ScrollView>
          <View style={{ gap: 8 }}>
            <Button title={t('About your coach', '了解你的教练')} secondary disabled={busy} onPress={() => { setHistoryOpen(false); onAbout(); }}/>
            <Button title={t('Refresh conversation', '刷新对话')} secondary disabled={busy} onPress={() => { setHistoryOpen(false); onRefresh(); }}/>
          </View>
          </>}
          {!deleting && <Button title={t('Close', '关闭')} secondary onPress={() => setHistoryOpen(false)}/>}
        </View>
      </View>
    </Modal>
  </>;
}

export function CoachWelcome({ onPlan, onAdjust, onPhoto, disabled = false }: { onPlan: () => void; onAdjust?: () => void; onPhoto?: () => void; disabled?: boolean }) {
  const { colors } = useAppTheme(); const ui = useThemeStyles(conversationStyles); const { t } = useI18n();
  return <View testID="coach-welcome" style={ui.welcome}>
    <View style={ui.lead}><Text accessibilityRole="header" style={ui.title}>{t('A little guidance.\nA plan that fits.', '一点引导。\n适合你的计划。')}</Text><Text style={ui.subtitle}>{t('Start wherever you are.', '从你现在的状态开始。')}</Text></View>
    <View style={ui.starters}>
      {([{ key: 'plan', title: t('Plan a workout', '安排一次训练'), action: onPlan }, { key: onPhoto ? 'photo' : 'adjust', title: onPhoto ? t('Ask about a photo', '问问这张照片') : t('Adjust my plan', '调整我的计划'), action: onPhoto ?? onAdjust }] as const).map(item => <MotionPressable key={item.key} accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={item.action} style={[ui.starter, disabled && { opacity: 0.65 }]}>
        <StarterArt kind={item.key}/><Text style={ui.starterText}>{item.title}</Text><View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={ui.starterArrow}><NavigationSymbol name="chevronRight" color={colors.accent} size={17}/></View>
      </MotionPressable>)}
    </View>
  </View>;
}

function StarterArt({ kind }: { kind: 'plan' | 'adjust' | 'photo' }) {
  const { colors, scheme } = useAppTheme(); const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Svg width={68} height={64} viewBox="0 0 76 64" fill="none">
    <Defs><LinearGradient id={id} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={colors.card}/><Stop offset="1" stopColor={colors.accentContainer}/></LinearGradient></Defs>
    <Ellipse cx="37" cy="57" rx="27" ry="4" fill={colors.shadow} opacity={0.1}/>
    {kind === 'photo' ? <><Rect x="14" y="18" width="48" height="34" rx="7" fill={`url(#${id})`} stroke={colors.accent} strokeWidth={2}/><Path d="m26 18 4-8h16l4 8" stroke={colors.accent} strokeWidth={2}/><Circle cx="38" cy="35" r="10" stroke={colors.accent} strokeWidth={2}/></> : kind === 'plan' ? <>
      <Rect x="12" y="16" width="38" height="38" rx="7" transform="rotate(-9 31 35)" fill={scheme === 'dark' ? colors.heroMuted : colors.hero}/>
      <Rect x="22" y="8" width="40" height="44" rx="7" fill={`url(#${id})`} stroke={colors.line}/>
      <Path d="M32 6v9m20-9v9" stroke={colors.heroMuted} strokeWidth="2" strokeLinecap="round"/>
      <Path d="M23 22h38" stroke={colors.line}/>
      <Rect x="29" y="29" width="4" height="4" rx="1" stroke={colors.action} strokeWidth="1.4"/>
      <Rect x="29" y="39" width="4" height="4" rx="1" stroke={colors.action} strokeWidth="1.4"/>
      <Path d="M39 31h14M39 41h10" stroke={colors.action} strokeWidth="1.7" strokeLinecap="round"/>
      <Circle cx="60" cy="49" r="9" fill={colors.accentContainer} stroke={colors.heroAccent} strokeWidth=".8"/>
      <Path d="M56 49h8m-4-4v8" stroke={colors.onAccentContainer} strokeWidth="1.7" strokeLinecap="round"/>
    </> : <><Rect x="15" y="8" width="39" height="45" rx="7" fill={`url(#${id})`} stroke={colors.line}/><Path d="M24 6v9m9-9v9m9-9v9" stroke={colors.heroMuted} strokeWidth="2" strokeLinecap="round"/><Path d="m22 26 3 3 5-6m-8 17 3 3 5-6M35 27h10M35 41h8" stroke={colors.action} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/><Path d="m46 48 15-25 5 3-15 25-7 4Z" fill={colors.accentContainer} stroke={colors.heroAccent}/></>}
  </Svg></View>;
}

export const conversationStyles = (colors: AppColors, target: number) => ({
  header: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 10, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', width: '100%', maxWidth: 840, alignSelf: 'center' },
  utility: { width: target, height: target, borderRadius: target / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, boxShadow: [{ offsetX: 0, offsetY: 3, blurRadius: 8, color: 'rgba(23,45,58,0.12)' }] },
  identity: { alignItems: 'center', gap: 5, flexShrink: 1, paddingHorizontal: 8 },
  utilitySlot: { width: target + 12, alignItems: 'center' },
  historyControl: { width: target + 12, alignItems: 'center', gap: 5 },
  utilityLabel: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  namePlate: { paddingHorizontal: 13, paddingVertical: 2, alignItems: 'center' },
  name: { color: colors.ink, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  status: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  welcome: { flexGrow: 1, justifyContent: 'center', paddingTop: 22, paddingBottom: 28, gap: 28 },
  lead: { gap: 8, alignItems: 'center' },
  title: { color: colors.ink, fontFamily: typography.display, fontWeight: '700', fontSize: 32, lineHeight: 40, letterSpacing: -0.6, textAlign: 'center' },
  subtitle: { color: colors.muted, fontSize: 16, lineHeight: 24, textAlign: 'center' },
  starters: { gap: 14 },
  starter: { minHeight: 104, paddingHorizontal: 18, paddingVertical: 16, gap: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 24, boxShadow: [{ offsetX: 0, offsetY: 9, blurRadius: 26, color: 'rgba(10,30,42,0.13)' }] },
  starterText: { flex: 1, minWidth: 0, color: colors.ink, fontFamily: typography.display, fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3 },
  starterArrow: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surfaceContainer, alignItems: 'center', justifyContent: 'center' },
  modal: { flex: 1, justifyContent: 'center', padding: 22 },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.scrim },
  sheet: { width: '100%', maxWidth: 540, maxHeight: '85%', alignSelf: 'center', borderRadius: 28, backgroundColor: colors.card, padding: 22, gap: 18 },
  sheetTitle: { color: colors.ink, fontFamily: typography.display, fontWeight: '700', fontSize: 27, lineHeight: 34 },
  note: { color: colors.muted, fontSize: 14, lineHeight: 22 },
  historyRow: { minHeight: target + 12, paddingHorizontal: 8, gap: 4, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceContainer, borderRadius: 16 },
  historyOpen: { flex: 1, minHeight: target + 12, paddingVertical: 10, paddingHorizontal: 6, gap: 8, flexDirection: 'row', alignItems: 'center' },
  deleteControl: { width: target, height: target, alignItems: 'center', justifyContent: 'center' },
  historyText: { flex: 1, color: colors.ink, fontSize: 15, lineHeight: 22 },
} as const);
