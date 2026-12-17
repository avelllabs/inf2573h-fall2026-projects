import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import { useI18n } from '../lib/i18n';
import { chatTextPoints, chatTextSizes, type ChatTextSize } from '../lib/chat-text-size';
import { useChatTextSize } from '../lib/use-chat-text-size';
import { useAppTheme } from '../theme';
import { Card, Message } from './ui';

export function ChatTextSizePreferences() {
  const { t } = useI18n(); const { colors, styles } = useAppTheme(); const setting = useChatTextSize();
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const labels: Record<ChatTextSize, string> = { small: t('Small', '小'), default: t('Default', '标准'), large: t('Large', '大'), extraLarge: t('Largest', '特大') };
  async function choose(size: ChatTextSize) { if (busy) return; setBusy(true); setError(''); try { await setting.setSize(size); } catch { setError(t('Text size could not be saved. Please try again.', '字号未能保存，请重试。')); } finally { setBusy(false); } }
  return <Card><Text style={styles.title}>{t('Chat text size', '对话字号')}</Text>
    <Text style={styles.footnote}>{t('Messages and your input use this size. Your device accessibility text size still applies.', '对话消息和输入框使用此字号，也会遵循设备的辅助功能字体设置。')}</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={t('Chat text size', '对话字号')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{chatTextSizes.map(size => <Pressable key={size} accessibilityRole="radio" accessibilityLabel={labels[size]} accessibilityState={{ checked: setting.size === size, disabled: busy || !setting.ready || !setting.account }} aria-checked={setting.size === size} disabled={busy || !setting.ready || !setting.account} onPress={() => void choose(size)} style={{ flex: 1, minWidth: 62, minHeight: 70, padding: 9, gap: 4, borderWidth: 1, borderColor: setting.size === size ? colors.accent : colors.line, backgroundColor: setting.size === size ? colors.accentContainer : colors.paper, borderRadius: 16, justifyContent: 'center', alignItems: 'center', opacity: 1 }}><Text style={{ fontSize: chatTextPoints[size], color: setting.size === size ? colors.onAccentContainer : colors.ink }}>Aa</Text><Text style={[styles.footnote, { textAlign: 'center', color: setting.size === size ? colors.onAccentContainer : colors.muted }]}>{labels[size]}</Text></Pressable>)}</View>
    <View style={{ padding: 14, borderRadius: 16, backgroundColor: colors.surfaceContainer }}><Text style={{ fontSize: setting.points, lineHeight: Math.round(setting.points * 1.6), color: colors.ink }}>{t('One small step today. Let’s make a plan that fits you.', '今天先迈出一小步，一起安排适合你的计划。')}</Text></View>
    <Text style={styles.footnote}>{t('Saved on this device for your account.', '为当前账号保存在此设备。')}</Text><Message text={error || (setting.error === 'load' ? t('Saved text size could not load. Choose a size to try again.', '已保存的字号暂时无法加载，可以重新选择字号。') : '')} error/>
  </Card>;
}
