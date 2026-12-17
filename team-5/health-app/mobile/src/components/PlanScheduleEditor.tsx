import React, { useState } from 'react';
import { Text, View } from 'react-native';
import type { Plan } from '../lib/api';
import { localDate, parseLocalDate } from '../lib/journal-data';
import { scheduledItems, suggestedDates, type ItemSchedule } from '../lib/plan-dashboard';
import { useI18n } from '../lib/i18n';
import { Button, Card, Field } from './ui';
import { useAppTheme } from '../theme';

export function PlanScheduleEditor({ plan, schedules, busy, onSave, onCancel }: { plan: Plan; schedules: ItemSchedule[]; busy: boolean; onSave: (dates: string[]) => void; onCancel: () => void }) {
 const { styles } = useAppTheme();

  const { t } = useI18n(); const [start, setStart] = useState(localDate());
  const [dates, setDates] = useState(() => scheduledItems([plan], schedules).map((row, i) => row.date ?? suggestedDates(plan, localDate())[i]));
  return <Card><Text style={styles.title}>{t('Put your plan on the calendar', '把计划安排到日历')}</Text><Text style={styles.label}>{plan.title}</Text><Text style={styles.footnote}>{t('Review each date. These dates apply once. Saving changed dates creates a new plan version; past completion records stay with the version you completed.', '确认每项的日期。这是一次性安排。保存新的日期会创建计划新版本，过去的完成记录保留在原版本中。')}</Text>
    <Field label={t('Start date (YYYY-MM-DD)', '开始日期（YYYY-MM-DD）')} value={start} onChangeText={setStart} disabled={busy} /><Button title={t('Suggest dates from this start', '按开始日期预填')} secondary disabled={busy || !parseLocalDate(start)} onPress={() => setDates(suggestedDates(plan, start))} />
    {plan.structured_payload?.items.map((item, i) => <View key={i} style={{ gap: 5 }}><Text style={styles.footnote}>{item.day} · {item.label}</Text><Field label={t(`Date for item ${i + 1}`, `第 ${i + 1} 项日期`)} value={dates[i] ?? ''} onChangeText={value => setDates(rows => rows.map((row, j) => i === j ? value : row))} disabled={busy} /></View>)}
    <Button title={t('Save dates', '保存日期')} disabled={busy || !dates.length || dates.some(date => !parseLocalDate(date))} onPress={() => onSave(dates)} /><Button title={t('Cancel', '取消')} secondary disabled={busy} onPress={onCancel} />
  </Card>;
}
