import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { ENERGY_OPTIONS, TRAINING_WISHES, checkInResponse, validEnergy, type TrainingWish, type WorkoutContext } from '../lib/today-deck';
import { useI18n } from '../lib/i18n';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { Button } from './ui';
import { MotionPressable as Pressable } from './MotionPressable';
import { NavigationSymbol } from './navigation/NavigationSymbol';
import { useAppleDesign } from '../lib/apple-design';

type Props = {
  /** From loadCheckInSummary: whether a check-in exists for the current UTC day, and its energy. */
  checkedInToday: boolean; todayEnergy: number | null;
  /** False while today's check-in state is loading; no question is offered until it is known. */
  ready?: boolean; busy?: boolean;
  /** Today acknowledges a confirmed save, then removes the optional question. */
  hideAfterSuccess?: boolean;
  /** Persistent Today entry. Expand the question without hiding a confirmed daily record. */
  compact?: boolean;
  /** Today's planned movement (daySummary count/minutes/unknownMinutes), used only for the local response line. */
  workout?: WorkoutContext;
  /** Calls the existing daily_check_in RPC. Resolve true on success so the card can collapse before the reload lands. */
  onCheckIn: (energy: number) => Promise<boolean> | boolean | void;
  /** Opens Coach with this message prefilled. The person still presses Send. */
  onAskCoach: (draft: string) => void;
  /** Read-only access to saved daily energy across months. */
  onHistory?: () => void;
};

