import React from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { dishImageCatalog } from '../lib/dish-images';
import { useI18n } from '../lib/i18n';
import { useAppTheme } from '../theme';

// Literal requires keep every reviewed asset discoverable by Metro on all platforms.
const images: Readonly<Record<string, ImageSourcePropType>> = {
  'chana-masala-bowl': require('../../assets/food/chana-masala-bowl.png'),
  'mushroom-bibimbap': require('../../assets/food/mushroom-bibimbap.png'),
  'vegetable-japchae': require('../../assets/food/vegetable-japchae.png'),
  'herb-falafel-bowl': require('../../assets/food/herb-falafel-bowl.png'),
  'mushroom-ginger-congee': require('../../assets/food/mushroom-ginger-congee.png'),
  'seasonal-ratatouille': require('../../assets/food/seasonal-ratatouille.png'),
  'roasted-vegetable-hummus': require('../../assets/food/roasted-vegetable-hummus.png'),
  'mushroom-onigiri': require('../../assets/food/mushroom-onigiri.png'),
  'vegetable-bean-minestrone': require('../../assets/food/vegetable-bean-minestrone.png'),
  'herb-tomato-tabbouleh': require('../../assets/food/herb-tomato-tabbouleh.png'),
  'tofu-seaweed-miso': require('../../assets/food/tofu-seaweed-miso.png'),
  'mushroom-soba-soup': require('../../assets/food/mushroom-soba-soup.png'),
  'tomato-cucumber-gazpacho': require('../../assets/food/tomato-cucumber-gazpacho.png'),
  'potato-dosa': require('../../assets/food/potato-dosa.png'),
  'sesame-edamame': require('../../assets/food/sesame-edamame.png'),
  'cauliflower-potato-aloo-gobi': require('../../assets/food/cauliflower-potato-aloo-gobi.png'),
  'roasted-vegetable-couscous': require('../../assets/food/roasted-vegetable-couscous.png'),
  'lentil-dal-bhat': require('../../assets/food/lentil-dal-bhat.png'),
  'vegetable-fried-rice': require('../../assets/food/vegetable-fried-rice.png'),
};

export function DishImage({ dishId, size = 64 }: { dishId?: string; size?: number }) {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const dimension = Number.isFinite(size) && size > 0 ? size : 64;
  const dish = dishImageCatalog.find(item => item.id === dishId);
  const source = dish ? images[dish.id] : undefined;
  if (!dish || !source) return <View accessibilityLabel={t('No dish image', '暂无菜品图片')} style={[layout.placeholder, { width: dimension, height: dimension, backgroundColor: colors.soft }]}>
    <Svg width={dimension * 0.55} height={dimension * 0.55} viewBox="0 0 48 48" fill="none" stroke={colors.muted} strokeWidth={1.7} strokeLinecap="round"><Circle cx={24} cy={24} r={13}/><Circle cx={24} cy={24} r={8}/><Path d="M4 10v10c0 4 6 4 6 0V10M7 10v28M41 10v28M41 10c-5 4-5 12 0 14"/></Svg>
  </View>;
  return <Image source={source} accessibilityLabel={t('AI-generated image: ' + dish.titleEn, 'AI 生成图片：' + dish.titleZh)} accessible
    resizeMode="cover" resizeMethod="resize" fadeDuration={0} style={[layout.image, { width: dimension, height: dimension, backgroundColor: colors.soft }]}/>;
}

const layout = StyleSheet.create({ image: { borderRadius: 14 }, placeholder: { borderRadius: 14, alignItems: 'center', justifyContent: 'center' } });
