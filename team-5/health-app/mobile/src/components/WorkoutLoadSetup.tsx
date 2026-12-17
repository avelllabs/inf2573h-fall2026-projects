import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { exerciseCatalog, type Exercise } from '../../../shared/exercises';
import { loadEquipmentIds, type LoadMetadata } from '../../../shared/workout-load';
import type { FinishedWorkoutSession } from '../../../shared/workout';
import { appliedHistoryLoad, previousWorkoutLoadSuggestion, displayLoad, type LoadUnit } from '../lib/workout-defaults';
import { loadBasisLabel, exerciseLoadDescription } from '../lib/workout-load-presentation';
import { useI18n } from '../lib/i18n';
import { useAppTheme } from '../theme';
import { MotionPressable as Pressable } from './MotionPressable';
import { Button } from './ui';

/** A value alone never certifies its basis or the actual machine used. */
export function WorkoutLoadSetup({ weightKg, load, equipmentIds, entry, unit = 'kg', disabled = false, onConfirm, history = [], userId, exerciseId, catalogVersion, onUseHistory }: {
  weightKg: number | null; load?: LoadMetadata | null; equipmentIds: string[]; disabled?: boolean;
  entry?: Exercise; unit?: LoadUnit;
  onConfirm: (load: LoadMetadata) => void;
  history?: FinishedWorkoutSession[]; userId?: string; exerciseId?: string | null; catalogVersion?: string | null;
  onUseHistory?: (weightKg: number, load: LoadMetadata) => void;
}) {
  const { styles, colors } = useAppTheme();
  const { language, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [basis, setBasis] = useState<LoadMetadata['basis'] | null>(load?.basis ?? null);
  const allowedEquipment = entry ? loadEquipmentIds(entry) : equipmentIds;
  const choices = exerciseCatalog.equipment.filter(item => ['free_weight', 'machine', 'cable'].includes(item.category) && allowedEquipment.includes(item.id));
  const [equipmentId, setEquipmentId] = useState(load?.equipmentId ?? (choices.length === 1 ? choices[0].id : ''));
  const [instance, setInstance] = useState(load?.equipmentInstance ?? '');
  const compatible = basis === 'per_dumbbell' ? equipmentId === 'dumbbells' && choices.some(item => item.id === equipmentId) : basis === 'machine_stack'
    ? choices.some(item => item.id === equipmentId && ['machine', 'cable'].includes(item.category))
    : basis === 'total_external' && choices.some(item => item.id === equipmentId && item.category === 'free_weight');
  const valid = weightKg !== null && Number.isFinite(weightKg) && weightKg >= 0 && weightKg <= 500 && compatible &&
    (basis !== 'machine_stack' || Boolean(instance.trim()));
  const comparison = open && basis && compatible ? { basis, equipmentId, equipmentInstance: basis === 'machine_stack' ? instance.trim() || null : null } : load;
  const previous = userId && exerciseId && catalogVersion && onUseHistory
    ? previousWorkoutLoadSuggestion(history, userId, exerciseId, catalogVersion, comparison) : null;
  const option = (key: string, label: string, selected: boolean, onPress: () => void) =>
    <Pressable key={key} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress}
      style={{ borderWidth: 1, borderColor: selected ? colors.accent : colors.line, borderRadius: 12, padding: 10, minHeight: 44, justifyContent: 'center' }}>
      <Text style={styles.footnote}>{label}</Text>
    </Pressable>;
  return <View style={{ gap: 8 }}>
    <Text style={styles.footnote}>{exerciseLoadDescription(displayLoad(weightKg, unit), load, entry, language, unit)}</Text>
    {load?.guidance && weightKg !== null && <Text style={styles.footnote}>{load.guidance}</Text>}
    {previous && <View style={{ gap: 6 }}>
      <Text style={styles.footnote}>{t(`Previously completed: ${displayLoad(previous.weightKg, unit)} ${unit} ${loadBasisLabel(previous.load.basis)} × ${previous.reps}, ${previous.finishedAt.slice(0, 10)}. Only reuse if today's equipment and restrictions still match.`, `上次实际完成：${displayLoad(previous.weightKg, unit)} ${unit} ${loadBasisLabel(previous.load.basis, 'zh')} × ${previous.reps}，${previous.finishedAt.slice(0, 10)}。仅在今天器械与限制仍相同时使用。`)}</Text>
      <Button secondary title={t('Use previous completed load', '使用上次实际完成重量')} disabled={disabled} onPress={() => { onUseHistory?.(previous.weightKg, appliedHistoryLoad(previous)); setOpen(false); }} />
    </View>}
    {!!choices.length && <Button secondary title={open ? t('Hide weight setup', '收起重量设置') : t('Confirm weight & equipment', '确认重量与器械')} disabled={disabled} onPress={() => {
      if (!open && load) { setBasis(load.basis); setEquipmentId(load.equipmentId); setInstance(load.equipmentInstance ?? ''); }
      setOpen(value => !value);
    }} />}
    {open && <View style={{ gap: 10 }}>
      <Text style={styles.label}>{t('What does this weight mean?', '这个重量表示什么？')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={t('Weight meaning', '重量口径')}>
        {(['per_dumbbell', 'total_external', 'machine_stack'] as const).map(value => option(value, loadBasisLabel(value, language), basis === value, () => setBasis(value)))}
      </View>
      <Text style={styles.label}>{t('Equipment you are using', '正在使用的器械')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={t('Load equipment', '负重器械')}>
        {choices.map(item => option(item.id, language === 'zh' ? item.nameZh : item.nameEn, equipmentId === item.id, () => setEquipmentId(item.id)))}
      </View>
      {basis === 'machine_stack' && <><Text style={styles.label}>{t('Identify this machine and setup', '标识这台器械及设置')}</Text>
        <TextInput accessibilityLabel={t('Machine identity and setup', '器械标识与设置')} value={instance} onChangeText={setInstance} editable={!disabled} maxLength={120} style={styles.input} placeholder={t('For example: gym A, row machine 2', '例如：A 健身房，划船机 2')} />
        <Text style={styles.footnote}>{t('Use the same name only for the same machine and setup. Stack numbers are not interchangeable.', '仅同一台器械及设置使用相同名称。不同器械的配重不能直接互换。')}</Text></>}
      <Text style={styles.footnote}>{t('Confirm the value entered above and its meaning. Only sets you later mark completed become actual records.', '确认上方填写的数值及其含义。只有之后明确标记完成的组才成为实际记录。')}</Text>
      <Button title={t('Confirm this weight setup', '确认此重量设置')} disabled={disabled || !valid} onPress={() => {
        if (!valid || !basis) return;
        onConfirm({ basis, source: 'user', equipmentId, equipmentInstance: basis === 'machine_stack' ? instance.trim() : null,
          historySessionId: null, guidance: t('Weight and equipment confirmed by you; adjust if your current circumstances change.', '重量与器械由你确认；当前情况变化时请调整。') });
        setOpen(false);
      }} />
    </View>}
  </View>;
}
