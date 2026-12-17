import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import type { Plan } from '../lib/api';
import type { StructuredPlan } from '../../../shared/coach';
import { validateFoodPlanItem } from '../../../shared/nutrition';
import { recipeStateLabel, validateRecipe, type QuantifiedRecipe, type RecipeIngredient } from '../../../shared/recipes';
import { localDate, parseLocalDate } from '../lib/journal-data';
import { MEAL_SLOT_LABELS, type MealSlot } from '../lib/meal-slots';
import { decodeMeal, foodPlanDetails, foodPlanNotes, mealInstructions, mealPlanNotes, parseMealMinutes } from '../lib/meal-editor';
import { useI18n } from '../lib/i18n';
import { Button, Card, Field } from './ui';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { RecipeIngredientPicker } from './RecipeIngredientPicker';

type IngredientDraft = Omit<RecipeIngredient, 'amount'> & { amount: string };
type RecipeDraft = Omit<QuantifiedRecipe, 'ingredients' | 'servings' | 'portion_servings'> & { servings: string; portion_servings: string; ingredients: IngredientDraft[] };
type Item = StructuredPlan['items'][number];
type Draft = { key: number; label: string; day: string; minutes: string; recipe: RecipeDraft; legacy: string | null; food?: Item['food']; foodQuantity: string; foodCleared: boolean };
const emptyRecipe = (slot: string): RecipeDraft => ({ schema_version: 1, mode: 'home', source: 'manual', slot, servings: '1', portion_servings: '1', ingredients: [], steps: [], notes: '' });
const draftRecipe = (r: QuantifiedRecipe): RecipeDraft => ({ ...r, servings: String(r.servings), portion_servings: String(r.portion_servings), ingredients: r.ingredients.map(i => ({ ...i, amount: String(i.amount) })), steps: [...r.steps] });
function measured(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) throw new Error('Use a quantity with up to two decimal places.');
  return Number(value);
}
export function MealPlanEditor({ initial, busy, onSave, onCancel, defaultDate, defaultSlot }: { initial: Plan; busy: boolean; onSave: (plan: Plan) => void; onCancel: () => void; defaultDate?: string; defaultSlot?: MealSlot }) {
  const { styles } = useAppTheme(); const ui = useThemeStyles(createUiStyles); const { t, language } = useI18n();
  const serial = useRef(initial.structured_payload?.items.length ?? 0);
  const [title, setTitle] = useState(initial.title); const [notes, setNotes] = useState(() => mealPlanNotes(initial.instructions));
  const [items, setItems] = useState<Draft[]>(() => initial.structured_payload?.items.map((item, index) => ({
    key: index, label: item.label, day: item.day, minutes: item.minutes == null ? '' : String(item.minutes),
    recipe: item.recipe ? draftRecipe(item.recipe) : emptyRecipe(decodeMeal(item.details)?.slot ?? item.label),
    legacy: item.recipe ? null : item.details, food: item.food, foodQuantity: item.food ? String(item.food.quantity) : '', foodCleared: false,
  })) ?? []);
  const [open, setOpen] = useState<number | null>(null); const [extra, setExtra] = useState(() => Boolean(mealPlanNotes(initial.instructions).trim()));
  const [ingredientSearch, setIngredientSearch] = useState<number | null>(null);
  function patch(key: number, value: Partial<Draft>) { setItems(rows => rows.map(row => row.key === key ? { ...row, ...value } : row)); }
  function patchRecipe(item: Draft, value: Partial<RecipeDraft>) { patch(item.key, { recipe: { ...item.recipe, ...value, source: 'manual' } }); }
  function ingredient(item: Draft, index: number, value: Partial<IngredientDraft>) {
    patchRecipe(item, { ingredients: item.recipe.ingredients.map((row, i) => i === index ? { ...row, ...value, ...('name' in value || 'state' in value || 'unit' in value ? { food_id: null } : {}) } : row) });
  }
  function add(example?: 'oats' | 'chickpeas') {
    const selectedSlot = initial.version === 0 && items.length === 0 ? defaultSlot : undefined;
    const key = ++serial.current; const recipe = emptyRecipe(selectedSlot ? t(...MEAL_SLOT_LABELS[selectedSlot]) : t('Breakfast', '早餐')); let label = '';
    if (example === 'oats') {
      label = t('Berry overnight oats', '莓果隔夜燕麦');
      recipe.ingredients = [
        { name: t('Rolled oats', '燕麦片'), amount: '50', unit: 'g', state: 'as_sold', kind: 'ingredient', food_id: null },
        { name: t('Milk or a suitable alternative', '牛奶或适合的替代饮品'), amount: '120', unit: 'ml', state: 'as_sold', kind: 'ingredient', food_id: null },
        { name: t('Plain yogurt', '原味酸奶'), amount: '80', unit: 'g', state: 'as_sold', kind: 'ingredient', food_id: null },
        { name: t('Berries', '莓果'), amount: '80', unit: 'g', state: 'raw', kind: 'ingredient', food_id: null },
      ];
      recipe.steps = [t('Mix the oats, milk and yogurt in a clean covered container.', '在干净的带盖容器中混合燕麦片、牛奶和酸奶。'), t('Refrigerate overnight until the oats soften.', '冷藏一夜，让燕麦变软。'), t('Wash the berries and add them before serving.', '食用前洗净莓果并加入。')];
    }
    if (example === 'chickpeas') {
      label = t('Chickpea & vegetable bowl', '鹰嘴豆蔬菜碗'); if (!selectedSlot) recipe.slot = t('Lunch', '午餐');
      recipe.ingredients = [
        { name: t('Chickpeas, canned, drained', '罐装鹰嘴豆（沥干）'), amount: '150', unit: 'g', state: 'prepared', kind: 'ingredient', food_id: null },
        { name: t('Cucumber', '黄瓜'), amount: '100', unit: 'g', state: 'raw', kind: 'ingredient', food_id: null },
        { name: t('Tomato', '番茄'), amount: '100', unit: 'g', state: 'raw', kind: 'ingredient', food_id: null },
        { name: t('Mixed leaves', '生菜'), amount: '40', unit: 'g', state: 'raw', kind: 'ingredient', food_id: null },
        { name: t('Lemon juice', '柠檬汁'), amount: '15', unit: 'ml', state: 'prepared', kind: 'seasoning', food_id: null },
        { name: t('Olive oil', '橄榄油'), amount: '5', unit: 'ml', state: 'as_sold', kind: 'seasoning', food_id: null },
      ];
      recipe.steps = [t('Drain and rinse the chickpeas. Wash and chop the vegetables.', '沥干并冲洗鹰嘴豆，洗净蔬菜后切块。'), t('Combine the chickpeas and vegetables in a bowl.', '将鹰嘴豆和蔬菜放入碗中。'), t('Add the measured lemon juice and olive oil; toss and serve.', '加入上述份量的柠檬汁和橄榄油，拌匀食用。')];
    }
    setItems(rows => [...rows, { key, label, day: defaultDate && parseLocalDate(defaultDate) ? defaultDate : localDate(), minutes: '', recipe, legacy: null, foodQuantity: '', foodCleared: false }]); setOpen(key);
  }
  let savedPlan: Plan | null = null; let validation = '';
  try {
    if (!title.trim() || title.length > 120 || items.length > 30) throw new Error();
    if (!items.length) {
      if (initial.structured_payload || !notes.trim() || notes.length > 10000) throw new Error();
      savedPlan = { ...initial, title: title.trim(), instructions: notes, structured_payload: null };
    } else {
      const schedule: Item[] = items.map(item => {
        if (!item.label.trim() || item.label.length > 160 || !item.day.trim() || item.day.length > 160) throw new Error();
        const minutes = parseMealMinutes(item.minutes);
        if (item.legacy !== null) {
          if (!item.legacy.trim() || item.legacy.length > 2000) throw new Error();
          const food = item.food ? { ...item.food, quantity: measured(item.foodQuantity) } : undefined;
          if (food && !validateFoodPlanItem(food)) throw new Error();
          const details = food && food.quantity !== item.food?.quantity ? foodPlanDetails(food, foodPlanNotes(item.legacy), language) : item.legacy;
          return { label: item.label.trim(), day: item.day.trim(), details, minutes, ...(food ? { food } : {}) };
        }
        const recipe = validateRecipe({ ...item.recipe, servings: measured(item.recipe.servings), portion_servings: measured(item.recipe.portion_servings),
          ingredients: item.recipe.mode === 'out' ? [] : item.recipe.ingredients.map(i => ({ ...i, amount: measured(i.amount) })), steps: item.recipe.mode === 'out' ? [] : item.recipe.steps });
        return { label: item.label.trim(), day: item.day.trim(), minutes, recipe,
          details: t(`${recipe.slot} · ${recipe.mode === 'out' ? 'Eating out' : 'Quantified recipe'} · ${recipe.portion_servings} of ${recipe.servings} servings`, `${recipe.slot} · ${recipe.mode === 'out' ? '外食' : '定量菜谱'} · 本餐 ${recipe.portion_servings} 份，共 ${recipe.servings} 份`) };
      });
      savedPlan = { ...initial, title: title.trim(), instructions: mealInstructions(schedule, notes, language), structured_payload: {
        schema_version: 1, period: initial.structured_payload?.period ?? t('Daily meals', '每日餐食'), time_commitment: initial.structured_payload?.time_commitment ?? t('Preparation time per meal', '每餐分别安排准备时间'),
        expectations: initial.structured_payload?.expectations ?? t('Meals you enjoy, with room to adjust.', '选择喜欢的餐食，留出调整空间。'), items: schedule } };
      if (JSON.stringify(savedPlan.structured_payload).length > 70000) throw new Error('This plan is too long.');
    }
  } catch (problem) {
    validation = problem instanceof Error && problem.message.includes('too long') ? t('This plan is too long. Shorten the notes or split it into smaller plans.', '计划过长，请精简备注或拆分成较小的计划。')
      : t('Add a title and meal. For home cooking, set every ingredient quantity and state, batch servings, your portion and preparation steps. Use g or ml; amounts allow two decimal places.', '填写计划与餐食名称。自己做饭时，请填写每项食材数量与状态、菜谱份数、本餐份数及制作步骤。单位使用 g 或 ml，最多两位小数。');
  }
  return <Card>
    <Text style={styles.title}>{initial.version ? t('Edit meal plan', '编辑饮食计划') : t('Build your day of meals', '安排一天的餐食')}</Text>
    <Field label={t('Plan title', '计划名称')} value={title} onChangeText={setTitle} disabled={busy} />
    <Text style={styles.footnote}>{t(`${items.length} meals · planned portions, not logged intake`, `${items.length} 餐 · 保存计划份量，不自动记录摄入`)}</Text>
    {items.map((item, index) => <View key={item.key} style={ui.item}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === item.key }} onPress={() => setOpen(open === item.key ? null : item.key)} style={ui.heading}>
        <Text style={ui.number}>{String(index + 1).padStart(2, '0')}</Text><View style={{ flex: 1 }}><Text style={styles.label}>{item.label || t('Name this meal', '给这餐起个名字')}</Text><Text style={styles.footnote}>{item.recipe.slot} · {item.day}</Text></View><Text style={styles.label}>{open === item.key ? '−' : '+'}</Text>
      </Pressable>
      {open === item.key && <>
        <Field label={t('Dish / meal name', '菜品／餐食名称')} value={item.label} onChangeText={label => patch(item.key, { label, ...(item.food && label !== item.label ? { food: undefined, foodCleared: true } : {}) })} disabled={busy} />
        {item.foodCleared && <Text style={styles.footnote}>{t('Changing the food name removed its previous nutrition link. Search the new food to attach the matching label.', '更改食物名称后已移除原营养关联。可重新搜索该食物，添加对应营养标签。')}</Text>}
        <Field label={t('Date or day (YYYY-MM-DD)', '日期或天数（YYYY-MM-DD）')} value={item.day} onChangeText={day => patch(item.key, { day })} disabled={busy} />
        {item.food && <><Field label={t(`Planned quantity (${item.food.unit})`, `计划份量（${item.food.unit}）`)} value={item.foodQuantity} onChangeText={foodQuantity => patch(item.key, { foodQuantity })} numeric disabled={busy} /><Text style={styles.footnote}>{t('The original nutrition snapshot stays attached. Changing the food name or converting to a recipe removes that link.', '保留原食品的营养快照。更改名称或转为菜谱时会移除原关联。')}</Text></>}
        {item.legacy !== null ? <>
          <Text style={styles.footnote}>{t('Existing instructions are preserved. Quantify this recipe when you are ready; no weights are guessed from old text.', '原有说明完整保留。可补充定量菜谱，系统不会猜测旧文字中的食材重量。')}</Text>
          <Field label={t('Existing meal instructions', '原有餐食说明')} value={item.legacy} onChangeText={legacy => patch(item.key, { legacy })} multiline disabled={busy} />
          <Button title={t('Add measured ingredients', '补充定量食材')} secondary disabled={busy} onPress={() => {
            const previous = decodeMeal(item.legacy ?? '');
            patch(item.key, { legacy: null, food: undefined, foodCleared: Boolean(item.food), recipe: { ...item.recipe, source: 'manual', mode: previous?.mode ?? 'home', slot: previous?.slot ?? item.recipe.slot,
              steps: previous?.steps ?? [], notes: previous ? [previous.ingredients, previous.notes].filter(Boolean).join('\n') : item.legacy ?? '' } });
          }} />
        </> : <>
          <Field label={t('Meal of the day', '餐次（早餐／午餐／晚餐等）')} value={item.recipe.slot} onChangeText={slot => patchRecipe(item, { slot })} disabled={busy} />
          <View style={styles.row}>{(['home', 'out'] as const).map(mode => <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ checked: item.recipe.mode === mode }} disabled={busy} onPress={() => patchRecipe(item, { mode })} style={[ui.choice, item.recipe.mode === mode && ui.selected]}><Text style={styles.label}>{mode === 'home' ? t('Cook at home', '自己做') : t('Eat out', '外食')}</Text></Pressable>)}</View>
          <View style={styles.row}><View style={{ flex: 1 }}><Field label={t('Batch servings', '菜谱总份数')} value={item.recipe.servings} onChangeText={servings => patchRecipe(item, { servings })} numeric disabled={busy} /></View><View style={{ flex: 1 }}><Field label={t('This meal servings', '本餐份数')} value={item.recipe.portion_servings} onChangeText={portion_servings => patchRecipe(item, { portion_servings })} numeric disabled={busy} /></View></View>
          {item.recipe.mode === 'home' && <>
            <Text style={styles.label}>{t('Ingredients & seasonings · whole batch', '食材与调料 · 整份菜谱用量')}</Text>
            <Text style={styles.footnote}>{t('Weigh solids in g; measure liquids in g or ml. Specify raw, cooked or package state for each item, including oil, salt and sauces.', '固体按 g 称重；液体可用 g 或 ml。每项注明生重、熟重或售卖状态，油、盐与酱料也单独填写。')}</Text>
            {item.recipe.ingredients.map((row, i) => <View key={i} style={ui.ingredient}>
              <Field label={t(`Ingredient ${i + 1}`, `食材 ${i + 1}`)} value={row.name} onChangeText={name => ingredient(item, i, { name })} disabled={busy} />
              <View style={styles.row}><View style={{ flex: 1 }}><Field label={t('Amount', '数量')} value={row.amount} onChangeText={amount => ingredient(item, i, { amount })} numeric disabled={busy} /></View>{(['g', 'ml'] as const).map(unit => <Pressable key={unit} accessibilityRole="radio" accessibilityLabel={`${row.name || i + 1} ${unit}`} accessibilityState={{ checked: row.unit === unit }} disabled={busy} onPress={() => ingredient(item, i, { unit })} style={[ui.smallChoice, row.unit === unit && ui.selected]}><Text style={styles.label}>{unit}</Text></Pressable>)}</View>
              <View style={ui.wrap}>{(['raw', 'cooked', 'as_sold', 'prepared'] as const).map(state => <Pressable key={state} accessibilityRole="radio" accessibilityLabel={`${row.name || i + 1} ${recipeStateLabel(state, language)}`} accessibilityState={{ checked: row.state === state }} disabled={busy} onPress={() => ingredient(item, i, { state })} style={[ui.smallChoice, row.state === state && ui.selected]}><Text style={styles.footnote}>{recipeStateLabel(state, language)}</Text></Pressable>)}</View>
              <View style={styles.row}><Pressable accessibilityRole="checkbox" accessibilityState={{ checked: row.kind === 'seasoning' }} disabled={busy} onPress={() => ingredient(item, i, { kind: row.kind === 'seasoning' ? 'ingredient' : 'seasoning' })} style={ui.smallChoice}><Text style={styles.footnote}>{row.kind === 'seasoning' ? '✓ ' : ''}{t('Seasoning / oil / sauce', '调料／油／酱汁')}</Text></Pressable><Button title={t('Remove', '移除')} secondary disabled={busy} onPress={() => patchRecipe(item, { ingredients: item.recipe.ingredients.filter((_, n) => n !== i) })} /></View>
            </View>)}
            <Button title={t('+ Ingredient or seasoning', '+ 食材或调料')} secondary disabled={busy || item.recipe.ingredients.length >= 40} onPress={() => patchRecipe(item, { ingredients: [...item.recipe.ingredients, { name: '', amount: '', unit: 'g', state: 'raw', kind: 'ingredient', food_id: null }] })} />
            <Button title={t('+ Find ingredient in database', '+ 从数据库查找食材')} secondary disabled={busy || item.recipe.ingredients.length >= 40} onPress={() => setIngredientSearch(item.key)} />
            {ingredientSearch === item.key && <RecipeIngredientPicker onClose={() => setIngredientSearch(null)} onChoose={value => { if (item.recipe.ingredients.length < 40) patchRecipe(item, { ingredients: [...item.recipe.ingredients, { ...value, amount: '' }] }); setIngredientSearch(null); }} />}
            <Field label={t('Preparation steps (one per line)', '制作步骤（每行一步）')} value={item.recipe.steps.join('\n')} onChangeText={value => patchRecipe(item, { steps: value.split('\n') })} multiline disabled={busy} />
          </>}
          {item.recipe.mode === 'out' && <Text style={styles.footnote}>{t('Eating out stores your order notes without cooking ingredients or steps.', '外食保存点单备注，不保存烹饪食材或制作步骤。')}</Text>}
          <Field label={item.recipe.mode === 'out' ? t('Restaurant / order notes', '餐厅／点单备注') : t('Meal notes (optional)', '餐食备注（可选）')} value={item.recipe.notes} onChangeText={value => patchRecipe(item, { notes: value })} multiline disabled={busy} />
        </>}
        <Field label={t('Preparation time (minutes, optional)', '准备时长（分钟，可选）')} value={item.minutes} onChangeText={minutes => patch(item.key, { minutes })} numeric disabled={busy} />
        <Button title={t('Remove meal', '移除此餐')} secondary disabled={busy} onPress={() => setItems(rows => rows.filter(row => row.key !== item.key))} />
      </>}
    </View>)}
    <Button title={t('+ Add meal', '+ 添加一餐')} secondary disabled={busy || items.length >= 30} onPress={() => add()} />
    {!initial.version && <><Text style={styles.footnote}>{t('Or start with an editable recipe', '也可以从可编辑的菜谱开始')}</Text><View style={styles.row}><Button title={t('+ Overnight oats', '+ 隔夜燕麦')} secondary disabled={busy || items.length >= 30} onPress={() => add('oats')} /><Button title={t('+ Chickpea bowl', '+ 鹰嘴豆碗')} secondary disabled={busy || items.length >= 30} onPress={() => add('chickpeas')} /></View></>}
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: extra }} onPress={() => setExtra(!extra)} style={ui.heading}><Text style={styles.footnote}>{t('Plan notes', '计划备注')} {extra ? '−' : '+'}</Text></Pressable>
    {extra && <Field label={t('Plan notes & previous context', '计划备注与原有说明')} value={notes} onChangeText={setNotes} multiline disabled={busy} />}
    {validation ? <Text style={styles.footnote}>{validation}</Text> : null}
    <Button title={busy ? t('Saving…', '保存中…') : t('Save meal plan', '保存饮食计划')} disabled={busy || !savedPlan} onPress={() => { if (savedPlan) onSave(savedPlan); }} />
    <Button title={t('Cancel', '取消')} secondary disabled={busy} onPress={onCancel} />
  </Card>;
}
const createUiStyles = (colors: AppColors, target: number) => StyleSheet.create({
  item: { padding: 14, gap: 14, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 18 }, heading: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: target }, number: { fontSize: 15, color: colors.accent, fontWeight: '700' },
  choice: { minHeight: target, padding: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 14, flex: 1, alignItems: 'center' }, selected: { borderColor: colors.accent, backgroundColor: colors.soft },
  ingredient: { gap: 10, padding: 10, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }, wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, smallChoice: { minHeight: target, minWidth: target, paddingHorizontal: 10, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 12 },
});
