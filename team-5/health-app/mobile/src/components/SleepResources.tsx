import React, { useState } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useI18n } from '../lib/i18n';
import { sleepArticles, type SleepArticle } from '../lib/sleep-education';
import { useAppTheme } from '../theme';

function SleepIllustration({ kind, color }: { kind: SleepArticle['illustration']; color: string }) {
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Svg width={42} height={42} viewBox="0 0 48 48" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      {kind === 'rhythm' ? <><Circle cx={24} cy={24} r={15}/><Path d="M24 14v11l7 4M24 6V3M42 24h3M6 24H3M24 42v3"/></> : null}
      {kind === 'room' ? <><Path d="M10 31V16M38 31V21H10M10 31h28v8M10 31v8M16 12h16M24 4v8M20 12l-3 5h14l-3-5"/><Rect x={13} y={22} width={10} height={6} rx={2}/></> : null}
      {kind === 'caffeine' ? <><Path d="M12 18h22v12c0 7-22 7-22 0V18ZM34 20h3c6 0 6 9 0 9h-3M9 39h29M18 6c-5 4 5 4 0 8M27 6c-5 4 5 4 0 8"/></> : null}
      {kind === 'quality' ? <><Path d="M10 16c7-8 21-8 28 0M10 24c7-8 21-8 28 0M10 32c7-8 21-8 28 0"/><Circle cx={24} cy={38} r={2}/></> : null}
      {kind === 'hours' ? <><Path d="M17 7h14M17 41h14M18 7v7c0 5 12 15 12 20v7M30 7v7c0 5-12 15-12 20v7M18 14h12M19 35h10"/></> : null}
      {kind === 'support' ? <><Path d="M24 37 9 23C-1 10 17 3 24 15 31 3 49 10 39 23L24 37Z"/><Path d="M15 23h6l3-6 4 12 3-6h4"/></> : null}
    </Svg>
  </View>;
}

