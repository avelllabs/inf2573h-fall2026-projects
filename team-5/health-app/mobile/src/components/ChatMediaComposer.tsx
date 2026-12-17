import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Keyboard, Modal, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Speech from 'expo-speech';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { MAX_CHAT_AUDIO_BYTES, MAX_CHAT_IMAGE_BYTES } from '../../../shared/chat-media';
import { ChatMediaClientError, normalizeRecordingMime, sendChatMedia, speechText } from '../lib/chat-media';
import { useI18n } from '../lib/i18n';
import { useSession } from '../lib/session';
import { useChatTextSize } from '../lib/use-chat-text-size';
import { useAppleDesign } from '../lib/apple-design';
import { useAppTheme } from '../theme';
import { Button, Message } from './ui';
import { MotionPressable as Pressable } from './MotionPressable';

type Photo = { uri: string; base64: string };
type Phase = 'idle' | 'preparing' | 'recording' | 'transcribing' | 'analyzing';
export type PhotoComposerState = { hasPhoto: boolean; canSend: boolean; send: () => void };
type Props = {
  disabled: boolean;
  onTranscript: (text: string) => void;
  onImageReply: (item: { question: string; text: string }) => void;
  onBodyUpdate: () => void;
  onBusyChange?: (busy: boolean) => void;
  latestReply?: { id: string; text: string } | null;
  draft?: string;
  onDraftChange?: (text: string) => void;
  openPhotoSignal?: number;
  conversationKey?: string;
  children: (accessory: React.ReactNode, voiceAccessory: React.ReactNode, photo: PhotoComposerState) => React.ReactNode;
};
async function releaseLocal(uri: string | null) {
  if (!uri) return;
  try { if (Platform.OS === 'web') { if (uri.startsWith('blob:')) URL.revokeObjectURL(uri); } else if (uri.startsWith('file:')) { const file = new File(uri); if (file.exists) await file.delete(); } } catch { /* Cache cleanup is best effort; no original library asset is passed here. */ }
}
async function preparePhoto(asset: ImagePicker.ImagePickerAsset): Promise<Photo> {
  const context = ImageManipulator.manipulate(asset.uri);
  try {
    if (asset.width >= asset.height) context.resize({ width: Math.min(asset.width || 1280, 1280) }); else context.resize({ height: Math.min(asset.height || 1280, 1280) });
    const image = await context.renderAsync();
    try { for (const compress of [0.8, 0.55, 0.35]) { const output = await image.saveAsync({ format: SaveFormat.JPEG, compress, base64: true }); if (output.base64 && Math.ceil(output.base64.length * 3 / 4) <= MAX_CHAT_IMAGE_BYTES) return { uri: output.uri, base64: output.base64 }; await releaseLocal(output.uri); } throw new ChatMediaClientError('IMAGE_TOO_LARGE'); }
    finally { image.release(); }
  } finally { context.release(); if (Platform.OS === 'web' && asset.uri.startsWith('blob:')) URL.revokeObjectURL(asset.uri); }
}
async function audioPayload(uri: string): Promise<{ audioBase64: string; mimeType: 'audio/mp4' | 'audio/webm' }> {
  if (Platform.OS !== 'web') {
    const file = new File(uri); if (!file.exists || file.size <= 0 || file.size > MAX_CHAT_AUDIO_BYTES) throw new ChatMediaClientError('AUDIO_TOO_LARGE');
    return { audioBase64: await file.base64(), mimeType: 'audio/mp4' };
  }
  const response = await fetch(uri); const blob = await response.blob();
  if (blob.size <= 0 || blob.size > MAX_CHAT_AUDIO_BYTES) throw new ChatMediaClientError('AUDIO_TOO_LARGE');
  const mimeType = normalizeRecordingMime(blob.type);
  const audioBase64 = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result.slice(reader.result.indexOf(',') + 1)) : reject(new Error('AUDIO_READ_FAILED')); reader.onerror = () => reject(new Error('AUDIO_READ_FAILED')); reader.readAsDataURL(blob); });
  return { audioBase64, mimeType };
}

