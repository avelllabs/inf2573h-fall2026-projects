import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Text, TextInput, useWindowDimensions, View, type TextStyle } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useI18n } from '../lib/i18n';
import { useAppleDesign } from '../lib/apple-design';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { useChatTextSize } from '../lib/use-chat-text-size';
import { MotionPressable } from './MotionPressable';

export type CoachComposerHandle = { focus: () => void };
type Props = {
  value: string;
  onChangeText: (value: string) => void;
  onSend: () => void;
  editable: boolean;
  canSend: boolean;
  busy: boolean;
  retry: boolean;
  leadingAccessory?: React.ReactNode;
  trailingAccessory?: React.ReactNode;
  sendAccessibilityLabel?: string;
};

// Both editors use the caller's single draft, including while a request is retried.
export const CoachComposer = forwardRef<CoachComposerHandle, Props>(function CoachComposer(
  { value, onChangeText, onSend, editable, canSend, busy, retry, leadingAccessory, trailingAccessory, sendAccessibilityLabel }, ref,
) {
  const { t } = useI18n();
  const { colors } = useAppTheme(); const composer = useThemeStyles(createComposerStyles);
  const { reducedMotion } = useAppleDesign();
  const { fontScale, height: windowHeight } = useWindowDimensions();
  const { scale } = useChatTextSize();
  const textSize = { fontSize: 16 * scale, lineHeight: 24 * scale };
  const [expanded, setExpanded] = useState(false);
  const [compactFocused, setCompactFocused] = useState(false);
  const [expandAvailable, setExpandAvailable] = useState(false);
  const [contentHeight, setContentHeight] = useState(28);
  const [restoreSelection, setRestoreSelection] = useState<{ start: number; end: number }>();
  const selection = useRef({ start: 0, end: 0 });
  const collapsedInput = useRef<TextInput>(null);
  const expandedInput = useRef<TextInput>(null);
  const returnFocus = useRef(false);
  const lineHeight = Math.ceil(24 * scale * fontScale);
  const minimum = lineHeight + 4;
  const maximum = Math.max(minimum, Math.min(lineHeight * 6 + 4, windowHeight * 0.22));
  const inputHeight = value ? Math.max(minimum, Math.min(maximum, contentHeight)) : minimum;
  const sendLabel = busy ? t('Working', '处理中') : sendAccessibilityLabel ?? (retry ? t('Retry message', '重试消息') : t('Send message', '发送消息'));

  useImperativeHandle(ref, () => ({ focus: () => (expanded ? expandedInput : collapsedInput).current?.focus() }), [expanded]);
  useEffect(() => {
    if (expanded || !returnFocus.current || Platform.OS === 'ios') return;
    returnFocus.current = false;
    const frame = requestAnimationFrame(() => collapsedInput.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [expanded]);

  function open() {
    setRestoreSelection({ start: Math.min(value.length, selection.current.start), end: Math.min(value.length, selection.current.end) });
    setExpanded(true);
  }
  function close() {
    setRestoreSelection({ start: Math.min(value.length, selection.current.start), end: Math.min(value.length, selection.current.end) });
    returnFocus.current = true;
    setExpanded(false);
  }
  function send() {
    if (!canSend) return;
    returnFocus.current = false;
    setExpanded(false);
    setExpandAvailable(false);
    onSend();
  }
  const inputProps = {
    accessibilityLabel: t('Message your coach', '给教练发消息'),
    placeholder: t('Message…', '说点什么…'),
    placeholderTextColor: colors.muted,
    multiline: true,
    value,
    onChangeText,
    editable,
    maxLength: 4000,
    textAlignVertical: 'top' as const,
    underlineColorAndroid: 'transparent',
    selectionColor: colors.accent,
  };

  const compactContent = <>
      {leadingAccessory && <View style={composer.accessories}>{leadingAccessory}</View>}
      <View style={[composer.inputColumn, !leadingAccessory && composer.withoutLeading]}>
        {Platform.OS === 'web' && <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={composer.measure}>
          {/* A natural-height mirror also shrinks after deletion; Web scrollHeight alone cannot. */}
          <Text onLayout={event => setContentHeight(Math.ceil(event.nativeEvent.layout.height))} style={[composer.inputText, textSize, composer.measureText]}>{(value || ' ') + '\u200b'}</Text>
        </View>}
        <TextInput {...inputProps} ref={collapsedInput} numberOfLines={Platform.OS === 'web' ? 1 : undefined}
          onFocus={() => { setCompactFocused(true); setExpandAvailable(true); }} onBlur={() => setCompactFocused(false)}
          selection={!expanded ? restoreSelection : undefined}
          onSelectionChange={event => { if (!expanded) { selection.current = event.nativeEvent.selection; setRestoreSelection(undefined); } }}
          onContentSizeChange={Platform.OS === 'web' ? undefined : event => setContentHeight(Math.ceil(event.nativeEvent.contentSize.height))}
          scrollEnabled={contentHeight >= maximum}
          style={[composer.inputText, textSize, composer.input, !editable && composer.inactiveInput, { height: inputHeight }, Platform.OS === 'web' && {
            overflowY: contentHeight > maximum ? 'auto' : 'hidden',
            transitionProperty: 'height', transitionDuration: reducedMotion ? '0ms' : '120ms', transitionTimingFunction: 'ease-out',
          } as TextStyle]}/>
      </View>
      <View style={composer.accessories}>
        {trailingAccessory}
        <MotionPressable accessibilityRole="button" accessibilityLabel={sendLabel} accessibilityState={{ disabled: !canSend, busy }} disabled={!canSend} onPress={send} style={[composer.send, !canSend && composer.disabled]}>
          {busy ? <ActivityIndicator size="small" color={colors.muted}/> : <ComposerIcon name={retry ? 'retry' : 'send'} color={canSend ? colors.onAccent : colors.muted}/>}
        </MotionPressable>
      </View>
    </>;
  const doneButton = <MotionPressable accessibilityRole="button" accessibilityLabel={t('Close full-screen input and keep draft', '收起全屏并保留草稿')} onPress={close} style={composer.headerButton}>
    <Text style={composer.headerButtonText}>{t('Done', '完成')}</Text>
  </MotionPressable>;

  return <>
    {(expandAvailable || Boolean(value)) && <View style={composer.expandRow}>
      {/* Keep this after focus so blurring the input cannot remove a button being pressed. */}
      <MotionPressable accessibilityRole="button" accessibilityLabel={t('Open full-screen input', '全屏输入')} accessibilityState={{ disabled: !editable }} disabled={!editable} onPress={open} style={composer.expandButton}>
        <ComposerIcon name="expand" color={colors.muted}/><Text style={composer.expandText}>{t('Expand', '展开')}</Text>
      </MotionPressable>
    </View>}
    <View style={[composer.bar, compactFocused && { borderColor: colors.accent }]}>{compactContent}</View>
    {value.length >= 3200 && <Text style={composer.compactCount}>{value.length}/4000</Text>}
    <Modal visible={expanded} presentationStyle="fullScreen" animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={close} onShow={() => expandedInput.current?.focus()} onDismiss={() => {
      if (returnFocus.current) { returnFocus.current = false; collapsedInput.current?.focus(); }
    }}>
      <SafeAreaProvider>
        <SafeAreaView style={composer.fullScreen} accessibilityViewIsModal onAccessibilityEscape={close}>
          <KeyboardAvoidingView style={composer.fullScreen} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
            <View style={composer.editorHeader}>
              {doneButton}
              <Text accessibilityRole="header" style={composer.editorTitle}>{t('Your message', '你的消息')}</Text>
              <Text style={composer.count}>{value.length}/4000</Text>
            </View>
            <TextInput {...inputProps} ref={expandedInput}
              selection={restoreSelection}
              onSelectionChange={event => { if (expanded) { selection.current = event.nativeEvent.selection; setRestoreSelection(undefined); } }}
              scrollEnabled style={[composer.inputText, composer.fullInput, textSize]}/>
            <View style={composer.editorFooter}>
              <Text style={composer.draftNote}>{t('Your draft stays when you close this.', '收起后，草稿仍会保留。')}</Text>
              <MotionPressable accessibilityRole="button" accessibilityLabel={sendLabel} accessibilityState={{ disabled: !canSend, busy }} disabled={!canSend} onPress={send} style={[composer.fullSend, !canSend && composer.disabled]}>
                <Text style={[composer.fullSendText, !canSend && composer.inactiveInput]}>{retry ? t('Retry', '重试') : t('Send', '发送')}</Text><ComposerIcon name={retry ? 'retry' : 'send'} color={canSend ? colors.onAccent : colors.muted}/>
              </MotionPressable>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  </>;
});

function ComposerIcon({name, color}:{name:'expand'|'send'|'retry';color:string}) {
  const d = name === 'expand' ? 'M9 4H4v5m0-5 6 6m5 10h5v-5m0 5-6-6' : name === 'retry' ? 'M19 8a8 8 0 1 0 1 7M19 3v5h-5' : 'M12 19V5m-6 6 6-6 6 6';
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Svg width={22} height={22} viewBox="0 0 24 24" fill="none" focusable={false}><Path d={d} stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"/></Svg></View>;
}

const createComposerStyles = (colors: AppColors, target:number) => ({
  bar: { flexDirection: 'row', alignItems: 'center', padding: 6, gap: 4, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 30, shadowColor: colors.shadow, shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  inputColumn: { flex: 1, minWidth: 0, minHeight: target, justifyContent: 'center', paddingVertical: 8 },
  withoutLeading: { marginLeft: 12 },
  inputText: { fontSize: 16, lineHeight: 24, color: colors.ink, paddingVertical: 2, paddingHorizontal: 0, includeFontPadding: false },
  input: { width: '100%', minWidth: 0, padding: 0, paddingVertical: 2, borderWidth: 0, backgroundColor: 'transparent',
    // CSS supports none; React Native's outlineStyle type only lists its native stroke styles.
    ...(Platform.OS === 'web' ? { outlineWidth: 0, outlineStyle: 'none' } as unknown as TextStyle : {}) },
  inactiveInput: { color: colors.muted },
  measure: { position: 'absolute', top: 0, left: 0, right: 0, opacity: 0 },
  measureText: Platform.OS === 'web' ? { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } as TextStyle : {},
  accessories: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', flexShrink: 0 },
  expandRow: { alignItems: 'flex-end' },
  expandButton: { minHeight: target, minWidth: target, flexDirection: 'row', gap: 6, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  expandText: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  send: { width: target, height: target, borderRadius: target / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  disabled: { opacity: 1, backgroundColor: colors.soft },
  compactCount: { fontSize: 12, color: colors.muted, textAlign: 'right', paddingRight: 10 },
  fullScreen: { flex: 1, minHeight: 0, backgroundColor: colors.paper },
  editorHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingHorizontal: 20, borderBottomWidth: 1, borderColor: colors.line },
  headerButton: { minHeight: target, minWidth: target, alignItems: 'center', justifyContent: 'center' },
  headerButtonText: { fontSize: 14, fontWeight: '500', color: colors.ink },
  editorTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '600', color: colors.ink },
  count: { fontSize: 12, color: colors.muted, minWidth: 54, textAlign: 'right', fontVariant: ['tabular-nums'] as TextStyle['fontVariant'] },
  fullInput: { flex: 1, minHeight: 0, marginHorizontal: 24, marginVertical: 20, borderWidth: 0, backgroundColor: 'transparent',
    ...(Platform.OS === 'web' ? { outlineStyle: 'solid', outlineWidth: 1, outlineColor: colors.accent, outlineOffset: 4 } as TextStyle : {}) },
  editorFooter: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 },
  draftNote: { flex: 1, fontSize: 12, lineHeight: 18, color: colors.muted },
  fullSend: { minHeight: target, borderRadius: target / 2, paddingHorizontal: 22, flexDirection:'row', gap:8, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.accent },
  fullSendText: { color: colors.onAccent, fontWeight: '600', fontSize: 14 },
} as const);
