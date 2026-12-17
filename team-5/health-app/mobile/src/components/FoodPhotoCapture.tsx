import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform,  Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { MAX_PHOTO_BYTES, sumPhotoNutrients, type FoodPhotoReceipt } from '../../../shared/food-photo';
import { analyzeFoodPhoto, photoAnalysisErrorKind, PhotoAnalysisError } from '../lib/food-photo';
import { useI18n } from '../lib/i18n';
import { useAppTheme } from '../theme';
import { Button, Field, Message } from './ui';

type PreparedPhoto = { uri: string; base64: string };
function releasePreview(uri: string) {
  if (Platform.OS === 'web' && uri.startsWith('blob:')) URL.revokeObjectURL(uri);
}
async function preparePhoto(asset: ImagePicker.ImagePickerAsset): Promise<PreparedPhoto> {
  const context = ImageManipulator.manipulate(asset.uri);
  try {
    // Re-encode resized pixels rather than uploading the original file or its EXIF metadata.
    if (asset.width >= asset.height) context.resize({ width: Math.min(asset.width || 1280, 1280) });
    else context.resize({ height: Math.min(asset.height || 1280, 1280) });
    const image = await context.renderAsync();
    try {
      for (const compress of [0.8, 0.55, 0.35]) {
        const output = await image.saveAsync({ format: SaveFormat.JPEG, base64: true, compress });
        if (output.base64 && Math.ceil(output.base64.length * 3 / 4) <= MAX_PHOTO_BYTES) return { uri: output.uri, base64: output.base64 };
        releasePreview(output.uri);
      }
      throw new PhotoAnalysisError('PHOTO_TOO_LARGE');
    } finally { image.release(); }
  } finally { context.release(); releasePreview(asset.uri); }
}

