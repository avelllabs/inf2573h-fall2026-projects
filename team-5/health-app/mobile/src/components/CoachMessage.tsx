import React from 'react';
import { Platform, Text, View } from 'react-native';
import { parseCoachInline, parseCoachMessage } from '../lib/coach-message';
import { useAppTheme, useThemeStyles } from '../theme';
import { useChatTextSize } from '../lib/use-chat-text-size';

export function CoachMessage({ text }: { text: string }) {
  const { colors } = useAppTheme();
  const { scale } = useChatTextSize();
  const ui = useThemeStyles(c => ({
    body: { fontSize: 16, lineHeight: 26, color: c.ink }, heading: { fontSize: 18, lineHeight: 27, fontWeight: '600' },
    code: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 13, lineHeight: 22, backgroundColor: c.surfaceContainer, padding: 12, borderRadius: 12 },
    marker: { color: c.accent, fontSize: 15, lineHeight: 26, minWidth: 22, textAlign: 'right' },
  } as const));
  const inline = (value: string) => parseCoachInline(value).map((span, index) => <Text key={index} style={span.kind === 'strong' ? { fontWeight: '600' } : span.kind === 'code' ? { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', backgroundColor: colors.surfaceContainer } : undefined}>{span.text}</Text>);
  return <View style={{ gap: 13 }}>{parseCoachMessage(text).map((block, index) => block.kind === 'list'
    ? <View key={index} style={{ gap: 7 }}>{block.items.map((item, itemIndex) => <View key={itemIndex} style={{ flexDirection: 'row', gap: 10 }}><Text style={[ui.marker, { fontSize: 15 * scale, lineHeight: 26 * scale }]}>{item.marker}</Text><Text selectable style={[ui.body, { flex: 1, fontSize: 16 * scale, lineHeight: 26 * scale }]}>{inline(item.text)}</Text></View>)}</View>
    : <Text key={index} selectable accessibilityRole={block.kind === 'heading' ? 'header' : undefined} style={[ui.body, block.kind === 'heading' && ui.heading, block.kind === 'code' && ui.code, { fontSize: (block.kind === 'heading' ? 18 : block.kind === 'code' ? 13 : 16) * scale, lineHeight: (block.kind === 'heading' ? 27 : block.kind === 'code' ? 22 : 26) * scale }]}>{block.kind === 'code' ? block.text : inline(block.text)}</Text>)}</View>;
}