/** One optional energy question; training wishes are available from a separate disclosure. */
export function CheckInCard({ checkedInToday, todayEnergy, ready = true, busy = false, hideAfterSuccess: hideRequested = false, compact = false, workout, onCheckIn, onAskCoach, onHistory }: Props) {
  const { t } = useI18n(); const ui = useThemeStyles(createStyles);
  const { styles: surfaces } = useAppTheme();
  const { reducedMotion } = useAppleDesign();
  const [energy, setEnergy] = useState<number | null>(null);
  const [wish, setWish] = useState<TrainingWish | null>(null);
  const [confirmed, setConfirmed] = useState<{ energy: number; wish: TrainingWish | null } | null>(null);
  const [editing, setEditing] = useState(false);
  const [sending, setSending] = useState(false);
  const [paceOpen, setPaceOpen] = useState(false);
  const [failure, setFailure] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [acknowledgement] = useState(() => new Animated.Value(0));
  const [visibility] = useState(() => new Animated.Value(1));
  const [expanded, setExpanded] = useState(false);
  const hideAfterSuccess = hideRequested && !compact;
  const mounted = useRef(true);
  const pending = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!confirmed || !hideAfterSuccess) return;
    AccessibilityInfo.announceForAccessibility('Check-in saved.');
    acknowledgement.setValue(reducedMotion ? 1 : 0); visibility.setValue(1);
    const animation = Animated.sequence([
      Animated.timing(acknowledgement, { toValue: 1, duration: reducedMotion ? 0 : 220, useNativeDriver: true }),
      Animated.delay(900),
      Animated.timing(visibility, { toValue: 0, duration: reducedMotion ? 0 : 180, useNativeDriver: true }),
    ]);
    animation.start(({ finished }) => { if (finished && mounted.current) setHidden(true); });
    return () => animation.stop();
  }, [acknowledgement, confirmed, hideAfterSuccess, reducedMotion, visibility]);
  const locked = busy || sending || !ready;
  const historyAction = onHistory && <Pressable accessibilityRole="button" accessibilityLabel={t('View check-in history', '查看签到历史')} disabled={sending} onPress={onHistory} style={ui.link}><Text style={ui.linkText}>{t('History', '历史')}</Text></Pressable>;
  if (hideAfterSuccess && (hidden || (checkedInToday && !confirmed && !sending))) return null;
  if (!ready) return <View style={[ui.collapsed, ui.loading, compact && surfaces.card]} accessibilityLabel={t('Loading today’s check-in', '正在读取今天的签到')}><View style={ui.grow}><Text style={ui.lineText}>{t('Daily check-in', '每日签到')}</Text><Text style={ui.muted}>{t('Loading…', '读取中…')}</Text></View>{historyAction}</View>;

  const done = (Boolean(confirmed) || (checkedInToday && !sending)) && !editing;
  if (done) {
    const shownEnergy = confirmed?.energy ?? todayEnergy;
    const energyLabel = ENERGY_OPTIONS.find(option => option.value === shownEnergy)?.label;
    const response = checkInResponse(shownEnergy, confirmed?.wish ?? null, workout);
    const ask = confirmed?.wish === 'lighter' ? t('Ask coach for a lighter version', '请教练起草轻松版') : confirmed?.wish === 'push' ? workout === null ? t('Ask coach for a short workout', '请教练建议简短训练') : t('Ask coach for one more round', '请教练多加一轮') : '';
    if (hideAfterSuccess) return <Animated.View style={[ui.saved, { opacity: visibility }]} accessibilityLiveRegion="polite"><Animated.View style={[ui.savedMark, { transform: [{ scale: acknowledgement.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) }] }]}><View style={ui.tickGlyph}/></Animated.View><View style={ui.grow}><Text style={ui.lineText}>{t('Check-in saved', '打卡已保存')}</Text><Text style={ui.muted}>{energyLabel ? t(...energyLabel) : t('Your energy is recorded.', '已记录你的精力。')}</Text></View></Animated.View>;
    return <View testID="daily-check-in-saved" style={compact ? [ui.card, surfaces.card] : ui.collapsed}>
      {compact && <View style={ui.header}><Text accessibilityRole="header" style={ui.title}>{t('Daily check-in', '每日签到')}</Text>{historyAction}</View>}
      <View style={ui.lineRow}>
        <View style={ui.tick} accessible={false} importantForAccessibility="no"><View style={ui.tickGlyph} /></View>
        <Text accessibilityLiveRegion="polite" style={[ui.lineText, ui.grow]}>{t('Checked in', '已签到')}{energyLabel ? ` · ${t(...energyLabel)}` : ''}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Update today’s check-in', '更新今天的签到')} disabled={locked} onPress={() => { setEnergy(validEnergy(shownEnergy) ? shownEnergy : null); setWish(confirmed?.wish ?? null); setEditing(true); }} style={ui.link}><Text style={ui.linkText}>{t('Update', '修改')}</Text></Pressable>
      </View>
      {response.draft && <Button title={ask} secondary disabled={busy} onPress={() => onAskCoach(t(...response.draft!))} />}
    </View>;
  }

  if (compact && !expanded && !editing) return <View testID="daily-check-in-entry" style={[ui.entry, surfaces.card]}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Open daily check-in', '打开每日签到')} accessibilityState={{ expanded: false, disabled: locked }} disabled={locked} onPress={() => setExpanded(true)} style={[ui.grow,{minHeight:46,justifyContent:'center'}]}><Text style={ui.title}>{t('Daily check-in', '每日签到')}</Text><Text style={ui.muted}>{t('How’s your energy today?', '今天精力如何？')}</Text></Pressable>
    {historyAction ?? <NavigationSymbol name="chevronRight" color={ui.linkText.color} size={20}/>}
  </View>;

  async function submit() {
    if (pending.current || locked || !validEnergy(energy)) return;
    pending.current = true;
    setSending(true); setFailure(false);
    try {
      const ok = await onCheckIn(energy);
      if (!mounted.current) return;
      if (ok === true) { setConfirmed({ energy, wish }); setEditing(false); }
      else setFailure(true);
    } catch { if (mounted.current) setFailure(true); }
    finally { pending.current = false; if (mounted.current) setSending(false); }
  }
  const updating = checkedInToday || Boolean(confirmed);
  return <View style={[ui.card, compact && surfaces.card]}>
    <View style={ui.header}><Text accessibilityRole="header" style={ui.title}>{compact ? t('Daily check-in', '每日签到') : t('How’s your energy?', '现在感觉怎么样？')}</Text>{compact && !editing && <Pressable accessibilityRole="button" accessibilityLabel={t('Close daily check-in', '收起每日签到')} disabled={sending} onPress={() => setExpanded(false)} style={ui.link}><NavigationSymbol name="minus" color={ui.linkText.color} size={18}/></Pressable>}</View>
    {compact && <Text style={ui.muted}>{t('How’s your energy today?', '今天精力如何？')}</Text>}
    {failure&&<Text accessibilityRole="alert" style={ui.failure}>{t('Check-in wasn’t saved. Your choice is kept; try again.', '打卡尚未保存。已保留你的选择，请重试。')}</Text>}
    <View style={ui.energyTrack} accessibilityRole="radiogroup" accessibilityLabel={t('Energy right now', '现在的精力')}>
      {ENERGY_OPTIONS.map(option => { const checked = energy === option.value; return <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={t(`${option.label[0]}, energy ${option.value} of 5`, `${option.label[1]}，精力 ${option.value}/5`)} accessibilityState={{ checked, disabled: locked }} disabled={locked} onPress={() => setEnergy(option.value)} style={[ui.energyOption, checked && ui.energyOptionSelected]}><Text style={[ui.energyNumber, checked && ui.energyNumberSelected]}>{option.value}</Text><Text numberOfLines={2} style={[ui.chipText, checked && ui.chipTextSelected]}>{t(...option.label)}</Text></Pressable>; })}
    </View>
    <View style={ui.actionRow}><View style={ui.grow}><Button title={sending ? t('Checking in…', '签到中…') : updating ? t('Update check-in', '更新签到') : t('Check in', '签到')} secondary disabled={locked || !validEnergy(energy)} onPress={() => void submit()} /></View>
    {!hideAfterSuccess&&<Pressable accessibilityRole="button" accessibilityLabel={t('Adjust today’s pace', '调整今天的节奏')} accessibilityState={{ expanded: paceOpen }} disabled={locked} onPress={() => setPaceOpen(value => !value)} style={ui.paceToggle}><Text style={ui.linkText}>{t('My pace', '调整节奏')}</Text><NavigationSymbol name={paceOpen ? 'minus' : 'plus'} color={ui.linkText.color} size={16}/></Pressable>}</View>
    {paceOpen && <View style={ui.options} accessibilityRole="radiogroup" accessibilityLabel={t('Today I want to train', '今天想怎么练')}>
      {TRAINING_WISHES.map(option => { const checked = wish === option.value; return <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={t(...option.label)} accessibilityState={{ checked, disabled: locked }} disabled={locked} onPress={() => setWish(checked ? null : option.value)} style={({ pressed }) => [ui.chip, checked && ui.chipSelected, pressed && ui.pressed]}><Text style={[ui.chipText, checked && ui.chipTextSelected]}>{t(...option.label)}</Text></Pressable>; })}
    </View>}
    {(paceOpen || updating) && <View style={ui.footRow}>
      {paceOpen && <Text style={[ui.muted, ui.grow]}>{t('Energy saves here. Coach drafts changes for your review.', '这里只保存精力，教练会起草调整供你确认。')}</Text>}
      {updating && <Pressable accessibilityRole="button" accessibilityLabel={t('Cancel', '取消')} disabled={sending} onPress={() => setEditing(false)} style={ui.link}><Text style={ui.linkText}>{t('Cancel', '取消')}</Text></Pressable>}
    </View>}
    {historyAction}
  </View>;
}

