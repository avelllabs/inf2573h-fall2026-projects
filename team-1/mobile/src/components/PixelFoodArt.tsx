import React from 'react';
import { Image } from 'react-native';
import { SvgXml } from 'react-native-svg';

import {
  APPLE_SVG,
  AVOCADO_SVG,
  BACON_SVG,
  BAGEL_SVG,
  BANANA_SVG,
  BERRIES_SVG,
  BEVERAGE_SVG,
  BREAD_SVG,
  BUTTER_SVG,
  CARROT_SVG,
  CHEESE_SVG,
  CONDIMENT_SVG,
  COTTAGE_CHEESE_SVG,
  DAIRY_SVG,
  EGG_SVG,
  GRAPE_SVG,
  GROUND_BEEF_SVG,
  LEFTOVERS_SVG,
  MEAT_SVG,
  MILK_SVG,
  OTHER_SVG,
  PRODUCE_SVG,
  RAW_CHICKEN_SVG,
  ROTISSERIE_CHICKEN_SVG,
  SPINACH_SVG,
  TOMATO_SVG,
  YOGURT_SVG,
} from '@/assets/pixelFoodArt';
import * as HandDrawn from '@/assets/pixelFoodArt';
import { FOOD_LIBRARY } from '@/assets/pixelFoodLibrary';
import { PAPER_ART, PLAY_ART } from '@/assets/themeArtPngs';
import { matchEnd } from '@/lib/foodMatch';
import { themeArtKey } from '@/lib/themeArt';
import { isPaper, useTheme } from '@/theme/theme';
import { FoodCategory } from '@/types/fridge';

// Category-level fallback, used only when no specific item match is found below.
const CATEGORY_SPRITES: Record<FoodCategory, string> = {
  dairy: MILK_SVG,
  cheese: CHEESE_SVG,
  produce: APPLE_SVG,
  meat: RAW_CHICKEN_SVG,
  bread: BREAD_SVG,
  egg: EGG_SVG,
  beverage: BEVERAGE_SVG,
  condiment: CONDIMENT_SVG,
  leftovers: LEFTOVERS_SVG,
  other: OTHER_SVG,
};

// Specific foods get their own sprite instead of sharing one generic
// category icon (e.g. a banana no longer renders as an apple). The hand-drawn
// sprites come first; the generated library in pixelFoodLibrary.ts adds the rest.
const SPECIFIC_SPRITES: { keywords: string[]; svg: string }[] = [
  { keywords: ['banana'], svg: BANANA_SVG },
  { keywords: ['grape'], svg: GRAPE_SVG },
  { keywords: ['carrot'], svg: CARROT_SVG },
  { keywords: ['tomato'], svg: TOMATO_SVG },
  { keywords: ['avocado'], svg: AVOCADO_SVG },
  { keywords: ['spinach'], svg: SPINACH_SVG },
  { keywords: ['berry', 'berries', 'mixed berries'], svg: BERRIES_SVG },
  { keywords: ['apple'], svg: APPLE_SVG },
  { keywords: ['cottage'], svg: COTTAGE_CHEESE_SVG },
  { keywords: ['yogurt', 'yoghurt', 'skyr'], svg: YOGURT_SVG },
  { keywords: ['butter', 'margarine'], svg: BUTTER_SVG },
  { keywords: ['milk', 'half & half', 'half and half', 'cream'], svg: MILK_SVG },
  { keywords: ['bagel'], svg: BAGEL_SVG },
  { keywords: ['ground beef', 'beef', 'mince'], svg: GROUND_BEEF_SVG },
  { keywords: ['bacon'], svg: BACON_SVG },
  { keywords: ['rotisserie'], svg: ROTISSERIE_CHICKEN_SVG },
  { keywords: ['chicken'], svg: RAW_CHICKEN_SVG },
  ...FOOD_LIBRARY.map(({ keywords, svg }) => ({ keywords, svg })),
];

