import React, { useState } from 'react';
import { Image, View, type ImageSourcePropType } from 'react-native';
import type { QuantifiedRecipe } from '../../../shared/recipes';
import { getDishImageId } from '../lib/dish-images';
import { legacyMealImageIds, mealAtlasFrame, mealImageCell, mealImageId, recipeImageId } from '../lib/meal-images';
import { DishImage } from './DishImage';
import { useAppTheme } from '../theme';

const images: Record<string, ImageSourcePropType> = {
  'lemon chicken bowl': require('../../assets/forme/lemon-chicken.png'),
  'yogurt & berries': require('../../assets/forme/yogurt-berries.png'),
  'salmon & greens': require('../../assets/forme/salmon-greens.png'),
  'overnight oats': require('../../assets/forme/overnight-oats.jpg'),
  'overnight oats with berries and banana': require('../../assets/forme/overnight-oats.jpg'),
  'berry banana overnight oats': require('../../assets/forme/overnight-oats.jpg'),
  'chicken rice bowl': require('../../assets/forme/chicken-rice-bowl.jpg'),
  'chicken and brown rice bowl': require('../../assets/forme/chicken-rice-bowl.jpg'),
  'grilled chicken with brown rice and vegetables': require('../../assets/forme/chicken-rice-bowl.jpg'),
  'tofu rice bowl': require('../../assets/forme/tofu-rice-bowl.jpg'),
  'tofu and rice bowl': require('../../assets/forme/tofu-rice-bowl.jpg'),
  'tofu with rice and vegetables': require('../../assets/forme/tofu-rice-bowl.jpg'),
  'eggs on toast': require('../../assets/forme/eggs-toast.jpg'),
  'eggs and wholegrain toast': require('../../assets/forme/eggs-toast.jpg'),
  'eggs on wholegrain toast with tomatoes': require('../../assets/forme/eggs-toast.jpg'),
};
const key = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const photoNames: Record<string, string> = {'lemon-chicken-bowl':'lemon chicken bowl','yogurt-berries':'yogurt & berries','salmon-greens':'salmon & greens','overnight-oats':'overnight oats','chicken-rice-bowl':'chicken rice bowl','tofu-rice-bowl':'tofu rice bowl','eggs-toast':'eggs on toast'};
const atlases: Record<number, ImageSourcePropType> = {
  1: require('../../assets/forme/meals-atlas-01.png'),
  2: require('../../assets/forme/meals-atlas-02.png'),
  3: require('../../assets/forme/meals-atlas-03.png'),
  4: require('../../assets/forme/meals-atlas-04.png'),
  5: require('../../assets/forme/meals-atlas-05.png'),
};
const imageId = (name: string, recipe?: QuantifiedRecipe | null) => recipeImageId(recipe) ?? mealImageId(name);
/** Only full-bleed reviewed sources qualify for a hero; legacy square art stays in compact rows. */
export function hasPlanFoodImage(name: string, recipe?: QuantifiedRecipe | null) { const id=imageId(name,recipe); return Object.hasOwn(images,key(name)) || Boolean(id && (photoNames[id] || mealImageCell(id))); }
/** Exact dish-name imagery illustrates appearance, never ingredient or nutrition evidence. */
export function PlanFoodImage({name,recipe,width=76,height=76,borderRadius=16}:{name:string;recipe?:QuantifiedRecipe|null;width?:number|`${number}%`;height?:number;borderRadius?:number}) {
  const { colors } = useAppTheme(); const [measuredWidth,setMeasuredWidth]=useState(typeof width==='number'?width:height);
  const id=imageId(name,recipe), cell=id?mealImageCell(id):null;
  const source = (id && photoNames[id] ? images[photoNames[id]] : undefined) ?? images[key(name)];
  const dishId = id && legacyMealImageIds.has(id) ? id : getDishImageId(name);
  if (cell) return <View accessible accessibilityRole="image" accessibilityLabel={`Illustrative image: ${name}`} onLayout={event=>setMeasuredWidth(event.nativeEvent.layout.width)} style={{width,height,borderRadius,overflow:'hidden',backgroundColor:colors.soft}}><Image source={atlases[cell.atlas]} accessible={false} resizeMode="stretch" fadeDuration={0} style={{position:'absolute',...mealAtlasFrame(measuredWidth,height,cell.row,cell.column)}}/></View>;
  if (source) return <Image source={source} resizeMode="cover" accessibilityLabel={`Illustrative image: ${name}`} style={{width,height,borderRadius,backgroundColor:colors.soft}}/>;
  return <View style={{width,height,borderRadius,overflow:'hidden',alignItems:'center',justifyContent:'center',backgroundColor:colors.soft}}><DishImage dishId={dishId??undefined} size={height}/></View>;
}