/** Header chips: gem balance and participation days. There is no streak; a missed day never resets anything. */
export function RewardsSummary({ coins, activeDays }: { coins: number | null; activeDays: number | null }) {
  const { t } = useI18n(); const { colors } = useAppTheme(); const ui = useThemeStyles(createStyles);
  return <View style={ui.rewards}>
    <View accessible accessibilityLabel={activeDays === null ? t('Active days this month are loading', '正在读取本月活跃天数') : t(`${activeDays} active ${activeDays === 1 ? 'day' : 'days'} this month`, `本月活跃 ${activeDays} 天`)} style={ui.pill}>
      <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.muted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Rect x={4} y={5} width={16} height={15} rx={3} /><Path d="M4 10h16M9 3v4M15 3v4M9 15l2 2 4-4" /></Svg>
      <Text numberOfLines={1} style={ui.pillText}>{activeDays === null ? '—' : t(`${activeDays} active ${activeDays === 1 ? 'day' : 'days'} this month`, `本月活跃 ${activeDays} 天`)}</Text>
    </View>
    <View accessible accessibilityLabel={coins === null ? t('Gems are loading', '正在读取宝石') : t(`${coins} gems`, `${coins} 颗宝石`)} style={ui.pill}>
      <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.muted} strokeWidth={2} strokeLinejoin="round"><Path d="M6 4h12l3 5-9 11L3 9z" /><Path d="M3 9h18M12 20 8.5 9 12 4l3.5 5z" /></Svg>
      <Text style={ui.pillText}>{coins === null ? '—' : coins}</Text>
    </View>
  </View>;
}

