import React from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import { dishImageCatalog, type DishImageEntry } from '../lib/dish-images';
import { useI18n } from '../lib/i18n';
import { useAppTheme } from '../theme';
import { DishImage } from './DishImage';

const cuisineLabels: Record<string, readonly [string, string]> = {
  'south asian': ['South Asian', '南亚风味'], korean: ['Korean', '韩式'],
  mediterranean: ['Mediterranean', '地中海风味'], western: ['Western', '西式'],
  chinese: ['Chinese', '中式'], japanese: ['Japanese', '日式'],
};

/** Selecting a suggestion fills a name only; it does not create a log or nutrition estimate. */
export function DishGallery({ onSelectName }: { onSelectName?: (name: string) => void }) {
  const { t } = useI18n();
  const { colors, styles } = useAppTheme();
  const renderDish = ({ item }: { item: DishImageEntry }) => {
    const name = t(item.titleEn, item.titleZh);
    const cuisine = item.cuisineTags.map(tag => {
      const labels = cuisineLabels[tag];
      return labels ? t(labels[0], labels[1]) : tag;
    }).join(' · ');
    const content = <>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><DishImage dishId={item.id} size={140}/></View>
      <Text style={[styles.label, layout.name]}>{name}</Text>
      <Text style={styles.footnote}>{cuisine}</Text>
    </>;
    if (!onSelectName) return <View style={[layout.card, { backgroundColor: colors.card, borderColor: colors.line }]}>{content}</View>;
    return <Pressable accessibilityRole="button" accessibilityLabel={t(`Use ${name}`, `使用菜名：${name}`)}
      accessibilityHint={t('Fills the meal name. Review the meal before saving.', '填入餐食名称，核对后再保存记录。')}
      onPress={() => onSelectName(name)} style={({ pressed }) => [layout.card, { backgroundColor: pressed ? colors.soft : colors.card, borderColor: colors.line }]}>
      {content}
    </Pressable>;
  };
  return <View style={layout.section}>
    <View style={layout.heading}><Text accessibilityRole="header" style={[styles.label, layout.headingText]}>{t('Inspiration for your table', '给餐桌一点灵感')}</Text><Text style={styles.footnote}>{dishImageCatalog.length}</Text></View>
    <Text style={styles.footnote}>{onSelectName ? t('Pick a name to start your record. Adjust it to what you ate.', '选一道菜开始记录，再按实际吃的内容修改。') : t('Explore a few ideas for your next meal.', '看看下一餐有哪些新灵感。')}</Text>
    <FlatList horizontal data={dishImageCatalog} keyExtractor={item => item.id} renderItem={renderDish}
      initialNumToRender={4} maxToRenderPerBatch={4} windowSize={3} showsHorizontalScrollIndicator
      contentContainerStyle={layout.list} keyboardShouldPersistTaps="handled"
      getItemLayout={(_, index) => ({ length: 166, offset: 166 * index, index })}/>
    <Text style={styles.footnote}>{t('AI-generated dish images. Ingredients, portions and nutrition may differ from your meal.', 'AI 生成的菜品图片，实际食材、份量和营养可能不同。')}</Text>
  </View>;
}

const layout = StyleSheet.create({
  section: { gap: 8 }, heading: { flexDirection: 'row', alignItems: 'center', gap: 8 }, headingText: { flex: 1 },
  list: { paddingBottom: 6 }, card: { width: 156, marginRight: 10, padding: 7, borderRadius: 19, borderWidth: 1, gap: 7 },
  name: { fontSize: 14, lineHeight: 19 },
});
