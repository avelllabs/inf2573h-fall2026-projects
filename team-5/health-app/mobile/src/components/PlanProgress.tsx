import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import type { Plan } from '../lib/api';
import type { PlanProgress } from '../lib/wellness';
import { localDate, parseLocalDate, summarizePlan } from '../lib/journal-data';
import { useI18n } from '../lib/i18n';
import { Button, Field } from './ui';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';

type Status = PlanProgress['status'];
type Props = { plan: Plan; rows: PlanProgress[]; busy?: boolean; compact?: boolean;
  onSave?: (input: { plan_id: string; plan_version: number; item_index: number; status: Status; local_date: string }) => Promise<boolean>;
  onClear?: (input: { plan_id: string; plan_version: number; item_index: number }) => Promise<boolean> };
export function PlanProgressView({ plan, rows, busy = false, compact = false, onSave, onClear }: Props) {
 const { styles } = useAppTheme();
 const ui = useThemeStyles(createUiStyles);

  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const summary = summarizePlan(plan, rows);
  return <View style={ui.container}>
    <View style={styles.row}><Text style={styles.label}>{t('Plan progress', '计划完成度')}</Text><Text style={styles.label}>{summary.total ? `${summary.done} / ${summary.total}` : t('Text plan', '文字计划')}</Text></View>
    {summary.total ? <>
      <View accessibilityRole="progressbar" accessibilityLabel={t('Completed plan items', '已完成的计划项目')} accessibilityValue={{ min: 0, max: summary.total, now: summary.done }} style={ui.track}><View style={[ui.fill, { width: `${summary.percent ?? 0}%` }]} /></View>
      <Text style={styles.footnote}>{t(`${summary.done} done · ${summary.partial} partial · ${summary.skipped} skipped · ${summary.unmarked} unmarked`, `${summary.done} 项完成 · ${summary.partial} 项部分完成 · ${summary.skipped} 项跳过 · ${summary.unmarked} 项未记录`)}</Text>
      {!compact && <>
        <Text style={styles.footnote}>{t('Your marks for this version. Partial work counts as participation; only Done enters the completed total. No dates or matches are assumed from other logs.', '这是你为当前版本手动记录的进度。部分完成也值得肯定；完成数仅计入“已完成”。不会从其他记录自动推算日期或完成状态。')}</Text>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={ui.expand}><Text style={ui.link}>{expanded ? t('Hide item check-in −', '收起项目记录 −') : t('Record plan progress +', '记录计划进度 +')}</Text></Pressable>
        {expanded && plan.structured_payload?.items.map((item, index) => <ProgressItem key={`${plan.id}-${plan.version}-${index}-${summary.byItem.get(index)?.updated_at ?? ''}`} plan={plan} index={index} item={item} row={summary.byItem.get(index)} busy={busy} onSave={onSave} onClear={onClear} />)}
      </>}
    </> : <Text style={styles.footnote}>{t('This free-text plan has no checklist, so a completion percentage is not calculated. Record meals and movement from Today, or ask ForMe for a structured plan.', '这份文字计划没有项目清单，因此不计算完成百分比。你可以从今天页记录饮食和运动，或请 ForMe 生成结构化计划。')}</Text>}
  </View>;
}
function ProgressItem({ plan, index, item, row, busy, onSave, onClear }: { plan: Plan; index: number; item: NonNullable<Plan['structured_payload']>['items'][number]; row?: PlanProgress; busy: boolean; onSave: Props['onSave']; onClear: Props['onClear'] }) {
 const { colors, styles } = useAppTheme();
 const ui = useThemeStyles(createUiStyles);

  const { t, locale } = useI18n();
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<Status>(row?.status ?? 'done');
  const [date, setDate] = useState(row?.local_date ?? localDate());
  const labels: Record<Status, string> = { done: t('Done', '已完成'), partial: t('Partial', '部分完成'), skipped: t('Skipped', '已跳过') };
  const validDate = Boolean(parseLocalDate(date)) && date <= localDate();
  return <View style={ui.item}>
    <Text style={styles.footnote}>{item.day}</Text><Text style={styles.label}>{item.label}</Text>
    <Text style={styles.footnote}>{row ? `${labels[row.status]} · ${parseLocalDate(row.local_date)?.toLocaleDateString(locale) ?? row.local_date}` : t('No progress recorded yet', '尚未记录进度')}</Text>
    {editing ? <>
      <View style={styles.row}>{(['done', 'partial', 'skipped'] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: status === value, disabled: busy }} disabled={busy} onPress={() => setStatus(value)} style={[ui.choice, status === value && ui.selected]}><Text style={[styles.label, status === value && { color: colors.accent }]}>{labels[value]}</Text></Pressable>)}</View>
      <Field label={t('Actual date (YYYY-MM-DD)', '实际日期（YYYY-MM-DD）')} value={date} onChangeText={setDate} disabled={busy} />
      {!validDate && <Text style={styles.footnote}>{t('Use today or a valid past date.', '请填写今天或过去的有效日期。')}</Text>}
      <View style={styles.row}><Button title={t('Save status', '保存状态')} disabled={busy || !validDate || !onSave} onPress={() => void onSave?.({ plan_id: plan.id, plan_version: plan.version, item_index: index, status, local_date: date }).then(saved => { if (saved) setEditing(false); })} /><Button title={t('Cancel', '取消')} secondary disabled={busy} onPress={() => setEditing(false)} /></View>
      {row && onClear && <Button title={t('Clear this status', '清除此状态')} secondary disabled={busy} onPress={() => void onClear({ plan_id: plan.id, plan_version: plan.version, item_index: index }).then(saved => { if (saved) setEditing(false); })} />}
    </> : <Pressable accessibilityRole="button" disabled={busy} onPress={() => { setStatus(row?.status ?? 'done'); setDate(row?.local_date ?? localDate()); setEditing(true); }} style={ui.expand}><Text style={ui.link}>{row ? t('Change status', '修改状态') : t('Record status', '记录状态')}</Text></Pressable>}
  </View>;
}
const createUiStyles = (colors: AppColors, target: number) => StyleSheet.create({
  container: { gap: 10, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.line },
  track: { height: 7, backgroundColor: colors.soft, borderRadius: 8, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.accent, borderRadius: 8 },
  expand: { alignSelf: 'flex-start', minHeight: target, justifyContent: 'center' },
  link: { fontSize: 14, fontWeight: '600', color: colors.accent },
  item: { gap: 8, paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.line },
  choice: { minHeight: target, flexGrow: 1, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.line, alignItems: 'center' },
  selected: { backgroundColor: colors.soft, borderColor: colors.accent },
});