/** Articles are bundled, original summaries; reading never requires sleep data or a network call. */
export function SleepResources() {
  const { t } = useI18n();
  const { colors, styles } = useAppTheme();
  const [article, setArticle] = useState<SleepArticle | null>(null);
  const [linkError, setLinkError] = useState(false);
  const close = () => { setArticle(null); setLinkError(false); };
  return <View style={layout.section}>
    <View style={layout.section}>
      <Text accessibilityRole="header" style={styles.title}>{t('A little sleep know-how', '关于睡眠，了解一点')}</Text>
      <Text style={styles.body}>{t('Small ideas to explore at your own pace. Read these anytime, even before your first record.', '按自己的节奏试着了解一些小方法。还没有记录，也可以随时阅读。')}</Text>
      <View style={[layout.tip, { backgroundColor: colors.soft }]}>
        <Text style={styles.label}>{t('One small step tonight', '今晚的一件小事')}</Text>
        <Text style={styles.body}>{t('Choose a quiet activity to help you wind down. A few pages of a book can be enough to begin.', '选一件安静的小事，给自己慢下来的时间。可以从读几页书开始。')}</Text>
      </View>
    </View>
    <View style={layout.list}>
      {sleepArticles.map(item => <Pressable key={item.id} accessibilityRole="button"
        accessibilityLabel={t(`Read: ${item.title.en}`, `阅读：${item.title.zh}`)}
        accessibilityHint={t('Opens the full article in Forme.', '在 Forme 内打开完整短文。')}
        onPress={() => { setLinkError(false); setArticle(item); }}
        style={({ pressed }) => [layout.articleCard, { backgroundColor: pressed ? colors.soft : colors.card, borderColor: colors.line }]}>
        <View style={[layout.illustration, { backgroundColor: colors.soft }]}><SleepIllustration kind={item.illustration} color={colors.accent}/></View>
        <View style={layout.cardText}><Text style={styles.label}>{t(item.title.en, item.title.zh)}</Text><Text style={styles.footnote}>{t(item.summary.en, item.summary.zh)}</Text><Text style={[styles.footnote, { color: colors.accent }]}>{t('1 min read', '约 1 分钟')} · {item.source.publisher}</Text></View>
        <Text style={[styles.body, { color: colors.accent }]} accessibilityElementsHidden importantForAccessibility="no">›</Text>
      </Pressable>)}
    </View>
    {/* No transition or automatic illustration motion: reduced-motion users get the same reading experience. */}
    <Modal visible={article !== null} animationType="none" presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'} onRequestClose={close}>
      <SafeAreaProvider><SafeAreaView style={[layout.screen, { backgroundColor: colors.paper }]}>
        {article ? <View style={layout.screen} accessibilityViewIsModal onAccessibilityEscape={close}>
          <View style={[layout.readerHeader, { borderColor: colors.line }]}>
            <Text style={styles.eyebrow}>{t('SLEEP LIBRARY', '睡眠知识')}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Close article', '关闭短文')} onPress={close} style={[layout.close, { backgroundColor: colors.soft }]}><Text style={[styles.label, { color: colors.ink }]}>{t('Done', '完成')}</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={layout.reader}>
            <View style={[layout.readerIllustration, { backgroundColor: colors.soft }]}><SleepIllustration kind={article.illustration} color={colors.accent}/></View>
            <Text accessibilityRole="header" style={[styles.title, layout.articleTitle]}>{t(article.title.en, article.title.zh)}</Text>
            <Text style={styles.footnote}>{t('Forme short read', 'Forme 睡眠短文')} · {t(`Reviewed ${article.checkedOn}`, `核对日期 ${article.checkedOn}`)}</Text>
            {article.paragraphs.map((paragraph, index) => <Text key={index} selectable style={[styles.body, { color: colors.ink }]}>{t(paragraph.en, paragraph.zh)}</Text>)}
            <View style={[layout.tip, { backgroundColor: colors.soft }]}><Text style={styles.label}>{t('Something to try', '可以试试')}</Text><Text style={styles.body}>{t(article.tryThis.en, article.tryThis.zh)}</Text></View>
            <Text style={styles.footnote}>{t('General education, not a diagnosis or a personal treatment plan. This article does not change your sleep target.', '一般知识，不是诊断或个人治疗方案。阅读不会改变你的睡眠目标。')}</Text>
            <View style={[layout.source, { borderColor: colors.line }]}>
              <Text style={styles.label}>{t('Source', '资料来源')} · {article.source.publisher}</Text>
              <Text selectable style={styles.footnote}>{article.source.title}</Text>
              <Pressable accessibilityRole="link" accessibilityLabel={t(`Open source from ${article.source.publisher} in your browser`, `在浏览器中打开 ${article.source.publisher} 原始资料`)} onPress={() => { setLinkError(false); void Linking.openURL(article.source.url).catch(() => setLinkError(true)); }} style={layout.sourceLink}>
                <Text style={[styles.label, { color: colors.accent, textDecorationLine: 'underline' }]}>{t('Read the original source ↗', '阅读原始资料 ↗')}</Text>
              </Pressable>
              {linkError ? <Text accessibilityRole="alert" style={[styles.footnote, { color: colors.error }]}>{t('The source could not open. The full Forme article is still available here.', '暂时无法打开来源，Forme 短文仍可在这里完整阅读。')}</Text> : null}
            </View>
          </ScrollView>
        </View> : null}
      </SafeAreaView></SafeAreaProvider>
    </Modal>
  </View>;
}

const layout = StyleSheet.create({
  section: { gap: 12 }, list: { gap: 10 }, screen: { flex: 1 },
  tip: { borderRadius: 18, padding: 16, gap: 6 },
  articleCard: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 20, padding: 14, gap: 12, minHeight: 104 },
  illustration: { width: 58, height: 66, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  cardText: { flex: 1, gap: 5 }, readerHeader: { minHeight: 64, paddingHorizontal: 20, paddingVertical: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, borderBottomWidth: 1 },
  close: { minHeight: 48, minWidth: 64, paddingHorizontal: 16, borderRadius: 24, justifyContent: 'center', alignItems: 'center' },
  reader: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: 24, paddingBottom: 44, gap: 20 },
  readerIllustration: { height: 92, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  articleTitle: { fontSize: 28, lineHeight: 36 }, source: { borderTopWidth: 1, paddingTop: 18, gap: 7 }, sourceLink: { minHeight: 48, justifyContent: 'center' },
});
