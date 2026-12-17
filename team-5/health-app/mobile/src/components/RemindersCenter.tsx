import React from 'react';
import { Text, View } from 'react-native';
import { useAppTheme } from '../theme';
import { useI18n } from '../lib/i18n';
import { MotionPressable } from './MotionPressable';
import { NavigationSymbol } from './navigation/NavigationSymbol';
import { ReminderPreferences } from './ReminderPreferences';

/** A destination for reminder actions and saved notification preferences, not an invented inbox. */
export function RemindersCenter({ preview = false, checkedIn, onToday, onTrain }: {
  preview?: boolean; checkedIn?: boolean; onToday: () => void; onTrain: () => void;
}) {
  const { colors, styles } = useAppTheme(); const { t } = useI18n();
  return <View testID="reminders-center" style={{ gap: 24 }}>
    <View style={{ gap: 8 }}><Text accessibilityRole="header" style={styles.heroTitle}>{t('Reminders', '提醒')}</Text><Text style={styles.body}>{t('Small nudges, on your terms.', '按你的节奏，温柔提醒。')}</Text></View>
    <View style={{ backgroundColor: colors.card, borderRadius: 16, paddingHorizontal: 16 }}>
      {[{ title: t('Daily check-in', '每日签到'), label: t('Open daily check-in', '打开每日签到'), description: checkedIn ? t('Recorded · Review your energy', '已记录 · 查看你的精力') : t('Take a moment for yourself', '花一点时间，关照自己'), icon: 'today' as const, action: onToday }, { title: t('Training plans', '训练计划'), label: t('Open training plans', '打开训练计划'), description: t('See your next session', '查看下一次训练'), icon: 'train' as const, action: onTrain }].map((item, index) => <MotionPressable key={item.title} accessibilityRole="button" accessibilityLabel={item.label} onPress={item.action} style={{ minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: index ? 1 : 0, borderColor: colors.line }}>
        <NavigationSymbol name={item.icon} size={23} color={colors.ink}/><View style={{ flex: 1, minWidth: 0, gap: 4 }}><Text style={styles.label}>{item.title}</Text><Text style={styles.footnote}>{item.description}</Text></View><NavigationSymbol name="chevronRight" size={18} color={colors.muted}/>
      </MotionPressable>)}
    </View>
    <View style={{ gap: 14 }}><Text accessibilityRole="header" style={styles.title}>{t('Notification settings', '通知设置')}</Text>
      {preview ? <View style={{ gap: 8 }}><Text style={styles.body}>{t('Choose daily check-in and training reminders in the iPhone or Android app.', '在 iPhone 或 Android 应用中设置每日签到和训练提醒。')}</Text><Text style={styles.footnote}>{t('This sample preview does not schedule or deliver notifications. Reminders stay off until you turn them on.', '此示例预览不会安排或发送通知。提醒默认关闭，由你主动开启。')}</Text></View> : <ReminderPreferences/>}
    </View>
  </View>;
}