/** Compact media controls live in the input bar; capture remains foreground-only and never auto-saves a health record. */
export function ChatMediaComposer(props: Props) {
  const { t, locale } = useI18n(); const { colors, styles } = useAppTheme(); const { scale } = useChatTextSize(); const { session } = useSession();
  const insets = useSafeAreaInsets(); const { reducedMotion, isAppleDesign } = useAppleDesign();
  const target = isAppleDesign ? 44 : 48;
  const account = session?.user.id; const [menu, setMenu] = useState(false); const [voice, setVoice] = useState(false); const [speaking, setSpeaking] = useState(false);
  const [photoOnly, setPhotoOnly] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle'); const [photo, setPhoto] = useState<Photo | null>(null); const [question, setQuestion] = useState(''); const [error, setError] = useState('');
  const mounted = useRef(true), generation = useRef(0), phaseRef = useRef<Phase>('idle'), photoRef = useRef<Photo | null>(null), controller = useRef<AbortController | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbacks = useRef(props); callbacks.current = props; const latestRead = useRef<string | null>(props.latestReply?.id ?? null); const cancelRef = useRef<() => void>(() => {});
  const pickerOpen = useRef(false), voiceRef = useRef(false), speechRevision = useRef(0); voiceRef.current = voice;
  const recorderCleanup = useRef<Promise<void> | null>(null);
  const finishedRef = useRef<(url: string) => void>(() => {});
  const options = useMemo(() => ({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true, numberOfChannels: 1, bitRate: 64000, web: { mimeType: Platform.OS === 'web' && typeof MediaRecorder !== 'undefined' && !MediaRecorder.isTypeSupported('audio/webm') ? 'audio/mp4' : 'audio/webm', bitsPerSecond: 64000 } }), []);
  const recorder = useAudioRecorder(options, status => { if (status.hasError) cancelRef.current(); else if (status.isFinished && status.url && phaseRef.current === 'recording') finishedRef.current(status.url); });
  const recorderState = useAudioRecorderState(recorder, 200);
  const recorderRef = useRef(recorder); recorderRef.current = recorder;
  const valid = (ticket: number) => mounted.current && ticket === generation.current;
  const updatePhase = (value: Phase) => { phaseRef.current = value; if (mounted.current) setPhase(value); callbacks.current.onBusyChange?.(value !== 'idle'); };
  function replacePhoto(value: Photo | null) { const previous = photoRef.current; photoRef.current = value; if (previous && previous.uri !== value?.uri) void releaseLocal(previous.uri); if (mounted.current) setPhoto(value); }
  function cancel() {
    generation.current += 1; speechRevision.current += 1; voiceRef.current = false; controller.current?.abort(); controller.current = null; if (timer.current) clearTimeout(timer.current); timer.current = null;
    const wasRecording = phaseRef.current === 'recording'; updatePhase('idle');
    if (wasRecording) { const currentRecorder = recorderRef.current; recorderCleanup.current = currentRecorder.stop().catch(() => {}).then(async () => { await releaseLocal(currentRecorder.uri); await setAudioModeAsync({ allowsRecording: false }).catch(() => {}); }); }
    replacePhoto(null); void Speech.stop().catch(() => {}); if (mounted.current) { setMenu(false); setSpeaking(false); setVoice(false); }
  }
  cancelRef.current = cancel;
  useEffect(() => { mounted.current = true; const listener = AppState.addEventListener('change', state => { if (state === 'background' && !pickerOpen.current) cancelRef.current(); }); return () => { mounted.current = false; cancelRef.current(); listener.remove(); }; }, []);
  useFocusEffect(useCallback(() => () => cancelRef.current(), []));
  useEffect(() => { cancelRef.current(); setQuestion(''); setError(''); }, [account]);
  useEffect(() => { cancelRef.current(); setQuestion(''); setError(''); }, [props.conversationKey]);
  useEffect(() => { if (props.openPhotoSignal) { setPhotoOnly(true); setMenu(true); } }, [props.openPhotoSignal]);
  useEffect(() => () => { if (photoRef.current) void releaseLocal(photoRef.current.uri); }, []);
  useEffect(() => {
    const reply = props.latestReply; if (!reply || reply.id === latestRead.current) return; latestRead.current = reply.id;
    if (!voice || phaseRef.current !== 'idle') return;
    const text = speechText(reply.text, Math.min(3000, Speech.maxSpeechInputLength)); if (!text) return;
    const revision = ++speechRevision.current;
    void Speech.stop().then(async () => { if (!mounted.current || !voiceRef.current || revision !== speechRevision.current || phaseRef.current !== 'idle') return;
      // iOS speech follows the app audio session; without playback mode the ringer switch silences it.
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {}); if (!mounted.current || !voiceRef.current || revision !== speechRevision.current || phaseRef.current !== 'idle') return; setSpeaking(true); Speech.speak(text, { language: locale === 'zh-CN' ? 'zh-CN' : 'en-CA', rate: 0.95, onDone: () => { if (mounted.current && revision === speechRevision.current) setSpeaking(false); }, onStopped: () => { if (mounted.current && revision === speechRevision.current) setSpeaking(false); }, onError: () => { if (mounted.current && revision === speechRevision.current) { setSpeaking(false); setError(t('Your device could not read this reply. The full text is still here.', '设备暂时无法朗读这条回复，完整文字仍可查看。')); } } }); }).catch(() => {});
  }, [props.latestReply, voice, locale, t]);
  function errorMessage(failure: unknown) {
    const code = failure instanceof ChatMediaClientError ? failure.code : '';
    return /AUTH|ACCOUNT|SIGN_IN/.test(code) ? t('Please sign in again to use voice or photos.', '请重新登录后使用语音或照片。') : /LIMIT|QUOTA/.test(code) ? t('You have reached the media request limit. Try later or type a message.', '已达到语音或照片请求次数限制，请稍后重试，或输入文字。') : code === 'MICROPHONE_PERMISSION' ? t('Allow microphone access in your device settings, or type your message.', '请在设备设置中允许麦克风访问，或输入文字。') : code === 'CAMERA_PERMISSION' ? t('Allow camera access in settings, or choose a photo.', '请在设置中允许相机访问，或选择已有照片。') : t('This request could not be completed. Try again when ready; your existing chat is unchanged.', '暂时未能完成这次请求，可以稍后重试；已有对话保留。');
  }
  async function startRecording() {
    if (props.disabled || phaseRef.current !== 'idle' || !account) return;
    const ticket = ++generation.current; speechRevision.current += 1; updatePhase('preparing'); setError(''); setMenu(false); setSpeaking(false);
    try {
      await recorderCleanup.current; if (!valid(ticket)) return;
      await Speech.stop();
      const permission = await AudioModule.requestRecordingPermissionsAsync(); if (!valid(ticket)) return; if (!permission.granted) throw new ChatMediaClientError('MICROPHONE_PERMISSION');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, shouldPlayInBackground: false }); if (!valid(ticket)) return;
      await recorder.prepareToRecordAsync();
      if (!valid(ticket)) { try { recorder.record(); await recorder.stop(); } catch {} await releaseLocal(recorder.uri); await setAudioModeAsync({ allowsRecording: false }); return; }
      recorder.record({ forDuration: 60 }); updatePhase('recording'); timer.current = setTimeout(() => { if (phaseRef.current === 'recording') void finishRecording(); }, 59500);
    } catch (failure) { if (valid(ticket)) { setError(errorMessage(failure)); updatePhase('idle'); } void setAudioModeAsync({ allowsRecording: false }).catch(() => {}); }
  }
  async function finishRecording(finishedUri?: string) {
    if (phaseRef.current !== 'recording') return;
    const ticket = generation.current; updatePhase('transcribing'); if (timer.current) clearTimeout(timer.current); timer.current = null;
    let uri = finishedUri ?? null;
    try {
      if (!finishedUri) { const stopping = recorder.stop(); recorderCleanup.current = stopping.catch(() => {}); await stopping; uri = recorder.uri; }
      await setAudioModeAsync({ allowsRecording: false }); if (!valid(ticket)) return; if (!uri) throw new ChatMediaClientError('NO_AUDIO');
      const payload = await audioPayload(uri); if (!valid(ticket)) return;
      const abort = new AbortController(); controller.current = abort;
      const result = await sendChatMedia({ request_id: Crypto.randomUUID(), action: 'transcribe', ...payload, locale: locale === 'zh-CN' ? 'zh-CN' : 'en' }, abort.signal);
      if (valid(ticket)) { if (result.text.length > 4000) throw new ChatMediaClientError('TRANSCRIPT_TOO_LONG'); callbacks.current.onTranscript(result.text); }
    } catch (failure) { if (valid(ticket)) setError(errorMessage(failure)); }
    finally { await releaseLocal(uri); if (valid(ticket)) { controller.current = null; updatePhase('idle'); } }
  }
  finishedRef.current = url => { void finishRecording(url); };
  async function pick(source: 'camera' | 'library') {
    if (props.disabled || phaseRef.current !== 'idle') return;
    const ticket = ++generation.current; setError(''); setMenu(false); updatePhase('preparing'); pickerOpen.current = true;
    try {
      if (source === 'camera' && Platform.OS !== 'web') { const permission = await ImagePicker.requestCameraPermissionsAsync(); if (!valid(ticket)) return; if (!permission.granted) throw new ChatMediaClientError('CAMERA_PERMISSION'); }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsMultipleSelection: false, exif: false, base64: false, quality: 1 };
      const selection = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (!valid(ticket) || selection.canceled || !selection.assets[0]) return;
      const prepared = await preparePhoto(selection.assets[0]); if (!valid(ticket)) { await releaseLocal(prepared.uri); return; }
      replacePhoto(prepared); if (props.draft === undefined) setQuestion('');
    } catch (failure) { if (valid(ticket)) setError(errorMessage(failure)); }
    finally { pickerOpen.current = false; if (valid(ticket)) updatePhase('idle'); }
  }
  async function analyze() {
    const photoQuestion = (callbacks.current.draft ?? question).trim();
    if (props.disabled || phaseRef.current !== 'idle' || !photo || !photoQuestion || photoQuestion.length > 2000) return;
    const ticket = ++generation.current; setError(''); updatePhase('analyzing'); const abort = new AbortController(); controller.current = abort;
    try { const result = await sendChatMedia({ request_id: Crypto.randomUUID(), action: 'image', imageBase64: photo.base64, mimeType: 'image/jpeg', question: photoQuestion, locale: locale === 'zh-CN' ? 'zh-CN' : 'en' }, abort.signal); if (valid(ticket)) { callbacks.current.onImageReply({ question: photoQuestion, text: result.text }); replacePhoto(null); setQuestion(''); callbacks.current.onDraftChange?.(''); } }
    catch (failure) { if (valid(ticket)) setError(errorMessage(failure)); }
    finally { if (valid(ticket)) { controller.current = null; updatePhase('idle'); } }
  }
  const blocked = props.disabled || phase !== 'idle';
  const accessory = <Pressable accessibilityRole="button" accessibilityLabel={phase === 'recording' ? t('Stop and transcribe recording', '停止录音并转为文字') : t('Photo and more', '照片与更多')} accessibilityState={{ disabled: phase !== 'recording' && blocked }} disabled={phase !== 'recording' && blocked} onPress={() => { if (phase === 'recording') void finishRecording(); else { Keyboard.dismiss(); setPhotoOnly(false); setMenu(true); } }} style={{ width: target, height: target, justifyContent: 'center', alignItems: 'center', opacity: blocked && phase !== 'recording' ? 0.4 : 1 }}><MediaSymbol name={phase === 'recording' ? 'stop' : 'plus'} color={phase === 'recording' ? colors.error : colors.accent}/></Pressable>;
  const voiceAccessory = phase !== 'recording' && <Pressable accessibilityRole="button" accessibilityLabel={t('Record a voice message', '录一段语音')} accessibilityState={{ disabled: blocked }} disabled={blocked} onPress={() => void startRecording()} style={{ width: target, height: target, justifyContent: 'center', alignItems: 'center', opacity: blocked ? 0.4 : 1 }}><MediaSymbol name="mic" color={colors.accent}/></Pressable>;
  // Older callers consume one combined accessory; two-argument renderers opt into the split row.
  const splitAccessories = props.children.length >= 2;
  return <View style={{ gap: 8 }}>
    {photo && <View style={{ padding: 12, gap: 10, backgroundColor: colors.surfaceContainer, borderRadius: 20 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}><Image source={{ uri: photo.uri }} accessibilityLabel={t('Selected photo', '所选照片')} style={{ width: 76, height: 76, borderRadius: 12 }}/><View style={{ flex: 1, gap: 6 }}><Text style={styles.label}>{t('Ask about this photo', '问问这张照片')}</Text><Text style={styles.footnote}>{t('Food, equipment or an exercise. Include anything the picture cannot show.', '可以问食物、器械或动作，补充照片看不见的细节。')}</Text></View></View>
      {props.draft === undefined && <TextInput accessibilityLabel={t('Question about photo', '关于照片的问题')} placeholder={t('What would you like to know?', '你想了解什么？')} placeholderTextColor={colors.muted} multiline maxLength={2000} value={question} onChangeText={setQuestion} editable={!blocked} style={[styles.input, { minHeight: 64, maxHeight: 150, fontSize: 16 * scale, lineHeight: 24 * scale }]}/>}
      <Text style={styles.footnote}>{t('Send shares this photo and question with OpenAI. No saved plan is attached. Forme does not save the photo.', '发送会将照片和问题交给 OpenAI，不附带已保存的计划。Forme 不保存照片。')}</Text>
      {(props.draft?.length ?? 0) > 2000 && <Message error text={t('Shorten your photo question to 2,000 characters. Your draft is kept.', '请把照片问题缩短至 2,000 字符以内，草稿仍然保留。')}/>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{props.draft === undefined && <Button title={t('Ask with photo', '发送照片提问')} disabled={blocked || !question.trim()} onPress={() => void analyze()}/>}<Button title={t('Replace', '替换')} secondary disabled={blocked} onPress={() => { setPhotoOnly(true); setMenu(true); }}/><Button title={t('Remove photo', '移除照片')} secondary disabled={blocked} onPress={() => replacePhoto(null)}/></View>
    </View>}
    {phase !== 'idle' && <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10 }}>
      {phase === 'recording' ? <MediaSymbol name="mic" color={colors.error}/> : <ActivityIndicator color={colors.accent}/>}
      <Text style={[styles.footnote, { flex: 1 }]}>{phase === 'recording' ? `${t('Recording', '录音中')} · ${Math.min(60, Math.floor(recorderState.durationMillis / 1000))} / 60s` : phase === 'transcribing' ? t('Turning your voice into a draft…', '正在将语音转为草稿…') : phase === 'analyzing' ? t('Looking at your photo…', '正在查看照片…') : t('Preparing…', '准备中…')}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Cancel media request', '取消语音或照片请求')} onPress={() => { cancel(); setError(''); }} style={{ minHeight: target, minWidth: target, justifyContent: 'center', paddingHorizontal: 8 }}><Text style={{ color: colors.accent }}>{t('Cancel', '取消')}</Text></Pressable>
    </View>}
    {props.children(splitAccessories ? accessory : <>{accessory}{voiceAccessory}</>, splitAccessories ? voiceAccessory : null, { hasPhoto: Boolean(photo), canSend: Boolean(photo && !blocked && (props.draft ?? question).trim() && (props.draft ?? question).trim().length <= 2000), send: () => void analyze() })}
    {(voice || speaking) && <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 8 }}><Text style={[styles.footnote, { flex: 1 }]}>{speaking ? t('Reading reply · full details stay above', '正在朗读 · 完整内容在上方') : t('Voice replies on · review your transcript before Send', '语音回复已开启 · 转写后确认再发送')}</Text><Pressable accessibilityRole="button" onPress={() => { speechRevision.current += 1; voiceRef.current = false; setVoice(false); setSpeaking(false); void Speech.stop().catch(() => {}); }} style={{ minHeight: target, minWidth: target, justifyContent: 'center', paddingHorizontal: 8 }}><Text style={{ color: colors.accent }}>{t('Turn off', '关闭')}</Text></Pressable></View>}
    <Message text={error} error/>
    <Modal transparent visible={menu} animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={() => setMenu(false)}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim }}><Pressable accessibilityRole="button" accessibilityLabel={t('Close chat tools', '关闭对话工具')} onPress={() => setMenu(false)} style={{ flex: 1 }}/><View accessibilityViewIsModal onAccessibilityEscape={() => setMenu(false)} style={{ borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '90%', backgroundColor: colors.card }}><ScrollView contentContainerStyle={{ padding: 24, paddingBottom: Math.max(24, insets.bottom + 12), gap: 8 }}>
        <Text accessibilityRole="header" style={styles.title}>{photoOnly ? t('Ask about a photo', '问问这张照片') : t('Add to your conversation', '为对话添加内容')}</Text>
        <Tool label={t('Take a photo', '拍照')} icon="camera" onPress={() => void pick('camera')}/><Tool label={t('Choose a photo', '选择照片')} icon="image" onPress={() => void pick('library')}/>
        {!photoOnly && <>
        <Tool label={t('Record a message', '录一段语音')} icon="mic" onPress={() => void startRecording()}/><Text style={[styles.footnote, { paddingHorizontal: 8 }]}>{t('Up to 60 seconds. OpenAI transcribes your recording; review the text before sending. Forme does not store the audio.', '最长 60 秒，由 OpenAI 转写；确认文字后再发送。Forme 不保存录音。')}</Text>
        <Tool label={t('Estimate & log a meal', '估算并记录饮食')} icon="camera" onPress={() => { setMenu(false); router.push({ pathname: '/today', params: { form: 'meal' } }); }}/>
        <Text style={[styles.footnote, { paddingHorizontal: 8 }]}>{t('Choose a meal photo, review calorie estimates and edit before saving.', '选择餐食照片，核对并修改热量估算后再保存。')}</Text>
        <Tool label={t('Update body measurements', '更新身体数据')} icon="body" onPress={() => { setMenu(false); callbacks.current.onBodyUpdate(); }}/>
        <Tool label={voice ? t('Turn voice replies off', '关闭语音回复') : t('Read new replies aloud', '朗读新回复')} icon="speaker" onPress={() => { speechRevision.current += 1; latestRead.current = props.latestReply?.id ?? null; voiceRef.current = !voice; setVoice(value => !value); if (voice) { void Speech.stop().catch(() => {}); setSpeaking(false); } setMenu(false); }}/>
        </>}
        <Button title={t('Close', '关闭')} secondary onPress={() => setMenu(false)}/>
      </ScrollView></View></View>
    </Modal>
  </View>;
  function Tool({ label, icon, onPress }: { label: string; icon: SymbolName; onPress: () => void }) { return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 56, paddingHorizontal: 14, backgroundColor: colors.surfaceContainer, borderRadius: 16 }}><MediaSymbol name={icon} color={colors.accent}/><Text style={{ fontSize: 16 * scale, color: colors.ink, flex: 1 }}>{label}</Text></Pressable>; }
}
type SymbolName = 'plus' | 'mic' | 'stop' | 'camera' | 'image' | 'body' | 'speaker';
function MediaSymbol({ name, color }: { name: SymbolName; color: string }) {
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Svg focusable={false} width={23} height={23} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    {name === 'plus' ? <Path d="M12 5V19M5 12H19"/> : name === 'mic' ? <><Rect x={9} y={3} width={6} height={12} rx={3}/><Path d="M5 11V12A7 7 0 0 0 19 12V11M12 19V22M8 22H16"/></> : name === 'stop' ? <Rect x={6} y={6} width={12} height={12} rx={3} fill={color}/> : name === 'camera' ? <><Path d="M3 7H7L9 4H15L17 7H21V20H3Z"/><Circle cx={12} cy={13} r={4}/></> : name === 'image' ? <><Rect x={3} y={3} width={18} height={18} rx={3}/><Circle cx={8} cy={8} r={1.5}/><Path d="M4 17L10 12L13 15L17 10L21 14"/></> : name === 'body' ? <><Circle cx={12} cy={4} r={2}/><Path d="M4 8L12 10L20 8M12 10V15M12 15L7 22M12 15L17 22"/></> : <><Path d="M3 9H7L12 5V19L7 15H3ZM16 8Q21 12 16 16M19 5Q26 12 19 19"/></>}
  </Svg></View>;
}