const createStyles = (colors: AppColors, target: number) => StyleSheet.create({
  card: { padding: 16, gap: 12, borderRadius: 16, backgroundColor: colors.card },
  entry: { minHeight: 78, padding: 16, gap: 12, borderRadius: 16, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center' },
  failure: { color: colors.error, fontSize: 13, lineHeight: 19 },
  saved: { minHeight: 84, padding: 16, borderRadius: 16, backgroundColor: colors.successSoft, flexDirection: 'row', alignItems: 'center', gap: 14 },
  savedMark: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 19, lineHeight: 26, fontWeight: '500', letterSpacing: -0.4, color: colors.ink },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  energyTrack: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 0, borderRadius: 12 },
  energyOption: { flex: 1, minWidth: target, minHeight: Math.max(64, target), paddingVertical: 8, paddingHorizontal: 2, justifyContent: 'center', alignItems: 'center', gap: 3, borderRadius: 12 },
  energyOptionSelected: { backgroundColor: colors.accentContainer }, energyNumberSelected: { color: colors.onAccentContainer },
  chip: { flex: 1, minWidth: 88, minHeight: target, borderRadius: 12, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 10 },
  chipSelected: { backgroundColor: colors.accentContainer }, pressed: { opacity: 0.7 },
  chipText: { fontSize: 13, lineHeight: 19, color: colors.muted, textAlign: 'center' }, chipTextSelected: { fontWeight: '500', color: colors.onAccentContainer }, energyNumber: { fontSize: 22, lineHeight: 28, fontWeight: '400', color: colors.ink, fontVariant: ['tabular-nums'] },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 20 }, paceToggle: { minHeight: target, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  footRow: { flexDirection: 'row', alignItems: 'center', gap: 10 }, grow: { flex: 1, minWidth: 0 },
  muted: { fontSize: 12, lineHeight: 19, color: colors.muted },
  collapsed: { paddingVertical: 8, gap: 8 }, loading: { minHeight: target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: target },
  tick: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' }, tickGlyph: { width: 6, height: 10, borderRightWidth: 2, borderBottomWidth: 2, borderColor: colors.success, transform: [{ rotate: '45deg' }], marginTop: -3 },
  lineText: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: colors.ink },
  link: { minHeight: target, minWidth: target, justifyContent: 'center', alignItems: 'flex-end' }, linkText: { fontSize: 13, lineHeight: 20, fontWeight: '500', color: colors.ink },
  rewards: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, paddingVertical: 7, paddingHorizontal: 4, maxWidth: '100%' },
  pillText: { fontSize: 13, lineHeight: 19, fontWeight: '500', color: colors.ink, flexShrink: 1, fontVariant: ['tabular-nums'] },
});
