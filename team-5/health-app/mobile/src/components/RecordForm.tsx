import React, { useState } from 'react';
import {router} from 'expo-router';
import { Text, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { sumPhotoNutrients, type FoodPhotoReceipt } from '../../../shared/food-photo';
import { logActivity, logMeal } from '../lib/api';
import { logPhotoMeal } from '../lib/food-photo';
import { useI18n } from '../lib/i18n';
import { useAppTheme } from '../theme';
import { Button, Card, Field } from './ui';
import { FoodPhotoCapture } from './FoodPhotoCapture';
import { DishGallery } from './DishGallery';

export function RecordForm({ kind, busy, onSubmit, onCancel }: {
  kind: 'meal' | 'activity'; busy: boolean; onSubmit: (task: () => Promise<void>) => void; onCancel: () => void;
}) {
  const { styles, colors } = useAppTheme(); const { t } = useI18n();
  const [id] = useState(() => Crypto.randomUUID());
  const [name, setName] = useState(''), [minutes, setMinutes] = useState('');
  const [kcal, setKcal] = useState(''), [protein, setProtein] = useState(''), [carbs, setCarbs] = useState(''), [fat, setFat] = useState('');
  const [photo, setPhoto] = useState<{ receipt: FoodPhotoReceipt; portionNote: string } | null>(null);
  const [processing, setProcessing] = useState(false), [gallery, setGallery] = useState(false);
  const blocked = busy || processing;
  const validNumber = (value: string, max: number) => /^\d+(\.\d{1,2})?$/.test(value) && Number(value) <= max;
  const valid = Boolean(name.trim()) && name.length <= 160 && (kind === 'activity'
    ? /^\d+$/.test(minutes) && Number(minutes) > 0 && Number(minutes) <= 1440
    : validNumber(kcal, 20000) && [protein, carbs, fat].every(value => validNumber(value, 2000)));
  function useEstimate(receipt: FoodPhotoReceipt, portionNote: string) {
    const total = sumPhotoNutrients(receipt.result); if (!total) return;
    setName(receipt.result.meal_name); setKcal(String(total.kcal)); setProtein(String(total.protein_g)); setCarbs(String(total.carbs_g)); setFat(String(total.fat_g));
    setPhoto({ receipt, portionNote });
  }
  function submit() {
    if (blocked || !valid) return;
    onSubmit(() => kind === 'activity' ? logActivity({ id, name, minutes: Number(minutes) }) : photo
      ? logPhotoMeal({ id, requestId: photo.receipt.request_id, name, kcal: Number(kcal), protein_g: Number(protein), carbs_g: Number(carbs), fat_g: Number(fat), kcalLow: photo.receipt.result.kcal_low, kcalHigh: photo.receipt.result.kcal_high, portionNote: photo.portionNote })
      : logMeal({ id, name, kcal: Number(kcal), protein_g: Number(protein), carbs_g: Number(carbs), fat_g: Number(fat) }));
  }
  return <Card>
    <Text style={styles.title}>{kind === 'meal' ? t('What did you eat?', '吃了些什么？') : t('Make your movement count.', '记录你的运动。')}</Text>
    <Text style={styles.footnote}>{t('This record is saved with the current date and time.', '这条记录会按当前日期和时间保存。')}</Text>
    {kind === 'meal' && <Button title={t('Search foods, labels or barcode','搜索食物、营养标签或条码')} secondary disabled={blocked} onPress={()=>router.push({pathname:'/nutrition',params:{section:'search'}})}/>}
    {kind === 'meal' && <FoodPhotoCapture disabled={busy} onProcessingChange={setProcessing} onUseEstimate={useEstimate} />}
    {photo && <View style={{ borderRadius: 14, backgroundColor: colors.soft, padding: 12, gap: 6 }}>
      <Text style={styles.label}>{t('Photo estimate · review and edit', '照片估算 · 请核对并修改')}</Text>
      <Text style={styles.footnote}>{t(`Original estimate: ${photo.receipt.result.kcal_low}–${photo.receipt.result.kcal_high} kcal. Your confirmed values below will be saved with this range.`, `原始估算：${photo.receipt.result.kcal_low}–${photo.receipt.result.kcal_high} 千卡。将保存你在下方确认的数值，并保留原始范围。`)}</Text>
      <Button title={t('Switch to manual entry', '改为手动填写')} secondary disabled={blocked} onPress={() => { setPhoto(null); setKcal(''); setProtein(''); setCarbs(''); setFat(''); }} />
    </View>}
    <Field label={kind === 'meal' ? t('Meal name', '餐食名称') : t('Activity name', '运动名称')} value={name} onChangeText={setName} disabled={blocked} />
    {kind === 'meal' ? <>
      <Text style={styles.footnote}>{photo ? t('Check the portion and nutrients. Adjust anything that looks wrong before confirming.', '检查份量和营养数值，在确认前修改不准确的部分。') : t('Enter values from a label or your own estimate. Use 0 only when the amount is zero.', '填写包装营养标签或自己的估算值，仅在实际为零时填写 0。')}</Text>
      <Field label={t('Energy (kcal)', '能量（千卡）')} value={kcal} onChangeText={setKcal} numeric disabled={blocked} />
      <Field label={t('Protein (g)', '蛋白质（克）')} value={protein} onChangeText={setProtein} numeric disabled={blocked} />
      <Field label={t('Carbohydrate (g)', '碳水化合物（克）')} value={carbs} onChangeText={setCarbs} numeric disabled={blocked} />
      <Field label={t('Fat (g)', '脂肪（克）')} value={fat} onChangeText={setFat} numeric disabled={blocked} />
    </> : <Field label={t('Duration (minutes)', '时长（分钟）')} value={minutes} onChangeText={setMinutes} numeric disabled={blocked} />}
    <Button title={busy ? t('Saving…', '保存中…') : photo ? t('Confirm & save estimate', '确认并保存估算') : t('Save record', '保存记录')} disabled={blocked || !valid} onPress={submit} />
    <Button title={t('Cancel', '取消')} onPress={onCancel} secondary disabled={blocked} />
    {kind === 'meal' && <><Button title={gallery ? t('Close dish inspiration', '收起菜品灵感') : t('Explore dish inspiration', '浏览菜品灵感')} secondary disabled={blocked} onPress={() => setGallery(!gallery)} />{gallery && <DishGallery />}</>}
  </Card>;
}
