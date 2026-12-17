import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { dailyRhythm } from '../lib/daily-rhythm';
import { choiceLabel, questions } from '../lib/onboarding-options';
import { useI18n } from '../lib/i18n';
import { typography, useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { MotionPressable } from './MotionPressable';

type Props = {
  rhythm: ReturnType<typeof dailyRhythm>; goal?: string | null;
  disabled: boolean; onPrimary: () => void; onSmallerStep?: () => void; onGoal?: () => void;
  /** An enclosing Today page already supplies the main heading. */
  hideTitle?: boolean;
};

/** One next step, backed by saved plan marks. Missing a day never removes earned progress. */
export function DailyRhythmHero({ rhythm, goal, disabled, onPrimary, onGoal, hideTitle = false }: Props) {
  const { t, language } = useI18n(); const ui = useThemeStyles(createStyles); const { colors } = useAppTheme();
  const goalText = goal?.trim() ? choiceLabel(questions.goal, goal, language) : null;
  const title = rhythm.next === 'resume' ? t('Find your\nrhythm again.', '回到\n你的节奏。') : rhythm.next === 'workout' ? t('A little stronger,\nat your pace.', '按你的节奏，\n一点点变强。') : rhythm.next === 'meal' ? t('Make time\nto nourish.', '好好吃饭，\n照顾自己。') : rhythm.next === 'review' ? t('Make room\nto rest.', '也留一点\n时间休息。') : t('A day that\nfits you.', '今天，\n按你的节奏。');
  const action = rhythm.next === 'resume' ? t('Continue workout', '继续训练') : rhythm.next === 'workout' ? t('Start today’s workout', '开始今天的训练') : rhythm.next === 'meal' ? t('Open next meal', '查看下一餐') : rhythm.next === 'review' ? t('Review my day', '回顾今天') : t('Plan today with coach', '和教练安排今天');
  const hint = rhythm.next === 'workout' ? t(`${rhythm.workout.length} ${rhythm.workout.length === 1 ? 'movement' : 'movements'} in your next session`, `下一次训练 · ${rhythm.workout.length} 个动作`) : rhythm.next === 'meal' ? rhythm.meal!.item.label : rhythm.next === 'resume' ? t('Your workout is ready to continue.', '继续上次的训练。') : rhythm.next === 'plan' ? t('Start with one small commitment.', '从一件做得到的小事开始。') : t('You’ve made space for yourself today.', '今天，你为自己留出了时间。');
  const visibleAction = rhythm.next === 'plan' ? t('Shape my day', '安排我的一天') : rhythm.next === 'workout' ? t('Begin session', '开始训练') : action;
  // Each segment is an equal share of today's prescribed items. Large plans use one
  // proportional track rather than compressing hundreds of marks into unreadable slivers.
  const segments = rhythm.total <= 12 ? rhythm.total : 1;
  return <View style={ui.hero}>
    <MotionPressable accessibilityRole="button" accessibilityLabel={goalText ? t(`Your goal: ${goalText}. Edit goal`, `你的目标：${goalText}。修改目标`) : t('Set your goal', '设定你的目标')} disabled={!onGoal} onPress={onGoal} style={ui.goal}>
      <View style={ui.goalDot}/><Text numberOfLines={1} style={ui.goalText}>{goalText ?? t('Set your focus', '设定你的方向')}</Text><Arrow color={colors.muted} diagonal/>
    </MotionPressable>
    <View style={ui.heading}>{!hideTitle && <Text accessibilityRole="header" style={ui.title}>{title}</Text>}<Text numberOfLines={2} style={ui.hint}>{hint}</Text></View>
    {rhythm.total > 0 && <View accessible accessibilityRole="progressbar" accessibilityLabel={t('Today’s plan completion', '今日计划完成度')} accessibilityValue={{ min: 0, max: rhythm.total, now: rhythm.done }} style={ui.progress}>
      <View style={ui.progressRow}><Text style={ui.progressLabel}>{t('Your daily rhythm', '今天的节奏')}</Text><Text style={ui.progressText}>{rhythm.done}<Text style={ui.progressTotal}> / {rhythm.total}</Text></Text></View>
      <View style={ui.rail}>{Array.from({ length: segments }, (_, index) => <View key={index} style={ui.track}><View style={[ui.fill, { width: `${segments === 1 ? rhythm.done / rhythm.total * 100 : index < rhythm.done ? 100 : 0}%` }]} /></View>)}</View>
    </View>}
    <MotionPressable accessibilityRole="button" accessibilityLabel={action} accessibilityState={{ disabled }} disabled={disabled} onPress={onPrimary} style={[ui.primary, disabled && ui.disabled]}><Text style={ui.primaryText}>{visibleAction}</Text><Arrow color={colors.onAccent}/></MotionPressable>
  </View>;
}

const createStyles = (colors: AppColors, target: number) => StyleSheet.create({
  hero: { paddingTop: 0, paddingBottom: 4, gap: 22 },
  goal: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: Math.max(44, target), maxWidth: '100%' },
  goalDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.accent }, goalText: { color: colors.muted, fontSize: 13, lineHeight: 20, flex: 1 },
  heading: { gap: 16, paddingBottom: 4 }, title: { color: colors.ink, fontFamily: typography.display, fontSize: 39, lineHeight: 46, letterSpacing: -1, fontWeight: '400' },
  hint: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  progress: { gap: 10 }, progressRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 14 },
  progressLabel: { color: colors.heroMuted, fontSize: 13, lineHeight: 20 }, progressText: { color: colors.onHero, fontSize: 22, lineHeight: 27, fontWeight: '500', fontVariant: ['tabular-nums'] }, progressTotal: { color: colors.heroMuted, fontSize: 14, fontWeight: '400' },
  rail: { flexDirection: 'row', gap: 5 }, track: { flex: 1, height: 3, borderRadius: 2, backgroundColor: colors.line, overflow: 'hidden' }, fill: { height: '100%', backgroundColor: colors.accent, borderRadius: 2 },
  primary: { minHeight: Math.max(54, target), borderRadius: 14, backgroundColor: colors.accent, paddingHorizontal: 20, paddingVertical: 15, flexDirection: 'row', alignItems: 'center', gap: 12 }, primaryText: { color: colors.onAccent, fontSize: 15, lineHeight: 21, fontWeight: '600', flex: 1 },
  smaller: { minHeight: target, marginTop: -18, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 }, smallerText: { color: colors.muted, fontSize: 13, lineHeight: 20 }, disabled: { opacity: 0.55 },
});

function Arrow({ color, diagonal = false }: { color: string; diagonal?: boolean }) {
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Svg width={18} height={18} viewBox="0 0 24 24" focusable={false}><Path d={diagonal ? 'M6 18 18 6M6 6h12v12' : 'M4 12h16m-6-6 6 6-6 6'} fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"/></Svg></View>;
}
