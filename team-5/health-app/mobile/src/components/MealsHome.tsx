import React, { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import { useFocusEffect } from 'expo-router';
import type { NutrientKey, Nutrients, NutritionTarget, NutritionTotals, ShoppingItem } from '../../../shared/nutrition';
import { recipeStateLabel } from '../../../shared/recipes';
import { mealDisplayNotes } from '../../../shared/meal-catalog';
import { type DayItem } from '../lib/plan-dashboard';
import { parseLocalDate } from '../lib/journal-data';
import { MEAL_SLOTS, MEAL_SLOT_LABELS, mealSlotOf, portionIngredients, portionWeightText, type MealSlot } from '../lib/meal-slots';
import { canShop, mealRows, mealWeekDays, mealsBySlot, planRecipes, plannedFoodNutrients, plannedNutrition, recipesDraft, replanDraft, rowKey, shoppingCandidates, shoppingSourceKey, upcomingShopping, type MealsSegment, type PlanRecipe } from '../lib/meals-week';
import { decodeMeal } from '../lib/meal-editor';
import { deleteShoppingItem, loadNutritionDay, loadNutritionTarget, loadShoppingList, setShoppingItemChecked } from '../lib/nutrition-api';
import { getDishImageId } from '../lib/dish-images';
import { useI18n } from '../lib/i18n';
import { typography, useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { Button, Card, Message, errorText } from './ui';
import { nutrientAmount } from './NutritionFactsTable';
import { NutritionProgress } from './NutritionProgress';
import { NUTRITION_PROGRESS_METRICS } from '../lib/nutrition-progress';
import { MealRecipeDetails } from './MealRecipeDetails';
import { MealLibrary } from './MealLibrary';
import { DishImage } from './DishImage';
import { ShoppingList } from './ShoppingList';
import { DateRail } from './DateRail';
import { PlanFoodImage, hasPlanFoodImage } from './PlanFoodImage';

export type MealsHomeProps = {
  items: DayItem[]; date: string; today: string; onDate: (date: string) => void; ready: boolean; busy: boolean; refreshKey: number;
  initialSegment?: MealsSegment; onItem: (row: DayItem) => void; onPlanMeal: (date: string, slot: MealSlot) => void; onAddFood: (date: string, slot: MealSlot) => void;
  onSetTargets: () => void; onAskCoach: (draft: string) => void; onAddToShopping: (row: DayItem) => void;
  /** Host records the actual intake, then the exact dated plan completion. */
  onMarkEaten?: (row: DayItem) => void;
  /** Keys `${plan.id}:${plan.version}:${index}` already added to shopping in this session. */
  shoppingAdded: string[];
  /** Isolated, synthetic design preview; no nutrition or shopping network reads. */
  preview?: boolean;
  /** Explicit synthetic target; ignored outside the isolated preview. */
  previewTarget?: NutritionTarget | null;
  /** Actual synthetic intake for one explicit date; ignored outside the isolated preview. */
  previewIntake?: { date: string; totals: NutritionTotals };
  /** Optional host-owned shopping surface, used by the isolated in-memory preview. */
  onOpenShopping?: () => void;
};
type Props = MealsHomeProps & { meals: DayItem[] };
type T = (en: string, zh: string) => string;
const SEGMENTS: [MealsSegment, string, string][] = [['week', 'Menu', '菜单'], ['recipes', 'Recipes', '食谱'], ['shopping', 'Shopping', '购物']];
const formatDay = (value: string, locale: string, options: Intl.DateTimeFormatOptions) => parseLocalDate(value)?.toLocaleDateString(locale, options) ?? value;
const kcalText = (value: number | null) => value === null ? '—' : String(Math.round(value));
function whenText(row: DayItem, t: T, locale: string) {
  const slot = mealSlotOf(row);
  return [row.date ? formatDay(row.date, locale, { weekday: 'short', month: 'short', day: 'numeric' }) : t('No date yet', '未定日期'), slot ? t(...MEAL_SLOT_LABELS[slot]) : ''].filter(Boolean).join(' · ');
}
function mealMeta(row: DayItem, t: T) {
  const { recipe, food } = row.item;
  if (recipe?.mode === 'home') return [t(`${recipe.portion_servings} ${recipe.portion_servings === 1 ? 'serving' : 'servings'}`, `${recipe.portion_servings} 份`), portionWeightText(portionIngredients(recipe))].filter(Boolean).join(' · ');
  if (recipe) return t('Eating out', '外食');
  if (food) { const kcal = plannedFoodNutrients(row)?.kcal ?? null; return `${food.quantity} ${food.unit === 'serving' ? t('label servings', '标签份') : food.unit} · ${kcal === null ? t('calories unknown', '热量未知') : `${nutrientAmount(kcal)} kcal`}`; }
  const legacy = decodeMeal(row.item.details);
  if (legacy) return legacy.mode === 'out' ? t('Eating out', '外食') : t('Home cooking · amounts in text', '自己做 · 文字份量');
  return row.plan.title;
}

/** Meals tab body: a week of planned meals, recipes from those plans, and shopping. It writes nothing itself except shopping check-off and removal, each by an explicit tap. */
export function MealsHome(props: MealsHomeProps) {
  const { t } = useI18n(); const { styles } = useAppTheme(); const ui = useThemeStyles(createStyles);
  const initial = props.initialSegment ?? 'week';
  const [segment, setSegment] = useState<MealsSegment>(initial), [requested, setRequested] = useState(initial);
  if (requested !== initial) { setRequested(initial); setSegment(initial); }
  const meals = mealRows(props.items);
  const tools = <View accessibilityRole="tablist" style={[styles.card,ui.segments]}>{SEGMENTS.map(([key, en, zh]) => <Pressable key={key} accessibilityRole={key === 'shopping' && props.onOpenShopping ? 'button' : 'tab'} accessibilityLabel={en} accessibilityState={{ selected: segment === key }} onPress={() => key === 'shopping' && props.onOpenShopping ? props.onOpenShopping() : setSegment(key)} style={[ui.segment, segment === key && ui.segmentOn]}><Text style={[ui.segmentText, segment === key && ui.segmentTextOn]}>{t(en, zh)}</Text></Pressable>)}</View>;
  return <View style={ui.root}>
    {segment !== 'week' && tools}
    {segment === 'week' ? <WeekView {...props} meals={meals} /> : segment === 'recipes' ? <RecipesView {...props} meals={meals} /> : <ShoppingView {...props} meals={meals} />}
    {segment === 'week' && tools}
  </View>;
}

function WeekView({ meals, date, today, onDate, ready, busy, refreshKey, onItem, onPlanMeal, onAddFood, onSetTargets, onAskCoach, onMarkEaten, preview = false, previewTarget = null, previewIntake }: Props) {
  const { t, language } = useI18n(); const { styles } = useAppTheme(); const ui = useThemeStyles(createStyles);
  const days = mealWeekDays(meals, date), groups = mealsBySlot(meals, date), dayRows = [...MEAL_SLOTS.flatMap(slot => groups[slot]), ...groups.other];
  const planned = plannedNutrition(dayRows), past = date <= today;
  const [target, setTarget] = useState<NutritionTarget | null>(preview ? previewTarget : null), [eaten, setEaten] = useState<NutritionTotals | null>(preview && previewIntake?.date === date && date <= today ? previewIntake.totals : null), [status, setStatus] = useState<'loading' | 'ready' | 'error'>(preview ? 'ready' : 'loading'), [error, setError] = useState('');
  const [showIntake, setShowIntake] = useState(false);
  const [showNutrition, setShowNutrition] = useState(false);
  const [retry, setRetry] = useState(0);
  const [showAddMeal, setShowAddMeal] = useState(false);
  const [layoutWidth, setLayoutWidth] = useState(0);
  const [firstSlot, setFirstSlot] = useState<MealSlot>('lunch');
  const wide = layoutWidth >= 800;
  useFocusEffect(useCallback(() => {
    void refreshKey; void retry; let active = true; setStatus('loading'); setTarget(null); setEaten(null); setError('');
    if (preview) { setTarget(previewTarget); setEaten(previewIntake?.date === date && date <= today ? previewIntake.totals : null); setStatus('ready'); return () => { active = false; }; }
    // Intake exists only up to today; a future day reads the saved target alone.
    const load = date <= today ? loadNutritionDay(date).then(day => { if (active) { setTarget(day.target); setEaten(day.totals); } }) : loadNutritionTarget().then(value => { if (active) setTarget(value); });
    void load.then(() => { if (active) setStatus('ready'); }, reason => { if (active) { setError(errorText(reason)); setStatus('error'); } });
    return () => { active = false; };
  }, [date, today, refreshKey, preview, previewTarget, previewIntake, retry]));
  const featured = groups.lunch.find(row => hasPlanFoodImage(row.item.label, row.item.recipe)) ?? dayRows.find(row => hasPlanFoodImage(row.item.label, row.item.recipe));
  const plannedKcal = ready ? planned.totals.known.kcal : null;
  const partial = (key: NutrientKey) => ready && planned.totals.known[key] !== null && (planned.unknown > 0 || planned.totals.missingCounts[key] > 0);
  const plannedAmount = (key: NutrientKey) => `${key === 'kcal' ? kcalText(plannedKcal) : nutrientAmount(ready ? planned.totals.known[key] : null)}${partial(key) ? '+' : ''}`;
  const announcedAmount = (key: NutrientKey) => `${partial(key) ? t('at least ', '至少 ') : ''}${key === 'kcal' ? kcalText(plannedKcal) : nutrientAmount(ready ? planned.totals.known[key] : null)}`;
  const eatenAmount = (key: NutrientKey) => `${key === 'kcal' ? kcalText(eaten?.known[key] ?? null) : nutrientAmount(eaten?.known[key] ?? null)}${eaten?.known[key] !== null && eaten && eaten.missingCounts[key] > 0 ? '+' : ''}`;
  const hasPartial = (['kcal', 'proteinG', 'carbsG', 'fatG'] as const).some(key => partial(key) || Boolean(eaten && eaten.known[key] !== null && eaten.missingCounts[key] > 0));
  const coverage = !ready || !dayRows.length ? '' : planned.labelled === 0 ? t('Nutrition not available for these meals.', '这些餐食暂无营养数据。')
    : planned.unknown > 0 ? t(`Nutrition available for ${planned.labelled} of ${dayRows.length} meals.`, `${dayRows.length} 餐中，${planned.labelled} 餐有营养数据。`) : '';
  return <View style={ui.section} onLayout={event => setLayoutWidth(event.nativeEvent.layout.width)}>
    <View style={ui.menuHeading}>
      <Text accessibilityRole="header" style={ui.menuTitle}>Meals</Text>
    </View>
    <View style={[styles.card,ui.calendarCard]}><DateRail date={date} today={today} onDate={onDate} counts={Object.fromEntries(days.map(day => [day.date, day.meals]))} itemLabel="planned meals" ready={ready} /></View>
    <View style={[styles.card,ui.nutritionSurface]}>
    <Pressable accessibilityRole="button" accessibilityLabel="Nutrition details" accessibilityState={{expanded:showNutrition}} onPress={()=>setShowNutrition(v=>!v)} style={ui.summaryHead}><Text style={ui.sectionTitle}>Nutrition details</Text><Text style={ui.link}>{showNutrition?'Hide':'View'}</Text></Pressable>
    <View style={[ui.nutritionCard,{display:showNutrition?'flex':'none'}]}>
      <View style={ui.cardHead}><Text accessibilityRole="header" style={ui.sectionTitle}>{t('Daily nutrition', '每日营养')}</Text><Pressable accessibilityRole="button" accessibilityLabel={t('Edit daily targets', '调整每日目标')} accessibilityState={{ disabled: busy }} disabled={busy} onPress={onSetTargets} style={[ui.inlineAction, busy && ui.disabled]}><Text style={ui.link}>{target ? t('Edit goal', '调整目标') : t('Set goal', '设置目标')}</Text></Pressable></View>
      <NutritionProgress totals={eaten} target={target} status={status} goalsOnly={!past} />
      <Text style={ui.mealMeta}>{target ? preview ? t('Sample daily goal · not a personal recommendation', '示例每日目标 · 非个人建议') : t('Your saved daily goal · Calories in kcal', '已保存的每日目标 · 热量单位 kcal') : status === 'loading' ? t('Loading your daily goal…', '正在加载每日目标…') : status === 'error' ? t('Daily goal could not load.', '无法加载每日目标。') : t('No daily goal yet. Get a suggestion using your saved body details.', '尚未设置每日目标。可结合已保存的身体资料获取建议。')}</Text>
      {status === 'ready' && !target && <Button title={t('Get target suggestions', '获取营养目标建议')} secondary disabled={busy} onPress={onSetTargets}/>}
      <View style={ui.plannedNutrition}>
        <Text style={ui.plannedLabel}>{t('Planned for this day', '这一天的计划')}</Text>
        <View style={ui.nutritionColumns}>{NUTRITION_PROGRESS_METRICS.map(({ key, label, zh, unit }) => <View key={key} style={ui.nutritionColumn} accessible accessibilityLabel={`${t(label, zh)} planned: ${announcedAmount(key)} ${unit}`}><Text style={ui.macroLabel}>{t(label, zh)}</Text><Text style={ui.plannedValue}>{plannedAmount(key)} {unit}</Text></View>)}</View>
        {hasPartial && <Text style={styles.footnote}>{t('+ known subtotal · some values missing', '+ 已知部分合计 · 数据不完整')}</Text>}
        {Boolean(coverage) && <Text style={styles.footnote}>{coverage}</Text>}
        {ready && !dayRows.length && <Text style={styles.footnote}>{t('No meals planned for this day.', '这一天尚未安排餐食。')}</Text>}
      </View>
      <Message text={error} error />
      {status === 'error' && <Button title={t('Retry daily nutrition', '重试加载每日营养')} secondary onPress={() => setRetry(value => value + 1)}/>}
    </View>
    </View>
    <View style={[ui.menuLayout, wide && ui.menuLayoutWide]}>
    <View style={[ui.menuList, wide && ui.menuListWide]}>
      {ready && dayRows.length === 0 ? <View style={[styles.card,ui.emptyMenu]}>
        <View style={{ gap: 8 }}><Text style={ui.emptyMenuTitle}>{t('Start with one meal', '从一餐开始')}</Text><Text style={ui.mealMeta}>{t('Choose a time. Make it something you enjoy.', '选一餐，安排你喜欢的食物。')}</Text></View>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('Meal to plan', '选择要安排的一餐')} style={ui.mealSlots}>{MEAL_SLOTS.map(slot => <Pressable key={slot} accessibilityRole="radio" accessibilityLabel={t(...MEAL_SLOT_LABELS[slot])} accessibilityState={{ checked: firstSlot === slot, disabled: busy }} disabled={busy} onPress={() => setFirstSlot(slot)} style={[ui.mealSlot, firstSlot === slot && ui.mealSlotOn]}><Text style={[ui.mealSlotText, firstSlot === slot && ui.mealSlotTextOn]}>{t(...MEAL_SLOT_LABELS[slot])}</Text></Pressable>)}</View>
        <Button title={t(`Plan ${MEAL_SLOT_LABELS[firstSlot][0].toLowerCase()}`, `安排${MEAL_SLOT_LABELS[firstSlot][1]}`)} disabled={busy} onPress={() => onPlanMeal(date, firstSlot)} />
        <Pressable accessibilityRole="button" accessibilityLabel={t(`Add a food for ${MEAL_SLOT_LABELS[firstSlot][0]}`, `为${MEAL_SLOT_LABELS[firstSlot][1]}添加食物`)} disabled={busy} onPress={() => onAddFood(date, firstSlot)} style={ui.emptyFoodAction}><Text style={ui.link}>{t('Find a food instead', '从食物库挑选')}</Text></Pressable>
      </View> : <>
      {MEAL_SLOTS.filter(slot => !ready || groups[slot].length).map(slot => <SlotSection key={slot} title={t(...MEAL_SLOT_LABELS[slot])} rows={groups[slot]} featuredKey={featured ? rowKey(featured) : undefined} ready={ready} busy={busy} onItem={onItem} onMarkEaten={past ? onMarkEaten : undefined} onPlan={() => onPlanMeal(date, slot)} onFood={() => onAddFood(date, slot)} />)}
      {ready && groups.other.length > 0 && <SlotSection title={t('Other', '其他')} rows={groups.other} featuredKey={featured ? rowKey(featured) : undefined} ready busy={busy} onItem={onItem} onMarkEaten={past ? onMarkEaten : undefined} />}
      {ready && <View style={{gap: 8}}><Pressable accessibilityRole="button" accessibilityLabel="Add a meal" accessibilityState={{expanded: showAddMeal}} onPress={() => setShowAddMeal(value => !value)} style={ui.inlineAction}><Text style={ui.link}>{showAddMeal ? 'Close meal options' : '+ Add a meal'}</Text></Pressable>{showAddMeal && MEAL_SLOTS.map(slot => <SlotSection key={slot} title={t(...MEAL_SLOT_LABELS[slot])} rows={[]} ready busy={busy} onItem={onItem} onPlan={() => onPlanMeal(date, slot)} onFood={() => onAddFood(date, slot)} />)}</View>}
      </>}
    </View>
    <View style={[ui.menuAside, wide && ui.menuAsideWide]}>
    {past && eaten && eaten.entryCount > 0 && <View style={[styles.card,{gap:6}]}><Pressable accessibilityRole="button" accessibilityLabel={t('Recorded intake details', '已记录摄入详情')} accessibilityState={{expanded: showIntake}} onPress={() => setShowIntake(value => !value)} style={ui.summaryHead}><Text style={ui.mealMeta}>{t(`Logged · ${eatenAmount('kcal')} kcal`, `已记录 · ${eatenAmount('kcal')} 千卡`)}</Text><Text style={ui.link}>{showIntake ? t('Hide', '收起') : t('View intake', '查看摄入')}</Text></Pressable>{showIntake && <Text style={styles.footnote}>{t(`Logged macros · protein ${eatenAmount('proteinG')} g · carbs ${eatenAmount('carbsG')} g · fat ${eatenAmount('fatG')} g`, `已记录营养素 · 蛋白质 ${eatenAmount('proteinG')} 克 · 碳水 ${eatenAmount('carbsG')} 克 · 脂肪 ${eatenAmount('fatG')} 克`)}</Text>}</View>}
    <Button title={t('Ask coach to re-plan', '请教练重新安排')} secondary disabled={busy || !ready} onPress={() => onAskCoach(replanDraft(language, date, meals))} />
    </View>
    </View>
  </View>;
}

function SlotSection({ title, rows, featuredKey, ready, busy, onItem, onMarkEaten, onPlan, onFood }: { title: string; rows: DayItem[]; featuredKey?: string; ready: boolean; busy: boolean; onItem: (row: DayItem) => void; onMarkEaten?: (row: DayItem) => void; onPlan?: () => void; onFood?: () => void }) {
  const { t } = useI18n(); const { styles } = useAppTheme(); const ui = useThemeStyles(createStyles);
  return <View style={[!rows.length && styles.card,ui.slot]}>
    {!rows.length && <View style={ui.slotHeading}><Text accessibilityRole="header" style={ui.slotTitle}>{title}</Text>{ready && onFood && <Pressable accessibilityRole="button" accessibilityLabel={t(`Add a food for ${title}`, `为${title}添加食物`)} accessibilityState={{ disabled: busy }} disabled={busy} onPress={onFood} style={[ui.inlineAction, busy && ui.disabled]}><Text style={ui.plus}>+</Text></Pressable>}</View>}
    {!ready ? <View style={[ui.mealCard, ui.dashed]}><Text style={styles.footnote}>{t('Loading planned meals…', '正在读取计划餐食…')}</Text></View>
      : rows.length ? rows.map(row => <MealCard key={rowKey(row)} row={row} slot={title} featured={featuredKey === rowKey(row)} onPress={() => onItem(row)} busy={busy} onMarkEaten={onMarkEaten ? () => onMarkEaten(row) : undefined} />)
      : onPlan ? <View style={[ui.mealCard, ui.dashed]}>
        <Pressable accessibilityRole="button" accessibilityLabel={t(`Plan ${title}`, `安排${title}`)} accessibilityHint={t('Opens the meal plan editor for this day', '打开这一天的饮食计划编辑')} accessibilityState={{ disabled: busy }} disabled={busy} onPress={onPlan} style={({ pressed }) => [ui.emptyMain, pressed && { opacity: 0.7 }, busy && ui.disabled]}>
          <Text style={[ui.emptyTitle, {flex: 1}]}>{t('Plan a meal', '安排餐食')}</Text>
          <Text style={ui.link}>{t('Choose', '选择')}</Text>
        </Pressable>
      </View> : null}
  </View>;
}

function MealCard({ row, slot, onPress, featured = false, busy = false, onMarkEaten }: { row: DayItem; slot: string; onPress: () => void; featured?: boolean; busy?: boolean; onMarkEaten?: () => void }) {
  const { t } = useI18n(); const { styles } = useAppTheme(); const ui = useThemeStyles(createStyles);
  const meta = mealMeta(row, t), done = row.progress?.status === 'done' && row.progress.local_date === row.date, dish = getDishImageId(row.item.label);
  const recipeSources = row.item.recipe?.mode === 'home' && row.item.recipe.ingredients.length > 0 && row.item.recipe.ingredients.every(ingredient => ingredient.food_id);
  const nutrients = plannedFoodNutrients(row);
  const mark = (onMarkEaten || done) && <Pressable accessibilityRole="button" accessibilityLabel={done ? t(`${row.item.label}, eaten`, `${row.item.label}，已吃`) : t(`Mark ${row.item.label} as eaten`, `记录已吃 ${row.item.label}`)} accessibilityHint={!row.item.food && !recipeSources ? t('Records this meal; nutrition remains unavailable.', '记录这餐，营养数据仍待补充。') : t('Records the planned portion and available nutrition in your food diary.', '将计划份量与可用营养数据记录到饮食日记。')} accessibilityState={{disabled: busy || done}} disabled={busy || done} onPress={onMarkEaten} style={[ui.eatenAction, done && ui.eatenActionDone, busy && ui.disabled]}><View style={[ui.eatenCheck, done && ui.shoppingChecked]}>{done && <View style={ui.shoppingTick}/>}</View><Text style={ui.eatenText}>{done ? t('Eaten', '已吃') : t('Mark eaten', '记录已吃')}</Text></Pressable>;
  if (featured && hasPlanFoodImage(row.item.label, row.item.recipe)) return <View style={[styles.card,ui.featuredMeal]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${slot}, ${row.item.label}, ${done ? 'Eaten' : 'Planned'}, ${meta}, View recipe`} onPress={onPress} style={ui.featuredClip}>
      <PlanFoodImage name={row.item.label} recipe={row.item.recipe} width="100%" height={190} borderRadius={0}/>
      <View style={ui.featuredCopy}><Text style={ui.slotTitle}>{slot}</Text><Text style={ui.featuredTitle}>{row.item.label}</Text><View style={ui.detailRow}><Text style={[ui.mealMeta,{flex:1}]}>{done ? 'Eaten' : 'Planned'} · {meta}</Text><Text style={ui.link}>View recipe</Text></View></View>
    </Pressable>
    <View style={ui.featuredFoot}><MealMacroLine nutrients={nutrients}/>{mark}</View>
  </View>;
  return <View style={[styles.card,ui.mealSurface]}><Pressable accessibilityRole="button" accessibilityLabel={`${slot}, ${row.item.label}, ${meta}${done ? t(', marked done', '，已完成') : ''}`} accessibilityHint={t('Opens meal details', '打开餐食详情')} onPress={onPress} style={({ pressed }) => [ui.mealCard, pressed && { opacity:0.75 }]}>
    {hasPlanFoodImage(row.item.label, row.item.recipe) ? <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><PlanFoodImage name={row.item.label} recipe={row.item.recipe} width={76} height={76} borderRadius={16} /></View> : dish && <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><DishImage dishId={dish} size={76} /></View>}
    <View style={{ flex: 1, gap: 2, minWidth: 0 }}><Text style={ui.slotTitle}>{slot}{done ? ' · Eaten' : ''}</Text><Text numberOfLines={2} style={ui.mealName}>{row.item.label}</Text><Text numberOfLines={1} style={ui.mealMeta}>{meta}</Text></View>
  </Pressable><MealMacroLine nutrients={nutrients}/>{mark}</View>;
}

/** Always visible, source-derived numbers for the planned portion. Null never means zero. */
export function MealMacroLine({nutrients}: {nutrients: Nutrients | null}) {
  const ui = useThemeStyles(createStyles);
  if (!nutrients || ['kcal', 'proteinG', 'carbsG', 'fatG'].every(key => nutrients[key as NutrientKey] === null)) return <Text style={ui.mealMeta}>Nutrition unavailable</Text>;
  const amount = (key: NutrientKey) => {
    const value = nutrients[key];
    if (value === null) return '—';
    const minimum = key === 'kcal' ? 1 : 0.1;
    if (value > 0 && value < minimum) return `<${minimum}`;
    return key === 'kcal' ? kcalText(value) : String(Math.round(value * 10) / 10);
  };
  return <Text style={ui.mealMacros} accessibilityLabel={`Planned portion: ${amount('kcal')} kilocalories, protein ${amount('proteinG')} grams, carbohydrates ${amount('carbsG')} grams, fat ${amount('fatG')} grams. A dash means unavailable.`}>{amount('kcal')} kcal · P {amount('proteinG')} g · C {amount('carbsG')} g · F {amount('fatG')} g</Text>;
}

function RecipesView({ meals, date, today, ready, busy, shoppingAdded, onItem, onAskCoach, onAddToShopping }: Props) {
  const { t, language } = useI18n(); const { styles } = useAppTheme(); const ui = useThemeStyles(createStyles);
  const [filter, setFilter] = useState<'all' | 'plans' | 'ideas'>('all'), [open, setOpen] = useState<string | null>(null);
  const recipes = planRecipes(meals, today);
  const filters = [['all', 'All', '全部'], ['plans', 'From plans', '计划里的'], ['ideas', 'Library', '菜谱库']] as const;
  return <View style={ui.section}>
    <View accessibilityRole="tablist" style={ui.chips}>{filters.map(([key, en, zh]) => <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: filter === key }} onPress={() => setFilter(key)} style={[ui.chip, filter === key && ui.chipOn]}><Text style={[ui.chipText, filter === key && ui.chipTextOn]}>{t(en, zh)}</Text></Pressable>)}</View>
    {filter !== 'ideas' && <View style={ui.section}>
      <View style={ui.sectionHead}><Text accessibilityRole="header" style={ui.sectionTitle}>{t('From your plans', '来自你的计划')}</Text>{ready && <Text style={styles.footnote}>{recipes.length}</Text>}</View>
      {!ready ? <Text style={styles.footnote}>{t('Loading recipes from your plans…', '正在读取计划里的食谱…')}</Text>
        : recipes.length ? recipes.map(recipe => <RecipeCard key={recipe.key} recipe={recipe} today={today} open={open === recipe.key} onToggle={() => setOpen(open === recipe.key ? null : recipe.key)} busy={busy} shoppingAdded={shoppingAdded} onItem={onItem} onAddToShopping={onAddToShopping} />)
        : <Text style={styles.footnote}>{t('Your planned recipes will appear here.', '安排好的菜谱会出现在这里。')}</Text>}
    </View>}
    {filter !== 'plans' && <MealLibrary onAskCoach={onAskCoach} date={date} disabled={busy || !ready}/>}
    <Button title={t('Plan with coach', '和教练一起规划')} secondary disabled={busy || !ready} onPress={() => onAskCoach(recipesDraft(language, date, recipes.map(recipe => recipe.name)))} />
  </View>;
}

/** One recipe from the person's plans. Exported so its opened state can be checked without a running app. */
export function RecipeCard({ recipe, today, open, onToggle, busy, shoppingAdded, onItem, onAddToShopping }: { recipe: PlanRecipe; today: string; open: boolean; onToggle: () => void; busy: boolean; shoppingAdded: string[]; onItem: (row: DayItem) => void; onAddToShopping: (row: DayItem) => void }) {
  const { t, locale, language } = useI18n(); const { styles } = useAppTheme(); const ui = useThemeStyles(createStyles);
  const q = recipe.recipe, first = recipe.rows[0], dish = getDishImageId(recipe.name);
  const meta = q ? [t(`${q.portion_servings} ${q.portion_servings === 1 ? 'serving' : 'servings'}`, `${q.portion_servings} 份`), recipe.weight].filter(Boolean).join(' · ') : t('Recipe · amounts not set', '菜谱 · 份量待补充');
  const planned = recipe.rows.slice(0, open ? 3 : 1).map(row => whenText(row, t, locale)).join(language === 'zh' ? '；' : '; ') + (recipe.rows.length > (open ? 3 : 1) ? t(` · +${recipe.rows.length - (open ? 3 : 1)} more`, ` · 另有 ${recipe.rows.length - (open ? 3 : 1)} 次`) : '');
  const upcoming = recipe.rows.filter(row => row.date === null || row.date >= today);
  const shopRows = (upcoming.length ? upcoming : recipe.rows.slice(-1)).filter(canShop).slice(0, 4);
  return <View style={[styles.card,ui.recipeCard]}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${recipe.name}, ${meta}`} accessibilityHint={open ? t('Hides ingredients and steps', '收起食材和步骤') : t('Shows ingredients and steps for the planned portion', '展开本餐份量的食材和步骤')} onPress={onToggle} style={ui.recipeHead}>
      {hasPlanFoodImage(recipe.name, q) ? <PlanFoodImage name={recipe.name} recipe={q} width={76} height={76} borderRadius={16}/> : dish && <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><DishImage dishId={dish} size={76} /></View>}
      <View style={{ flex: 1, gap: 3, minWidth: 0 }}><Text numberOfLines={2} style={ui.mealName}>{recipe.name}</Text><Text style={ui.mealMeta}>{meta}</Text><Text numberOfLines={2} style={ui.planned}>{t('Planned', '已安排')} · {planned}</Text></View>
      <Text style={ui.link}>{open ? t('Hide', '收起') : t('View', '查看')}</Text>
    </Pressable>
    <MealMacroLine nutrients={plannedFoodNutrients(first)}/>
    {open && (q ? <View style={{ gap: 10 }}>
      <Text style={styles.label}>{t(`Ingredients · this meal (${q.portion_servings} of ${q.servings} ${q.servings === 1 ? 'serving' : 'servings'})`, `食材 · 本餐（${q.servings} 份中的 ${q.portion_servings} 份）`)}</Text>
      {(['ingredient', 'seasoning'] as const).map(kind => { const list = recipe.ingredients.filter(i => i.kind === kind); return list.length ? <View key={kind} style={{ gap: 2 }}>{kind === 'seasoning' && <Text style={styles.label}>{t('Seasonings', '调料')}</Text>}{list.map((i, index) => <View key={`${kind}:${index}`} style={ui.ingredient}><Text selectable style={ui.ingredientName}>{i.name}</Text><View style={{ alignItems: 'flex-end', gap: 2 }}><Text style={ui.amount}>{i.amount} {i.unit}</Text><Text style={styles.footnote}>{recipeStateLabel(i.state, language)}</Text></View></View>)}</View> : null; })}
      <Text style={styles.label}>{t('How to make it', '制作步骤')}</Text>
      {q.steps.map((step, i) => <View key={i} style={ui.step}><View style={ui.stepNumber}><Text style={ui.stepNumberText}>{i + 1}</Text></View><Text selectable style={ui.stepText}>{step}</Text></View>)}
      {q.notes ? <Text selectable style={styles.body}>{mealDisplayNotes(q)}</Text> : null}
      {q.source === 'ai' && <Text style={styles.footnote}>{t('AI recipe · check portions, allergens and steps.', 'AI 菜谱 · 请核对份量、过敏原和步骤。')}</Text>}
      {shopRows.map(row => { const added = shoppingAdded.includes(rowKey(row)); return <Button key={rowKey(row)} title={added ? t('Added to shopping list', '已加入购物清单') : recipe.rows.length > 1 ? t(`Add ingredients for ${whenText(row, t, locale)}`, `加入 ${whenText(row, t, locale)} 的食材`) : t('Add ingredients to shopping list', '食材加入购物清单')} disabled={busy || added} onPress={() => onAddToShopping(row)} />; })}
      {shopRows.length > 0 && <Text style={styles.footnote}>{t('Planned portions · not logged as eaten', '按计划份量加入 · 不记录摄入')}</Text>}
    </View> : <MealRecipeDetails details={first.item.details} mealName={first.item.label} />)}
    {open && <Pressable accessibilityRole="button" accessibilityLabel={t(`Open meal details for ${recipe.name}`, `打开${recipe.name}的餐食详情`)} onPress={() => onItem(first)} style={ui.inlineAction}><Text style={ui.link}>{t('Open meal details', '打开餐食详情')}</Text></Pressable>}
  </View>;
}

function ShoppingView({ meals, today, ready, busy, refreshKey, shoppingAdded, onItem, onAddToShopping, preview = false }: Props) {
  const { t, locale, language } = useI18n(); const { styles, colors } = useAppTheme(); const ui = useThemeStyles(createStyles);
  const [range, setRange] = useState<'upcoming' | 'all'>('upcoming'), [rows, setRows] = useState<ShoppingItem[]>([]), [loaded, setLoaded] = useState(false), [error, setError] = useState(''), [working, setWorking] = useState(false), [remove, setRemove] = useState<string | null>(null), [more, setMore] = useState(false);
  const added = shoppingAdded.join('|');
  const reload = useCallback(async () => { const next = await loadShoppingList(); setRows(next); setLoaded(true); }, []);
  useFocusEffect(useCallback(() => {
    void refreshKey; void added; let active = true;
    if (preview) { setLoaded(true); return () => { active = false; }; }
    if (range !== 'upcoming') return () => { active = false; };
    loadShoppingList().then(next => { if (active) { setRows(next); setLoaded(true); setError(''); } }).catch(e => { if (active) setError(errorText(e)); });
    return () => { active = false; };
  }, [refreshKey, added, range, preview]));
  // Same guard, reload and error handling as ShoppingList.
  async function act(task: () => Promise<unknown>) { if (working) return; setWorking(true); setError(''); try { await task(); await reload(); } catch (e) { setError(errorText(e)); } finally { setWorking(false); } }
  const view = upcomingShopping(rows, meals, today);
  const listed = [...rows.map(shoppingSourceKey).filter((key): key is string => key !== null), ...shoppingAdded];
  const candidates = ready && loaded ? shoppingCandidates(meals, today, listed) : [];
  const sorted = [...view.matched].sort((a, b) => Number(a.row.checked) - Number(b.row.checked));
  const picked = view.matched.filter(entry => entry.row.checked).length;
  const ranges = [['upcoming', 'From today', '今天起'], ['all', 'Whole list', '全部清单']] as const;
  return <View style={ui.section}>
    <View accessibilityRole="tablist" style={ui.chips}>{ranges.map(([key, en, zh]) => <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: range === key }} onPress={() => { setRange(key); setRemove(null); }} style={[ui.chip, range === key && ui.chipOn]}><Text style={[ui.chipText, range === key && ui.chipTextOn]}>{t(en, zh)}</Text></Pressable>)}</View>
    {range === 'all' ? preview ? <Text style={styles.footnote}>Your shopping list is empty.</Text> : <ShoppingList key={added} /> : <>
      <View style={[styles.card,ui.card]}>
        <Text style={ui.sectionTitle}>{t('Upcoming meals', '接下来的餐食')}</Text>
        {(!ready || !loaded) && !error ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading shopping list', '正在加载购物清单')} /> : ready && loaded && <>
          <View style={ui.kcalRow}><Text style={ui.kcal}>{picked}<Text style={ui.kcalOf}> / {view.matched.length}</Text></Text><Text style={ui.kcalMeta}>{t('picked up', '项已购')}</Text></View>
          <Text style={styles.footnote}>{t(`${view.meals} planned ${view.meals === 1 ? 'meal' : 'meals'} · shopping does not log intake`, `${view.meals} 餐计划 · 采购不记录摄入`)}</Text>
          {view.other > 0 && <Pressable accessibilityRole="button" accessibilityHint={t('Shows the whole shopping list', '查看全部购物清单')} onPress={() => setRange('all')} style={ui.inlineAction}><Text style={ui.link}>{t(`${view.other} other items · Whole list`, `另有 ${view.other} 项 · 全部清单`)}</Text></Pressable>}
        </>}
        <Message text={error} error />
        {Boolean(error) && !loaded && <Button title={t('Load shopping list', '加载购物清单')} secondary disabled={working} onPress={() => void act(reload)} />}
      </View>
      {ready && loaded && sorted.map(({ row, meal }) => <Card key={row.id}><View style={styles.row}>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: row.checked, disabled: working }} accessibilityLabel={row.name} disabled={working} onPress={() => void act(() => setShoppingItemChecked(row.id, !row.checked))} style={{ minHeight: 48, minWidth: 48, justifyContent: 'center' }}><View style={[ui.shoppingCheck, row.checked && ui.shoppingChecked]}>{row.checked && <View style={ui.shoppingTick}/>}</View></Pressable>
        <View style={{ flex: 1, gap: 4 }}><Text style={[styles.label, row.checked && { textDecorationLine: 'line-through', opacity: 0.65 }]}>{row.name}</Text><Text style={styles.footnote}>{row.amount} {row.unit === 'count' ? t('items', '份/件') : row.unit}{row.state !== 'unspecified' ? ` · ${recipeStateLabel(row.state, language)}` : ''}</Text>{Boolean(row.note) && <Text style={styles.footnote}>{row.note}</Text>}<Text style={ui.usedFor}>{t('For', '用于')} {whenText(meal, t, locale)} · {meal.item.label}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel={t(`Remove ${row.name}`, `删除${row.name}`)} disabled={working} onPress={() => setRemove(remove === row.id ? null : row.id)} style={ui.inlineAction}><Text style={ui.link}>{t('Remove', '移除')}</Text></Pressable>
      </View>{remove === row.id && <Button title={t('Confirm removal', '确认移除')} secondary disabled={working} onPress={() => void act(async () => { await deleteShoppingItem(row.id); setRemove(null); })} />}</Card>)}
      {ready && loaded && !view.matched.length && <Text style={styles.footnote}>{t('Your list is clear.', '清单还是空的。')}</Text>}
      {candidates.length > 0 && <View style={[styles.card,ui.card]}>
        <Text style={styles.label}>{t('Add from your meals', '从餐食加入')}</Text>
        {(more ? candidates : candidates.slice(0, 5)).map(row => <View key={rowKey(row)} style={ui.candidate}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${row.item.label}, ${whenText(row, t, locale)}, ${t('view details', '查看详情')}`} onPress={() => onItem(row)} style={ui.candidateText}><Text numberOfLines={2} style={ui.mealName}>{row.item.label}</Text><Text style={styles.footnote}>{whenText(row, t, locale)}</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t(`Add ingredients for ${row.item.label} to shopping list`, `将${row.item.label}的食材加入购物清单`)} accessibilityState={{ disabled: busy || working }} disabled={busy || working} onPress={() => onAddToShopping(row)} style={[ui.addPill, (busy || working) && ui.disabled]}><Text style={ui.addPillText}>{t('Add', '加入')}</Text></Pressable>
        </View>)}
        {candidates.length > 5 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(!more)} style={ui.inlineAction}><Text style={ui.link}>{more ? t('Show less', '收起') : t(`Show all ${candidates.length}`, `查看全部 ${candidates.length} 项`)}</Text></Pressable>}
      </View>}
    </>}
  </View>;
}

const createStyles = (colors: AppColors, target: number) => StyleSheet.create({
  root: { gap: 20 }, section: { gap: 18 },
  segments: { flexDirection: 'row', gap: 6, padding: 6 }, segment: { flex:1, minHeight: target, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8, borderRadius: 18 }, segmentOn: { backgroundColor: colors.accentContainer }, segmentText: { color: colors.muted, fontSize: 13, fontWeight: '400' }, segmentTextOn: { color: colors.onAccentContainer, fontWeight: '600' },
  menuHeading: {flexDirection: 'row', alignItems: 'center', gap: 12}, menuTitle: {fontFamily: typography.display, fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: -0.6, color: colors.ink}, menuDate: {fontSize: 13, lineHeight: 20, color: colors.muted},
  dateControl: {minHeight: target, paddingHorizontal: 8, justifyContent: 'center'}, calendar: {gap: 12, paddingBottom: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line},
  calendarCard: { paddingHorizontal: 12, paddingVertical: 8 }, nutritionSurface: { paddingVertical: 8, gap: 0 },
  emptyMenu: { gap: 20 }, emptyMenuTitle: { fontFamily: typography.display, fontSize: 25, lineHeight: 32, fontWeight: '700', letterSpacing: -0.3, color: colors.ink }, emptyFoodAction: { minHeight: target, alignItems: 'center', justifyContent: 'center', marginTop: -12 },
  mealSlots: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4 }, mealSlot: { flexBasis: '44%', flexGrow: 1, minHeight: target, justifyContent: 'center', alignItems: 'center', borderBottomWidth: 2, borderBottomColor: colors.line, paddingHorizontal: 8 }, mealSlotOn: { borderBottomColor: colors.accent }, mealSlotText: { fontSize: 14, color: colors.muted }, mealSlotTextOn: { color: colors.ink, fontWeight: '500' },
  menuLayout: {gap: 20}, menuLayoutWide: {flexDirection: 'row', alignItems: 'flex-start'}, menuList: {gap: 18}, menuListWide: {flex: 1.6, minWidth: 0}, menuAside: {gap: 16}, menuAsideWide: {flex: 1, minWidth: 280},
  weekHead: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }, range: { color: colors.ink, fontSize: 14, lineHeight: 22, fontWeight: '500' }, weekNav: { flexDirection: 'row', alignItems: 'center', gap: 8 }, arrow: { minWidth: target, minHeight: target, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  days: { flexDirection: 'row', gap: 4 }, day: { flex: 1, minWidth: 0, minHeight: 72, borderRadius: 12, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', gap: 6 }, dayToday: { borderColor: colors.line }, daySelected: { backgroundColor: colors.accent, borderColor: colors.accent }, dayName: { color: colors.muted, fontSize: 11, fontWeight: '500' }, dayNumber: { color: colors.ink, fontSize: 18, fontWeight: '400', fontVariant: ['tabular-nums'] }, onAccent: { color: colors.onAccent }, dot: { width: 3, height: 3, borderRadius: 2 },
  card: { gap: 12 }, nutritionCard: {paddingTop: 6, paddingBottom: 12, gap: 12}, summaryHead: {flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: target + 4}, nutritionDetails: {gap: 14, paddingBottom: 18}, cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  nutritionColumns: {flexDirection: 'row', flexWrap: 'wrap', gap: 8}, nutritionColumn: {flex: 1, minWidth: 96, gap: 6}, goalValue: {color: colors.ink, fontSize: 20, lineHeight: 26, fontWeight: '500', fontVariant: ['tabular-nums']}, plannedNutrition: {gap: 8, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line}, plannedLabel: {color: colors.muted, fontSize: 13, lineHeight: 20}, plannedValue: {color: colors.ink, fontSize: 14, lineHeight: 21, fontVariant: ['tabular-nums']}, mealMacros: {color: colors.ink, fontSize: 13, lineHeight: 20, fontVariant: ['tabular-nums']},
  kcalRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }, kcal: { color: colors.ink, fontSize: 24, fontWeight: '400', letterSpacing: -0.4, fontVariant: ['tabular-nums'] }, kcalOf: { color: colors.muted, fontSize: 14, fontWeight: '400', letterSpacing: 0 }, kcalMeta: { color: colors.muted, fontSize: 13 },
  track: { backgroundColor: colors.line, overflow: 'hidden' }, macroRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 }, macroLabel: { width: 56, color: colors.muted, fontSize: 12 }, macroValue: { minWidth: 92, textAlign: 'right', color: colors.ink, fontSize: 12, fontVariant: ['tabular-nums'] },
  slot: { gap: 14 }, slotHeading: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}, slotTitle: { color: colors.muted, fontSize: 13, lineHeight: 19, fontWeight: '500' },
  addFood: {width: target, height: target, alignItems: 'center', justifyContent: 'center', borderRadius: target / 2}, heroAdd: {position: 'absolute', top: 12, right: 12, backgroundColor: colors.card}, plus: {fontSize: 23, lineHeight: 28, color: colors.accent, fontWeight: '300'},
  mealSurface: { gap: 14 }, featuredMeal: { padding: 0, gap: 0 }, featuredClip: { borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' }, featuredCopy: { padding: 20, gap: 6 }, featuredFoot: { paddingHorizontal: 20, paddingBottom: 20, gap: 14 }, featuredTitle: { fontFamily: typography.display, fontSize: 28, lineHeight: 35, fontWeight: '700', color: colors.ink, letterSpacing: -.5 }, detailRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 4 },
  eatenAction: {minHeight: target, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 9, borderRadius: 14, backgroundColor: colors.soft}, eatenActionDone: {backgroundColor: colors.successSoft}, eatenText: {fontSize: 14, lineHeight: 20, color: colors.accent, fontWeight: '500'}, eatenCheck: {width: 20, height: 20, borderWidth: 1.5, borderColor: colors.accent, borderRadius: 6, justifyContent: 'center', alignItems: 'center'},
  mealCard: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 84 }, dashed: { minHeight: 48, paddingVertical: 0 },
  mealName: { color: colors.ink, fontFamily: typography.display, fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3 }, mealMeta: { color: colors.muted, fontSize: 13, lineHeight: 20 }, done: {color: colors.muted, fontSize: 12},
  shoppingCheck: {width: 22, height: 22, borderWidth: 1, borderColor: colors.muted, borderRadius: 5, justifyContent: 'center', alignItems: 'center'}, shoppingChecked: {backgroundColor: colors.ink, borderColor: colors.ink}, shoppingTick: {width: 7, height: 11, borderRightWidth: 2, borderBottomWidth: 2, borderColor: colors.paper, transform: [{rotate: '45deg'}], marginTop: -3},
  emptyMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: target }, emptyTitle: { color: colors.ink, fontSize: 15, fontWeight: '500' },
  inlineAction: { minHeight: target, minWidth: target, justifyContent: 'center', paddingHorizontal: 4 }, link: { color: colors.accent, fontSize: 13, fontWeight: '500' }, disabled: { opacity: 0.55 },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' }, chip: { minHeight: target, paddingHorizontal: 16, borderRadius: 12, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }, chipOn: { backgroundColor: colors.soft }, chipText: { color: colors.muted, fontSize: 14 }, chipTextOn: { color: colors.ink, fontWeight: '500' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 }, sectionTitle: { flex: 1, color: colors.ink, fontFamily: typography.display, fontSize: 23, lineHeight: 30, fontWeight: '700' },
  recipeCard: { gap: 16 }, recipeHead: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: target }, planned: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  ingredient: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }, ingredientName: { flex: 1, color: colors.ink, fontSize: 14, lineHeight: 20 }, amount: { color: colors.ink, fontWeight: '600', fontSize: 15 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 }, stepNumber: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }, stepNumberText: { color: colors.ink, fontWeight: '500', fontSize: 14 }, stepText: { flex: 1, color: colors.ink, fontSize: 14, lineHeight: 22 },
  candidate: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 6 }, candidateText: { flex: 1, minHeight: target, justifyContent: 'center', gap: 2 }, addPill: { minHeight: target, minWidth: target, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' }, addPillText: { color: colors.accent, fontSize: 13, fontWeight: '500' }, usedFor: { color: colors.muted, fontSize: 12 },
});
