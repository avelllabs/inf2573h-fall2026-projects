import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { decodeMeal, foodPlanNotes, recipeSteps } from '../lib/meal-editor';
import { recipeStateLabel, type QuantifiedRecipe } from '../../../shared/recipes';
import type { FoodPlanItem, NutritionFacts } from '../../../shared/nutrition';
import { useI18n } from '../lib/i18n';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { DishImage } from './DishImage';
import { getDishImageId } from '../lib/dish-images';
import { MEAL_SLOT_LABELS, mealSlotFromText } from '../lib/meal-slots';
import { Button } from './ui';
import { NutritionFactsTable } from './NutritionFactsTable';
import { lookupFood } from '../lib/food-search';
import { recipeNutrition } from '../lib/recipe-nutrition';
import { mealDisplayNotes, mealTemplateFacts } from '../../../shared/meal-catalog';
import { PlanFoodImage, hasPlanFoodImage } from './PlanFoodImage';
import { MotionPressable } from './MotionPressable';

export function MealRecipeDetails({ details, mealName, recipe: quantified, food, onAddToShopping, shoppingBusy = false }: {
  details: string; mealName?: string; recipe?: QuantifiedRecipe | null; food?: FoodPlanItem | null; onAddToShopping?: () => void; shoppingBusy?: boolean;
}) {
  const { styles } = useAppTheme(); const ui = useThemeStyles(createUiStyles);
  const { t, language } = useI18n(); const legacy = decodeMeal(details); const steps = quantified?.steps ?? recipeSteps(details);
  const recipe = quantified ?? legacy;
  const slot = mealSlotFromText(recipe?.slot);
  const dishImage = mealName ? getDishImageId(mealName) : null;
  if (food) return <View style={{ gap: 14 }}><Text style={styles.footnote}>{t('Planned food', '计划食物')}</Text><Text style={styles.label}>{t(`Current planned portion · ${food.quantity} ${food.unit}`, `当前计划份量 · ${food.quantity} ${food.unit}`)}</Text><NutritionFactsTable facts={food.facts} quantity={food.quantity} />{onAddToShopping && <Button title={shoppingBusy ? t('Adding…', '添加中…') : t('Add this food to shopping list', '此食品加入购物清单')} onPress={onAddToShopping} disabled={shoppingBusy} />}<Text style={styles.footnote}>{t('Earlier meal notes · use the current portion above', '原有餐食说明 · 份量以上方为准')}</Text><Text selectable style={styles.body}>{foodPlanNotes(details)}</Text><Text style={styles.footnote}>{t('This label is saved with the plan. It does not mark the meal eaten or add to your intake.', '该营养标签随计划保存，不代表已吃完，也不会自动增加摄入记录。')}</Text></View>;
  if (!recipe) return <View style={{ gap: 12 }}><NutritionUnavailable/><Text selectable style={styles.body}>{details}</Text>{!steps.length && <Text style={styles.footnote}>{t('No separate recipe has been added yet. Edit this meal to add ingredients and steps, or mark it as eating out.', '这餐还没有单独的菜谱，可编辑餐食添加食材和步骤，或设为外食。')}</Text>}</View>;
  return <View style={{ gap: 14 }}>
    <Text style={styles.footnote}>{slot ? t(...MEAL_SLOT_LABELS[slot]) : recipe.slot} · {recipe.mode === 'out' ? t('Eating out', '外食') : t('Home cooking', '自己做')}</Text>
    {mealName && hasPlanFoodImage(mealName, quantified) ? <PlanFoodImage name={mealName} recipe={quantified} width="100%" height={180} borderRadius={16}/> : dishImage && <DishImage dishId={dishImage} size={132} />}
    {quantified?.mode === 'home' ? <RecipeNutrition key={JSON.stringify(quantified)} recipe={quantified} name={mealName ?? 'Planned meal'}/> : <NutritionUnavailable/>}
    {quantified && <View style={ui.portion}><Text style={styles.label}>{t(`Makes ${quantified.servings} ${quantified.servings===1?'serving':'servings'} · Your portion ${quantified.portion_servings}`, `菜谱共 ${quantified.servings} 份 · 本餐 ${quantified.portion_servings} 份`)}</Text><Text style={styles.footnote}>{quantified.source === 'ai' ? t('AI-planned recipe · review portions, allergies and cooking directions before using.', 'AI 规划菜谱 · 使用前请核对份量、过敏原与制作说明。') : t('Amounts below are for the whole recipe.', '手动规划菜谱 · 下方数量为整份菜谱的食材总量。')}</Text></View>}
    {recipe.mode === 'home' && <>
      <Text style={styles.label}>{t('Ingredients · whole batch', '食材 · 菜谱总量')}</Text>
      {quantified ? <>
        {(['ingredient', 'seasoning'] as const).map(kind => {
          const ingredients = quantified.ingredients.filter(i => i.kind === kind);
          return ingredients.length ? <View key={kind} style={{ gap: 8 }}>{kind === 'seasoning' && <Text style={styles.label}>{t('Seasonings', '调料')}</Text>}{ingredients.map((i, index) => <View key={`${kind}:${index}`} style={ui.ingredient}><Text selectable style={[styles.body, { flex: 1, fontSize: 14 }]}>{i.name}</Text><View style={{ alignItems: 'flex-end', gap: 2 }}><Text style={ui.amount}>{i.amount} {i.unit}</Text><Text style={styles.footnote}>{recipeStateLabel(i.state, language)}</Text></View></View>)}</View> : null;
        })}
        <Text style={styles.footnote}>{t('g = weight · ml = volume. Preparation states shown above.', 'g 表示重量，ml 表示体积。生重、熟重和售卖状态分别保留；计划食材不代表已摄入。')}</Text>
        {onAddToShopping && <Button title={shoppingBusy ? t('Adding…', '添加中…') : t('Add this meal to shopping list', '本餐食材加入购物清单')} onPress={onAddToShopping} disabled={shoppingBusy} />}
        {onAddToShopping && <Text style={styles.footnote}>{t(`Adds ingredients for your ${quantified.portion_servings===1?'portion':quantified.portion_servings+' portions'}.`, `按本餐 ${quantified.portion_servings} 份添加食材。熟重会保留标注，不自动推算生重。`)}</Text>}
      </> : <><Text selectable style={styles.body}>{legacy?.ingredients}</Text><Text style={styles.footnote}>{t('This earlier recipe has text portions. Edit it to specify weights before adding a measured shopping list.', '这份旧菜谱使用文字份量。可编辑补充重量，再生成定量购物清单。')}</Text></>}
      <Text style={styles.label}>{t('How to make it', '制作步骤')}</Text>
      {steps.map((step, i) => <View key={i} style={ui.step}><View style={ui.number}><Text style={ui.numberText}>{i + 1}</Text></View><Text selectable style={[styles.body, { flex: 1, fontSize: 14, lineHeight: 22 }]}>{step}</Text></View>)}
    </>}
    {recipe.notes ? <Text selectable style={styles.body}>{mealDisplayNotes(recipe)}</Text> : null}
    {recipe.mode === 'out' && <Text style={styles.footnote}>{t('Restaurant meal — no preparation steps needed. Use a menu or product nutrition entry to record the actual meal.', '外食无需制作步骤；记录实际摄入时可选择菜单或商品营养条目。')}</Text>}
  </View>;
}
function NutritionUnavailable() {
  const {t} = useI18n(); const {styles} = useAppTheme();
  return <View style={{gap: 5}}><Text style={styles.label}>{t('Nutrition Facts', '营养信息')}</Text><Text style={styles.footnote}>{t('Nutrition unavailable. Add a sourced food label to this meal to include Calories and macros. Marking it eaten still records the meal.', '营养数据待补充。为这餐添加有来源的食物标签后可记录热量与营养素；仍可记录这餐已吃。')}</Text></View>;
}
function RecipeNutrition({recipe, name}: {recipe: QuantifiedRecipe; name: string}) {
  const {styles} = useAppTheme();
  const bundled = mealTemplateFacts(recipe);
  return bundled ? <View style={{gap: 8}}><NutritionFactsTable facts={bundled}/><Text style={styles.footnote}>Ingredient-based estimate for your planned portion. Brand differences and cooking losses are not estimated.</Text><Text style={styles.footnote}>Based on Canadian Nutrient File ingredient data.</Text><MotionPressable accessibilityRole="link" onPress={async () => { try { await Linking.openURL('https://food-nutrition.canada.ca/cnf-fce/'); } catch { Alert.alert('Could not open source', 'Please try opening the Canadian Nutrient File website again.'); } }} style={{minHeight: 48, justifyContent: 'center'}}><Text style={[styles.footnote, {textDecorationLine: 'underline'}]}>Canadian Nutrient File · source</Text></MotionPressable></View> : <LinkedRecipeNutrition recipe={recipe} name={name}/>;
}
function LinkedRecipeNutrition({recipe, name}: {recipe: QuantifiedRecipe; name: string}) {
  const {t} = useI18n(); const {styles, colors} = useAppTheme();
  const [foods, setFoods] = useState(new Map<string, NutritionFacts>()), [loading, setLoading] = useState(recipe.ingredients.some(ingredient => ingredient.food_id)), [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true; const controller = new AbortController();
    const ids = [...new Set(recipe.ingredients.flatMap(ingredient => ingredient.food_id ? [ingredient.food_id] : []))];
    if (!ids.length) return () => { active = false; controller.abort(); };
    async function load() {
      const found = new Map<string, NutritionFacts>(); let missing = false;
      // Bound concurrent lookup requests for a recipe with many linked ingredients.
      for (let index = 0; index < ids.length && active; index += 4) {
        const results = await Promise.allSettled(ids.slice(index, index + 4).map(id => lookupFood({id}, controller.signal)));
        results.forEach(result => { if (result.status === 'fulfilled' && result.value.food?.foodId) found.set(result.value.food.foodId, result.value.food); else missing = true; });
      }
      if (active) { setFoods(found); setFailed(missing); setLoading(false); }
    }
    void load(); return () => { active = false; controller.abort(); };
  }, [recipe, retry]);
  const result = recipeNutrition(name, recipe, foods);
  return <View style={{gap: 10}}>{loading ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading ingredient nutrition', '正在读取食材营养')}/> : result.available ? <><NutritionFactsTable facts={result.facts}/><Text style={styles.footnote}>{t('Calculated from linked ingredient sources for your planned portion. Preparation losses are not estimated.', '按已关联食材来源计算计划份量，不估算烹饪损失。')}</Text><Text selectable style={styles.footnote}>{result.facts.source.reference}</Text></> : <><NutritionUnavailable/>{result.total > 0 && <Text style={styles.footnote}>{t(`${result.matched} of ${result.total} ingredients have matching quantity and preparation data.`, `${result.total} 种食材中，${result.matched} 种有份量与加工状态匹配的数据。`)}</Text>}</>}{failed && <Button title={t('Retry nutrition lookup', '重试读取营养信息')} secondary onPress={() => { setFoods(new Map()); setFailed(false); setLoading(true); setRetry(value => value + 1); }}/>}</View>;
}
const createUiStyles = (colors: AppColors) => StyleSheet.create({
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 }, number: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.warningSoft, alignItems: 'center', justifyContent: 'center' }, numberText: { color: colors.ink, fontWeight: '600', fontSize: 12 },
  portion: { backgroundColor: colors.surfaceContainer, borderRadius: 16, padding: 12, gap: 6 },
  ingredient: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }, amount: { color: colors.ink, fontWeight: '600', fontSize: 15, lineHeight: 22, fontVariant: ['tabular-nums'] },
});
