import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import type { NutritionFacts } from '../../../shared/nutrition';
import { recipeStateLabel, type RecipeIngredient } from '../../../shared/recipes';
import { searchFoods } from '../lib/food-search';
import { useI18n } from '../lib/i18n';
import { useAppTheme } from '../theme';
import { Button, Field, Message } from './ui';

/** Catalog selection never guesses a cooking yield or converts ml into grams. */
export function RecipeIngredientPicker({ onChoose, onClose }: { onChoose: (ingredient: Omit<RecipeIngredient, 'amount'>) => void; onClose: () => void }) {
  const { styles, colors } = useAppTheme(); const { t, language } = useI18n();
  const [query, setQuery] = useState(''); const [results, setResults] = useState<NutritionFacts[]>([]); const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [searched, setSearched] = useState(false);
  const [selected, setSelected] = useState<NutritionFacts | null>(null); const [state, setState] = useState<RecipeIngredient['state'] | null>(null);
  const request = useRef<AbortController | null>(null);
  const searchQuery = query.trim();
  const validQuery = searchQuery.length >= 3 && searchQuery.length <= 80 && searchQuery.split(/\s+/).length <= 8 && !/[\u0000-\u001f]/.test(searchQuery);
  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);
  async function search() {
    if (busy || !validQuery) return;
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setBusy(true); setError(''); setSelected(null); setResults([]); setSearched(false);
    try {
      const result = await searchFoods(searchQuery, language === 'zh' ? 'zh-CN' : 'en', controller.signal);
      if (request.current !== controller) return;
      setResults(result.foods); setTotal(result.total); setSearched(true);
    } catch (problem) { if (request.current === controller) setError(problem instanceof Error ? problem.message : t('Food search is unavailable.', '暂时无法搜索食材。')); }
    finally { if (request.current === controller) setBusy(false); }
  }
  const usableUnit = selected?.serving.unit === 'g' || selected?.serving.unit === 'ml' ? selected.serving.unit : null;
  return <View style={{ gap: 12, padding: 12, backgroundColor: colors.surfaceContainer, borderRadius: 16 }}>
    <Text style={styles.label}>{t('Find an ingredient', '查找食材')}</Text>
    <Field label={t('Ingredient name', '食材名称')} value={query} onChangeText={setQuery} disabled={busy} />
    <Text style={styles.footnote}>{t('Use 3–80 characters and up to 8 words, such as “rolled oats”.', '使用 3–80 个字符，最多 8 个词。')}</Text>
    <Button title={busy ? t('Searching…', '搜索中…') : t('Search food database', '搜索食材数据库')} disabled={busy || !validQuery} onPress={() => void search()} />
    <Message text={error} error />
    {searched && !results.length && <Text style={styles.footnote}>{t('No matching foods. Try another name or enter this ingredient manually.', '没有匹配结果，请尝试其他名称或手动填写。')}</Text>}
    {results.map((food, index) => <Pressable key={`${food.foodId}:${index}`} accessibilityRole="button" accessibilityState={{ selected: selected === food, disabled: busy }} disabled={busy} onPress={() => { setSelected(food); setState(food.state === 'unspecified' ? null : food.state); }} style={{ gap: 4, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line }}>
      <Text style={styles.label}>{food.name}</Text><Text style={styles.footnote}>{food.serving.amount} {food.serving.unit} · {food.state === 'unspecified' ? t('Preparation state not supplied', '未提供制作状态') : recipeStateLabel(food.state, language)}{selected === food ? ' · ✓' : ''}</Text>
    </Pressable>)}
    {searched && total > results.length && <Text style={styles.footnote}>{t(`Showing ${results.length} of ${total}; refine the food name for more specific results.`, `显示 ${total} 条中的 ${results.length} 条，可细化食材名称。`)}</Text>}
    {selected && <View style={{ gap: 10 }}>
      <Text style={styles.label}>{selected.name}</Text>
      {!usableUnit ? <Text style={styles.footnote}>{t('This product only provides a serving unit. Use a measured ingredient entry in g or ml, or add this product directly to a meal plan.', '该商品仅有“份”单位。请使用以 g 或 ml 计量的食材条目，或将该商品直接加入饮食计划。')}</Text> : <>
        <Text style={styles.footnote}>{t('Choose the state in which you will measure it. Enter the batch amount after adding.', '选择称量时的状态，添加后再填写整份菜谱用量。')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{(['raw', 'cooked', 'as_sold', 'prepared'] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: state === value }} onPress={() => setState(value)} style={{ paddingHorizontal: 10, minHeight: 48, justifyContent: 'center', borderWidth: 1, borderRadius: 12, borderColor: state === value ? colors.accent : colors.line, backgroundColor: state === value ? colors.soft : colors.card }}><Text style={styles.footnote}>{recipeStateLabel(value, language)}</Text></Pressable>)}</View>
        {state !== selected.state && <Text style={styles.footnote}>{t('This state differs from, or is not specified by, the source. Only the ingredient name is carried over; its nutrition link will not be used.', '该状态与来源不同，或来源未注明状态。仅使用食材名称，不关联其营养数值。')}</Text>}
        <Button title={t('Use this ingredient', '使用此食材')} disabled={!state} onPress={() => { if (state) onChoose({ name: selected.name, unit: usableUnit, state, kind: 'ingredient', food_id: state === selected.state ? selected.foodId : null }); }} />
      </>}
    </View>}
    <Button title={t('Close ingredient search', '关闭食材搜索')} secondary onPress={onClose} />
  </View>;
}