// The main noun usually comes last ("chocolate milk", "butter chicken"), so the
// match that ends latest wins; ties go to the longer keyword ("peanut butter").
export function resolveSprite(category: FoodCategory, name?: string): string {
  if (name) {
    const lower = name.toLowerCase();
    let best: { end: number; length: number; svg: string } | null = null;
    for (const entry of SPECIFIC_SPRITES) {
      for (const keyword of entry.keywords) {
        const end = matchEnd(lower, keyword);
        if (end < 0) continue;
        const length = keyword.replace('*', '').length;
        if (!best || end > best.end || (end === best.end && length > best.length)) best = { end, length, svg: entry.svg };
      }
    }
    if (best) return best.svg;
  }
  return CATEGORY_SPRITES[category];
}

// Which exported PNG matches a food (see scripts/export-sprites.mjs). Same matching as the SVG above,
// so a widget or a notification shows the very sprite the fridge shows.
const SPRITE_KEYS = new Map<string, string>([
  [DAIRY_SVG, 'dairy'], [CHEESE_SVG, 'cheese'], [PRODUCE_SVG, 'produce'], [MEAT_SVG, 'meat'], [BREAD_SVG, 'bread'],
  [EGG_SVG, 'egg'], [BEVERAGE_SVG, 'beverage'], [CONDIMENT_SVG, 'condiment'], [LEFTOVERS_SVG, 'leftovers'], [OTHER_SVG, 'other'],
  [BANANA_SVG, 'banana'], [GRAPE_SVG, 'grape'], [CARROT_SVG, 'carrot'], [TOMATO_SVG, 'tomato'], [COTTAGE_CHEESE_SVG, 'cottage_cheese'],
  [BUTTER_SVG, 'butter'], [BAGEL_SVG, 'bagel'], [GROUND_BEEF_SVG, 'ground_beef'], [BACON_SVG, 'bacon'], [APPLE_SVG, 'apple'],
  [SPINACH_SVG, 'spinach'], [AVOCADO_SVG, 'avocado'], [BERRIES_SVG, 'berries'], [YOGURT_SVG, 'yogurt'], [MILK_SVG, 'milk'],
  [RAW_CHICKEN_SVG, 'raw_chicken'], [ROTISSERIE_CHICKEN_SVG, 'rotisserie_chicken'],
  ...FOOD_LIBRARY.map((sprite) => [sprite.svg, sprite.key] as [string, string]),
]);
export function spriteKeyFor(category: FoodCategory, name?: string): string {
  return SPRITE_KEYS.get(resolveSprite(category, name)) ?? 'other';
}

// Names for each sprite outside React Native, e.g. the Live Activity's image sets
// (scripts/live-activity-sprites.mjs uses the same naming).
const LIVE_ACTIVITY_KEYS = new Map<string, string>([
  ...Object.entries(HandDrawn).flatMap(([name, svg]) => (name.endsWith('_SVG') ? [[svg as string, `art_${name.slice(0, -4).toLowerCase()}`] as [string, string]] : [])),
  ...FOOD_LIBRARY.map(({ key, svg }) => [svg, `lib_${key}`] as [string, string]),
]);

export function spriteKey(category: FoodCategory, name?: string): string {
  return LIVE_ACTIVITY_KEYS.get(resolveSprite(category, name)) ?? 'art_other';
}

interface PixelFoodArtProps {
  category: FoodCategory;
  name?: string;
  size?: number;
}

// Pixel draws the sprite; Paper shows a riso print and Play a cartoon character of the same food.
export function PixelFoodArt({ category, name, size = 55 }: PixelFoodArtProps) {
  const theme = useTheme();
  if (theme.id !== 'pixel') {
    const art = isPaper(theme) ? PAPER_ART : PLAY_ART;
    return <Image source={art[themeArtKey(category, name)]} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />;
  }
  return <SvgXml xml={resolveSprite(category, name)} width={size} height={size} />;
}

export const FOOD_CATEGORIES: { value: FoodCategory; label: string }[] = [
  { value: 'dairy', label: 'Dairy' },
  { value: 'cheese', label: 'Cheese' },
  { value: 'produce', label: 'Produce' },
  { value: 'meat', label: 'Meat' },
  { value: 'bread', label: 'Bread' },
  { value: 'egg', label: 'Eggs' },
  { value: 'beverage', label: 'Beverage' },
  { value: 'condiment', label: 'Condiment' },
  { value: 'leftovers', label: 'Leftovers' },
  { value: 'other', label: 'Other' },
];