export function FoodPhotoCapture({ disabled = false, onUseEstimate, onProcessingChange }: {
  disabled?: boolean;
  onUseEstimate: (receipt: FoodPhotoReceipt, portionNote: string) => void;
  onProcessingChange?: (busy: boolean) => void;
}) {
  const { t, locale } = useI18n();
  const { colors, styles } = useAppTheme();
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [context, setContext] = useState('');
  const [consent, setConsent] = useState(false);
  const [working, setWorking] = useState<'preparing' | 'analyzing' | null>(null);
  const [receipt, setReceipt] = useState<FoodPhotoReceipt | null>(null);
  const [error, setError] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [used, setUsed] = useState(false);
  const mounted = useRef(true), operation = useRef(false), controller = useRef<AbortController | null>(null);
  const onBusy = useRef(onProcessingChange);
  useEffect(() => { onBusy.current = onProcessingChange; }, [onProcessingChange]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; controller.current?.abort(); onBusy.current?.(false); }; }, []);
  useEffect(() => () => { if (photo) releasePreview(photo.uri); }, [photo]);
  function busy(value: 'preparing' | 'analyzing' | null) { operation.current = Boolean(value); setWorking(value); onBusy.current?.(Boolean(value)); }
  async function acceptPicker(result: ImagePicker.ImagePickerResult | ImagePicker.ImagePickerErrorResult) {
    if ('code' in result) throw new PhotoAnalysisError('PICKER_FAILED');
    if (result.canceled || !result.assets?.[0]) return;
    const prepared = await preparePhoto(result.assets[0]);
    if (!mounted.current) { releasePreview(prepared.uri); return; }
    setPhoto(prepared); setContext(''); setReceipt(null); setConsent(false); setAttempted(false); setUsed(false); setError('');
  }
  // Android may recreate the activity while the system picker is open. Recover only the local
  // selection; consent and an explicit Analyze tap are still required after recovery.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let active = true;
    void ImagePicker.getPendingResultAsync().then(async result => {
      if (!active || !result || operation.current) return;
      busy('preparing');
      try { await acceptPicker(result); }
      catch { if (mounted.current) setError(t('The selected photo could not be restored. Please choose it again.', '无法恢复所选照片，请重新选择。')); }
      finally { if (mounted.current) busy(null); }
    }).catch(() => { if (active && mounted.current) setError(t('The selected photo could not be restored. Please choose it again.', '无法恢复所选照片，请重新选择。')); });
    return () => { active = false; };
    // Recover exactly once. A locale switch must not reopen a previously consumed picker result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function pick(source: 'camera' | 'library') {
    if (disabled || operation.current) return;
    busy('preparing'); setError('');
    try {
      if (source === 'camera' && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) throw new PhotoAnalysisError('CAMERA_PERMISSION');
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsMultipleSelection: false, exif: false, base64: false, quality: 1 };
      // Web pickers must open from the user's gesture. No media-library permission is requested.
      await acceptPicker(source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options));
    } catch (failure) {
      if (mounted.current) setError(failure instanceof PhotoAnalysisError && failure.code === 'CAMERA_PERMISSION'
        ? t('Allow camera access in your device settings, or choose an existing photo.', '请在设备设置中允许相机访问，或选择已有照片。')
        : t('This photo could not be prepared. Choose another image, or enter the meal manually.', '这张照片暂时无法处理，请换一张照片或手动填写餐食。'));
    } finally { if (mounted.current) busy(null); }
  }
  async function analyze() {
    if (disabled || operation.current || !photo || !consent) return;
    busy('analyzing'); setError(''); setReceipt(null); setAttempted(true); setUsed(false);
    const abort = new AbortController(); controller.current = abort;
    try {
      const result = await analyzeFoodPhoto({ request_id: Crypto.randomUUID(), image_base64: photo.base64, mime_type: 'image/jpeg', locale, context: context.trim(), consent: true }, abort.signal);
      if (mounted.current) setReceipt(result);
    } catch (failure) {
      if (mounted.current) {
        const kind = photoAnalysisErrorKind(failure);
        setError(kind === 'limit'
          ? t('You have reached the photo analysis limit. Try later, or enter this meal manually.', '已达到照片识别次数限制，请稍后再试，或手动记录餐食。')
          : kind === 'auth'
            ? t('Please sign in again before analyzing a photo.', '请重新登录后再识别照片。')
            : t('The estimate could not be received. Nothing was added to your journal. Another analysis is a new request; you can also enter the meal manually.', '暂时未收到估算结果，日志中没有新增记录。再次识别会发起新的请求，也可以手动填写餐食。'));
      }
    } finally { if (mounted.current) busy(null); controller.current = null; }
  }
  const blocked = disabled || Boolean(working);
  const estimate = receipt?.result;
  const totals = estimate ? sumPhotoNutrients(estimate) : null;
  return <View style={{ gap: 12, padding: 14, borderRadius: 20, backgroundColor: colors.soft }}>
    <Text style={styles.label}>{t('A photo, then a little fine-tuning', '拍张照片，再确认一下')}</Text>
    <Text style={styles.footnote}>{t('Estimate food, portions and calories. Hidden oil, sauces and portion size can change the result.', '估算食物、份量和热量。看不见的油、酱料和份量差异都会影响结果。')}</Text>
    <View style={styles.row}><Button title={t('Take a photo', '拍照')} secondary disabled={blocked} onPress={() => void pick('camera')} /><Button title={t('Choose photo', '选择照片')} secondary disabled={blocked} onPress={() => void pick('library')} /></View>
    {photo && <>
      <Image source={{ uri: photo.uri }} accessibilityLabel={t('Selected meal photo', '所选餐食照片')} style={{ width: '100%', height: 180, borderRadius: 14 }} resizeMode="cover" />
      <Field label={t('Portion or ingredients (optional)', '份量或食材补充（选填）')} value={context} onChangeText={value => { setContext(value.slice(0, 500)); setReceipt(null); setUsed(false); }} disabled={blocked} />
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consent, disabled: blocked }} aria-checked={consent} aria-disabled={blocked} disabled={blocked} onPress={() => setConsent(!consent)} style={{ flexDirection: 'row', gap: 10, minHeight: 48, alignItems: 'center' }}>
        <Text style={{ fontSize: 24, color: colors.accent }}>{consent ? '☑' : '□'}</Text>
        <Text style={[styles.footnote, { flex: 1 }]}>{t('Send this photo and note to OpenAI to estimate this meal.', '将这张照片和补充说明发送给 OpenAI，估算这顿餐食。')}</Text>
      </Pressable>
      <Text style={styles.footnote}>{t('Forme does not save the photo to your journal or cloud storage. OpenAI processes it under its API data policies. Review the estimate before saving.', 'Forme 不会将照片保存到日志或云存储；OpenAI 按其 API 数据政策处理照片。请核对估算后再保存。')}</Text>
      <Button title={working === 'analyzing' ? t('Estimating your meal…', '正在估算餐食…') : attempted ? t('Analyze again · new request', '再次识别 · 新请求') : t('Estimate this meal', '估算这顿餐食')} disabled={blocked || !consent} onPress={() => void analyze()} />
      <Button title={t('Remove photo', '移除照片')} secondary disabled={blocked} onPress={() => { setPhoto(null); setContext(''); setReceipt(null); setConsent(false); setError(''); setUsed(false); setAttempted(false); }} />
    </>}
    {working && <View accessibilityLiveRegion="polite" style={[styles.row, { gap: 8 }]}><ActivityIndicator color={colors.accent} /><Text style={styles.footnote}>{working === 'preparing' ? t('Preparing photo…', '正在处理照片…') : t('Looking at the visible ingredients and portions', '正在识别可见食材和份量')}</Text></View>}
    <Message text={error} error />
    {estimate && <View style={{ gap: 10 }}>
      <Text style={styles.label}>{estimate.status === 'estimated' ? estimate.meal_name : estimate.status === 'not_food' ? t('No clear meal found', '没有发现清晰的餐食') : t('A clearer photo would help', '换一张更清晰的照片会更好')}</Text>
      {totals && <><Text style={[styles.title, { color: colors.accent }]}>{estimate.kcal_low}–{estimate.kcal_high} kcal</Text><Text style={styles.footnote}>{t('Estimated range · not a measured nutrition label', '估算范围 · 并非实测营养标签')}</Text>{estimate.items.map((item, index) => <View key={index} style={{ gap: 3 }}><Text style={styles.label}>{item.name} · {item.kcal} kcal</Text><Text style={styles.footnote}>{item.portion}</Text></View>)}</>}
      {estimate.notes.map((note, index) => <Text key={index} style={styles.footnote}>• {note}</Text>)}
      {totals && <Button title={used ? t('Added to fields below', '已填入下方表格') : t('Use estimate · review below', '使用估算 · 在下方核对')} disabled={blocked || used} onPress={() => { if (receipt) { onUseEstimate(receipt, context.trim()); setUsed(true); } }} />}
      <Text style={styles.footnote}>{t('A photo cannot verify allergens or ingredients you cannot see.', '照片无法确认过敏原或看不见的食材。')}</Text>
    </View>}
  </View>;
}
