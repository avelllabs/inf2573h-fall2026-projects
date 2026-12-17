import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useI18n } from '../lib/i18n';
import { localDate, parseLocalDate } from '../lib/journal-data';
import type { SleepInput, SleepRecord, WellnessProfile } from '../lib/wellness';
import { Button, Card, Field } from './ui';
import { useAppTheme } from '../theme';
import { SleepResources } from './SleepResources';
import { HealthCollectionGate } from './HealthPrivacyPreferences';

export function SleepBoard({ profile, records, busy, onTarget, onLog, planningOnly = false }: { profile: WellnessProfile | null; records: SleepRecord[]; busy: boolean; onTarget: (hours: number | null) => Promise<boolean>; onLog: (input: SleepInput) => Promise<boolean>; planningOnly?: boolean }) {
  const { t, locale } = useI18n();
  const { styles } = useAppTheme();
  const [editingTarget, setEditingTarget] = useState(false);
  const [target, setTarget] = useState(profile?.sleep_target_hours == null ? '' : String(profile.sleep_target_hours));
  const [showLog, setShowLog] = useState(false);
  const validTarget = target === '' || (/^\d+(\.\d{1,2})?$/.test(target) && Number(target) > 0 && Number(target) <= 24);
  const latest = records[0];
  return <>
    <Card><Text style={styles.eyebrow}>{t('ROOM TO REST', '给休息留点空间')}</Text><Text style={styles.title}>{t('Your sleep rhythm', '你的睡眠节奏')}</Text>
      <Text style={styles.body}>{planningOnly ? t('Set your rest target here. Record last night in Today and review sleep in Journal.', '在这里设置休息目标，在今天记录昨晚睡眠，在日志回顾变化。') : t('A personal target and your own sleep records.', '你的个人目标和睡眠记录。')}</Text>
      <View style={styles.row}><Text style={styles.label}>{t('Personal target', '个人目标')}</Text><Text style={styles.title}>{profile?.sleep_target_hours == null ? t('Not set', '未设置') : t(`${profile.sleep_target_hours} h / night`, `每晚 ${profile.sleep_target_hours} 小时`)}</Text></View>
      {editingTarget ? <HealthCollectionGate onCancel={() => setEditingTarget(false)}>
        <Field label={t('Hours per night (optional)', '每晚目标小时数（可选）')} value={target} onChangeText={setTarget} numeric disabled={busy} />
        <Text style={styles.footnote}>{t('This is your preference. Leave blank to remove the target.', '这是你的个人偏好。留空可移除目标。')}</Text>
        <View style={styles.row}><Button title={t('Save target', '保存目标')} disabled={busy || !validTarget} onPress={() => void onTarget(target === '' ? null : Number(target)).then(saved => { if (saved) setEditingTarget(false); })} /><Button title={t('Cancel', '取消')} secondary disabled={busy} onPress={() => setEditingTarget(false)} /></View>
      </HealthCollectionGate> : <Button title={t('Set sleep target', '设置睡眠目标')} secondary disabled={busy} onPress={() => { setTarget(profile?.sleep_target_hours == null ? '' : String(profile.sleep_target_hours)); setEditingTarget(true); }} />}
      {profile?.sleep_target_hours != null && <Button title={t('Remove sleep target', '移除睡眠目标')} secondary disabled={busy} onPress={() => void onTarget(null).then(saved => { if (saved) setEditingTarget(false); })} />}
      <Text style={styles.footnote}>{t('Sleep is not a generated plan or a medical assessment. No default target is imposed.', '睡眠看板记录个人目标和实际情况，不代表已生成的计划或医疗评估。系统不会替你预设目标。')}</Text>
    </Card>
    {!planningOnly && <>
    {showLog ? <SleepLogForm initialDate={localDate()} records={records} busy={busy} onCancel={() => setShowLog(false)} onSave={input => onLog(input).then(saved => { if (saved) setShowLog(false); return saved; })} /> : <Button title={t('+ Record sleep', '+ 记录睡眠')} disabled={busy} onPress={() => setShowLog(true)} />}
    <Card><Text style={styles.title}>{t('Latest sleep record', '最近的睡眠记录')}</Text>{latest ? <><Text style={styles.body}>{t(`${latest.hours} hours`, `${latest.hours} 小时`)}</Text><Text style={styles.footnote}>{parseLocalDate(latest.local_date)?.toLocaleDateString(locale)} · {t('date you woke up', '醒来的日期')}</Text></> : <Text style={styles.body}>{t('Your confirmed sleep records will appear here.', '确认保存后的睡眠记录会显示在这里。')}</Text>}</Card>
    </>}
    <SleepResources />
  </>;
}
export function SleepLogForm({ initialDate, records, busy, onCancel, onSave, fixedDate = false }: { initialDate: string; fixedDate?: boolean; records: SleepRecord[]; busy: boolean; onCancel: () => void; onSave: (input: SleepInput) => Promise<boolean> }) {
  const { t } = useI18n();
  const { styles } = useAppTheme();
  const [date, setDate] = useState(initialDate);
  const [hours, setHours] = useState(() => { const existing = records.find(row => row.local_date === initialDate); return existing ? String(existing.hours) : ''; });
  const existing = records.find(row => row.local_date === date);
  const valid = Boolean(parseLocalDate(date)) && date <= localDate() && /^\d+(\.\d{1,2})?$/.test(hours) && Number(hours) >= 0 && Number(hours) <= 24;
  return <HealthCollectionGate onCancel={onCancel}><Card><Text style={styles.title}>{t('How did you rest?', '昨晚休息得怎么样？')}</Text>
    <Field label={t('Wake-up date (YYYY-MM-DD)', '醒来日期（YYYY-MM-DD）')} value={date} onChangeText={value => { setDate(value); const row = records.find(item => item.local_date === value); setHours(row ? String(row.hours) : ''); }} disabled={busy || fixedDate} />
    <Field label={t('Actual sleep (hours)', '实际睡眠（小时）')} value={hours} onChangeText={setHours} numeric disabled={busy} />
    <Text style={styles.footnote}>{existing ? t(`There is already a ${existing.hours}-hour record on this date. Saving will update that record.`, `这一天已有 ${existing.hours} 小时的记录，保存会更新该记录。`) : t('One record per wake-up date. Enter 0 only if you did not sleep.', '每个醒来日期保存一条记录。仅在没有睡眠时填写 0。')}</Text>
    <Button title={t('Save sleep record', '保存睡眠记录')} disabled={busy || !valid} onPress={() => void onSave({ local_date: date, hours: Number(hours), quality: existing?.quality ?? null })} />
    <Button title={t('Cancel', '取消')} secondary disabled={busy} onPress={onCancel} />
  </Card></HealthCollectionGate>;
}
