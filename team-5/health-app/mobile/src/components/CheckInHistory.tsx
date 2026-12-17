import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useI18n } from '../lib/i18n';
import { checkInHistoryForMonth, checkInMonth, type CheckInHistoryRecord } from '../lib/check-in-history';
import { ENERGY_OPTIONS } from '../lib/today-deck';
import { typography, useAppTheme } from '../theme';
import { MotionPressable } from './MotionPressable';
import { NavigationSymbol } from './navigation/NavigationSymbol';
import { Button } from './ui';

type Props = {
  ownerKey: string;
  loadMonth?: (month: string) => Promise<CheckInHistoryRecord[]>;
  records?: readonly CheckInHistoryRecord[];
  preview?: boolean;
  onClose: () => void;
};

/** Shared history presentation; the public preview never supplies an account loader. */
export function CheckInHistory({ ownerKey, loadMonth, records = [], preview = false, onClose }: Props) {
  const { colors, styles } = useAppTheme(); const { t, locale } = useI18n();
  const [month, setMonth] = useState(checkInMonth);
  const [result, setResult] = useState<{ owner: string; month: string; retry: number; loader: Props['loadMonth']; rows: CheckInHistoryRecord[]; error: boolean } | null>(null);
  const [retry, setRetry] = useState(0);
  const currentMonth = checkInMonth();
  useEffect(() => {
    if (!loadMonth) return;
    let active = true;
    const scope = { owner: ownerKey, month, retry, loader: loadMonth };
    loadMonth(month).then(rows => { if (active) setResult({ ...scope, rows, error: false }); }).catch(() => { if (active) setResult({ ...scope, rows: [], error: true }); });
    return () => { active = false; };
  }, [ownerKey, loadMonth, month, retry]);
  const current = result?.owner === ownerKey && result.month === month && result.retry === retry && result.loader === loadMonth ? result : null;
  const pending = Boolean(loadMonth) && !current, error = Boolean(loadMonth && current?.error);
  const rows = checkInHistoryForMonth(loadMonth ? current?.rows ?? [] : records, month);
  const label = new Date(`${month}-01T12:00:00Z`).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  function move(offset: number) {
    const [year, value] = month.split('-').map(Number);
    const next = new Date(Date.UTC(year, value - 1 + offset, 1)).toISOString().slice(0, 7);
    if (next >= '1900-01' && next <= currentMonth) setMonth(next);
  }
  return <View testID="check-in-history" style={{ flex: 1, padding: 22, gap: 18, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Text accessibilityRole="header" style={{ flex: 1, fontFamily: typography.display, color: colors.ink, fontWeight: '700', fontSize: 30, lineHeight: 36 }}>{t('Check-in history', '签到历史')}</Text><MotionPressable accessibilityRole="button" accessibilityLabel={t('Close check-in history', '关闭签到历史')} onPress={onClose} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Svg width={21} height={21} viewBox="0 0 24 24" fill="none" focusable={false}><Path d="m6 6 12 12M6 18 18 6" stroke={colors.ink} strokeWidth={1.6} strokeLinecap="round"/></Svg></MotionPressable></View>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <MotionPressable accessibilityRole="button" accessibilityLabel={t('Previous check-in month', '上个月的签到')} disabled={month <= '1900-01'} onPress={() => move(-1)} style={{ minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center', opacity: month <= '1900-01' ? .35 : 1 }}><NavigationSymbol name="chevronLeft" color={colors.ink} size={21}/></MotionPressable>
      <Text accessibilityLiveRegion="polite" style={[styles.label, { flex: 1, textAlign: 'center' }]}>{label}</Text>
      <MotionPressable accessibilityRole="button" accessibilityLabel={t('Next check-in month', '下个月的签到')} accessibilityState={{ disabled: month >= currentMonth }} disabled={month >= currentMonth} onPress={() => move(1)} style={{ minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center', opacity: month >= currentMonth ? .35 : 1 }}><NavigationSymbol name="chevronRight" color={colors.ink} size={21}/></MotionPressable>
    </View>
    <Text style={styles.footnote}>{preview ? t('Sample records · this preview only.', '示例记录 · 仅保存在本次预览。') : t('Your saved daily energy.', '已保存的每日精力。')} {t('Dates use UTC.', '日期按 UTC 记录。')}</Text>
    {pending ? <View style={{ gap: 12, paddingVertical: 30, alignItems: 'center' }}><ActivityIndicator color={colors.accent}/><Text accessibilityLiveRegion="polite" style={styles.body}>{t('Loading check-ins…', '正在读取签到…')}</Text></View> : error ? <View style={{ gap: 14 }}><Text accessibilityRole="alert" style={styles.body}>{t('Check-in history could not load.', '暂时无法读取签到历史。')}</Text><Button secondary title={t('Retry history', '重试读取历史')} onPress={() => setRetry(value => value + 1)}/></View> : <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
      {!rows.length ? <View style={{ paddingVertical: 24, gap: 8 }}><Text style={styles.title}>{t('No check-ins this month', '本月还没有签到')}</Text><Text style={styles.body}>{t('Saved check-ins will appear here. You can browse earlier months.', '保存后的签到会显示在这里，也可以查看更早的月份。')}</Text></View> : rows.map(row => {
        const energy = ENERGY_OPTIONS.find(option => option.value === row.energy)!;
        const date = new Date(`${row.day}T12:00:00Z`).toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
        return <View key={row.day} accessible accessibilityLabel={`${date}. ${t(...energy.label)}. ${row.energy} / 5`} style={{ paddingVertical: 18, borderBottomWidth: 1, borderColor: colors.line, gap: 10 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}><Text style={[styles.label, { flex: 1, minWidth: 100 }]}>{date}</Text><Text style={[styles.body, { flexShrink: 1 }]}>{t(...energy.label)} · {row.energy}/5</Text></View>
          <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 5 }}>{[1, 2, 3, 4, 5].map(value => <View key={value} style={{ flex: 1, height: 7, borderRadius: 4, backgroundColor: value <= row.energy ? colors.accent : colors.line }}/>)}</View>
        </View>;
      })}
    </ScrollView>}
  </View>;
}
