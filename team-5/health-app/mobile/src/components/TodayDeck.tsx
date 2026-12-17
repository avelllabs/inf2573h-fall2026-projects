import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { itemIdentity, type DayItem } from '../lib/plan-dashboard';
import { DECK_SLOTS, cardIndex, doneOn, mealContent, mealSteps, slotLabel, todayDeck, type DeckCard, type DeckSlot, type MealContent, type SlotState } from '../lib/today-deck';
import type { PortionIngredient } from '../lib/meal-slots';
import { prescriptionSummary } from '../lib/workout-editor';
import { dailyRhythm } from '../lib/daily-rhythm';
import { getDishImageId } from '../lib/dish-images';
import { recipeStateLabel } from '../../../shared/recipes';
import { useAppleDesign } from '../lib/apple-design';
import { useI18n } from '../lib/i18n';
import { useThemeStyles, type AppColors } from '../theme';
import { DishImage } from './DishImage';
import { Button } from './ui';
import { DailyRhythmHero } from './DailyRhythmHero';
import { MotionPressable as Pressable } from './MotionPressable';
import { NavigationSymbol } from './navigation/NavigationSymbol';

type Props = {
  /** All scheduled items; the deck keeps only rows dated `date`. */
  items: DayItem[]; date: string; ready: boolean; busy: boolean; workoutReady: boolean;
  loadFailed?: boolean; onRetry?: () => void;
  /** Hide only the overview hero title when the enclosing page already has a title. */
  embedded?: boolean;
  goal?: string | null; onGoal?: () => void; onSmallerStep?: () => void;
  activeWorkout?: React.ReactNode; nutrition?: React.ReactNode; checkIn?: React.ReactNode;
  onItem: (row: DayItem) => void; onComplete: (row: DayItem) => void; onStart: (rows: DayItem[]) => void;
  onPlan: () => void; onAskCoach: () => void; onLogMeal: (row?: DayItem) => void; onUnplannedWorkout: () => void;
};
type Gesture = { x: number; y: number; lastX: number; identifier: string | null; axis: 'pending' | 'horizontal' | 'vertical' | 'cancelled'; claimed: boolean };

/**
 * Today as one deck: overview, workout, then one card per planned meal slot. Swipe, arrows or the overview rows change card.
 * Rendering never writes; checkmarks go through onComplete and eaten food through onLogMeal, which stay separate records.
 */
export function TodayDeck({ items, date, ready, busy, workoutReady, loadFailed = false, embedded = false, onRetry, goal, onGoal, onSmallerStep, activeWorkout, nutrition, checkIn, onItem, onComplete, onStart, onPlan, onAskCoach, onLogMeal, onUnplannedWorkout }: Props) {
  const { t, language } = useI18n(); const { reducedMotion } = useAppleDesign(); const ui = useThemeStyles(createStyles);
  const deck = todayDeck(items, date, ready);
  const rhythm = dailyRhythm(items, date, ready, Boolean(activeWorkout));
  const [cardKey, setCardKey] = useState<string>('overview');
  const [cardWidth, setCardWidth] = useState(340);
  const [openSteps, setOpenSteps] = useState<Record<string, boolean>>({});
  const [openDetails, setOpenDetails] = useState<Record<string, boolean>>({});
  const [showPlanNotes, setShowPlanNotes] = useState(false);
  const [offset] = useState(() => new Animated.Value(0));
  const navigating = useRef(false);
  const motionGeneration = useRef(0);
  const gesture = useRef<Gesture>({ x: 0, y: 0, lastX: 0, identifier: null, axis: 'cancelled', claimed: false });
  const index = cardIndex(deck.cards, cardKey); const card = deck.cards[index]; const last = deck.cards.length - 1;
  const width = Math.max(1, cardWidth);
  const cardSet = deck.cards.map(item => item.key).join('|');

  const resetMotion = useCallback(() => {
    motionGeneration.current++;
    navigating.current = false;
    gesture.current.identifier = null; gesture.current.axis = 'cancelled'; gesture.current.claimed = false;
    offset.stopAnimation(); offset.setValue(0);
  }, [offset]);
  // A rotation, refreshed card set or motion preference change invalidates in-flight callbacks.
  useEffect(() => { resetMotion(); return resetMotion; }, [resetMotion, width, date, cardSet, reducedMotion]);
  // Motion follows an explicit gesture or tap; the page never nudges itself on entry.
  useFocusEffect(useCallback(() => {
    const stop = resetMotion;
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') stop(); });
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', stop) : undefined;
    return () => { stop(); subscription.remove(); blur?.remove(); };
  }, [resetMotion]));

  function resetPosition() {
    if (reducedMotion) offset.setValue(0);
    else Animated.spring(offset, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 0 }).start();
  }
  function go(target: number) {
    if (navigating.current) return;
    if (target < 0 || target > last || target === index) { resetPosition(); return; }
    const direction = target > index ? 1 : -1; const key = deck.cards[target].key;
    navigating.current = true;
    const generation = ++motionGeneration.current;
    const finish = () => { if (generation === motionGeneration.current) navigating.current = false; };
    const deal = () => {
      if (generation !== motionGeneration.current) return;
      setCardKey(key);
      offset.setValue(reducedMotion ? 0 : direction * width);
      if (reducedMotion) finish(); else Animated.spring(offset, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 0 }).start(finish);
    };
    if (reducedMotion) deal();
    else Animated.timing(offset, { toValue: -direction * width, duration: 150, useNativeDriver: true }).start(({ finished }) => { if (finished) deal(); else finish(); });
  }
  const jump = (key: DeckCard['key']) => go(deck.cards.findIndex(item => item.key === key));
  function cancelSwipe() {
    gesture.current.identifier = null; gesture.current.axis = 'cancelled'; gesture.current.claimed = false;
    if (!navigating.current) resetPosition();
  }

  const done = (row: DayItem) => doneOn(row, date);
  const rowKey = (row: DayItem) => itemIdentity(row.plan.id, row.plan.version, row.index);
  const cardName = (item: DeckCard) => item.kind === 'overview' ? t('At a glance', '今日总览') : item.kind === 'workout' ? t('Workout', '训练') : t(...slotLabel(item.slot));
  const position = `${index + 1} / ${deck.cards.length}`;
  const minutesText = `${deck.minutes}${deck.unknownMinutes ? '+' : ''} ${t('min', '分钟')}`;
  const workoutTitle = deck.workout.length && deck.workout.every(row => row.plan.id === deck.workout[0].plan.id) ? deck.workout[0].plan.title : t('Today’s training', '今天的训练');
  const check = (row: DayItem) => <Pressable accessibilityRole="checkbox" accessibilityLabel={done(row) ? t(`Review ${row.item.label} completion`, `查看${row.item.label}完成状态`) : t(`Mark ${row.item.label} done`, `标记${row.item.label}完成`)} accessibilityState={{ checked: done(row), disabled: busy || !ready }} disabled={busy || !ready} onPress={() => onComplete(row)} style={ui.check}><View style={[ui.mark, done(row) && ui.markDone]}>{done(row) && <View style={ui.tickGlyph} />}</View></Pressable>;
  const startButton = (compact: boolean) => {
    if (activeWorkout) return compact ? <Pressable accessibilityRole="button" accessibilityLabel={t('Continue workout', '继续训练')} accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => onStart(deck.remainingWorkout.length ? deck.remainingWorkout : deck.workout)} style={ui.startPill}><Text style={ui.startPillText}>{t('Continue', '继续')}</Text></Pressable>
      : <Button title={t('Continue workout', '继续训练')} disabled={busy} onPress={() => onStart(deck.remainingWorkout.length ? deck.remainingWorkout : deck.workout)} />;
    if (!deck.remainingWorkout.length) return null;
    const disabled = busy || !workoutReady;
    return compact ? <Pressable accessibilityRole="button" accessibilityLabel={t('Start today’s workout', '开始今天的训练')} accessibilityState={{ disabled }} disabled={disabled} onPress={() => onStart(deck.remainingWorkout)} style={[ui.startPill, disabled && ui.faded]}><Text style={ui.startPillText}>{t('Start', '开始')}</Text></Pressable>
      : <Button title={t('Start today’s workout', '开始今天的训练')} disabled={disabled} onPress={() => onStart(deck.remainingWorkout)} />;
  };
  const slotMark = (slot: SlotState) => slot.state === 'done' ? <View style={[ui.mark, ui.markDone]}><View style={ui.tickGlyph} /></View>
    : slot.state === 'partial' ? <View style={[ui.mark, ui.markPartial]}><View style={ui.partialDot} /></View>
      : <View style={[ui.mark, slot.state === 'empty' && ui.markEmpty]} />;
  const slotStatus = (slot: SlotState) => slot.state === 'done' ? t('done', '已完成') : slot.state === 'partial' ? t(`${slot.done} of ${slot.rows.length} done`, `已完成 ${slot.done}/${slot.rows.length}`) : slot.state === 'planned' ? t('planned', '已安排') : t('nothing planned', '没有安排');
  function openNextStep() {
    if (rhythm.next === 'workout' || rhythm.next === 'resume') onStart(rhythm.workout.length ? rhythm.workout : deck.workout);
    else if (rhythm.next === 'meal' && rhythm.meal) jump(DECK_SLOTS.find(slot => deck.slots[slot].rows.includes(rhythm.meal!)) ?? 'more');
    else if (rhythm.next === 'review') go(1);
    else onAskCoach();
  }

  function overview() {
    if (!ready && loadFailed) return <View style={ui.loadingPanel}>
      <Text accessibilityRole="header" style={ui.title}>{t('Your day couldn’t load.', '今天的安排暂时无法加载。')}</Text>
      <Text style={ui.body}>{t('Try again to see your saved plan.', '重试以查看已保存的安排。')}</Text>
      {onRetry && <Button title={t('Try again', '重试')} disabled={busy} onPress={onRetry} />}
    </View>;
    if (!ready) return <View style={ui.loadingPanel}>
      <Text accessibilityRole="header" style={ui.title}>{t('Loading your day…', '正在整理今天…')}</Text>
      {[0, 1, 2].map(key => <View key={key} style={ui.skeleton} />)}
    </View>;
    return <View style={[ui.overviewLayout, width >= 900 && ui.overviewWide]}>
      <View style={[ui.rhythmColumn, width >= 900 && ui.rhythmColumnWide]}><DailyRhythmHero rhythm={rhythm} goal={goal} hideTitle={embedded} disabled={busy || ((rhythm.next === 'workout' || rhythm.next === 'resume') && !workoutReady)} onPrimary={openNextStep} onSmallerStep={onSmallerStep} onGoal={onGoal} /></View>
      <View style={[ui.agenda, width >= 900 && ui.agendaWide]}>
        <View style={ui.agendaHeading}><Text accessibilityRole="header" style={ui.agendaTitle}>{t('Your day', '今日安排')}</Text><Pressable accessibilityRole="button" accessibilityLabel={deck.today.length ? t('This week', '查看本周') : t('Plan it myself', '自己安排')} onPress={onPlan} style={ui.linkButton}><Text style={ui.link}>{deck.today.length ? t('This week', '查看本周') : t('Plan it myself', '自己安排')}</Text><NavigationSymbol name="arrowUpRight" color={ui.link.color} size={16}/></Pressable></View>
        {!deck.today.length && <Text style={ui.body}>{t('Nothing is planned for today.', '今天还没有安排。')}</Text>}
        {deck.workout.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={t(`${workoutTitle}, ${deck.workoutDone} of ${deck.workout.length} done, open workout card`, `${workoutTitle}，已完成 ${deck.workoutDone}/${deck.workout.length}，打开训练卡`)} onPress={() => jump('workout')} style={ui.agendaRow}>
          {slotMark({ rows: deck.workout, done: deck.workoutDone, state: deck.workoutDone === deck.workout.length ? 'done' : deck.workoutDone ? 'partial' : 'planned' })}<View style={ui.grow}><Text numberOfLines={1} style={ui.rowTitle}>{workoutTitle}</Text><Text style={ui.meta}>{t('Training', '训练')} · {minutesText}</Text></View><NavigationSymbol name="chevronRight" color={ui.chevron.color} size={18}/>
        </Pressable>}
        {DECK_SLOTS.filter(slot => deck.slots[slot].rows.length).map(slot => {
          const state = deck.slots[slot]; const names = state.rows.map(row => row.item.label).join(' · ');
          return <Pressable key={slot} accessibilityRole="button" accessibilityLabel={`${t(...slotLabel(slot))}: ${names}, ${slotStatus(state)}, ${t('open card', '打开卡片')}`} onPress={() => jump(slot)} style={ui.agendaRow}>
            {slotMark(state)}<View style={ui.grow}><Text numberOfLines={1} style={ui.rowTitle}>{names}</Text><Text style={ui.meta}>{t(...slotLabel(slot))}</Text></View><NavigationSymbol name="chevronRight" color={ui.chevron.color} size={18}/>
          </Pressable>;
        })}
        {!deck.workout.length && <Pressable accessibilityRole="button" accessibilityState={{ disabled: !workoutReady }} disabled={!workoutReady} onPress={onUnplannedWorkout} style={ui.linkButton}><Text style={ui.link}>{t('Choose a workout', '选择训练')}</Text><NavigationSymbol name="arrowUpRight" color={ui.link.color} size={16}/></Pressable>}
      </View>
    </View>;
  }
  function workoutCard(rows: DayItem[]) {
    return <>
      <Text style={ui.context}>{t('Workout', '训练')} · {position}</Text>
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={ui.title}>{workoutTitle}</Text>
      <Text style={ui.meta}>{t(`${rows.length} ${rows.length === 1 ? 'movement' : 'movements'}`, `${rows.length} 个动作`)} · {minutesText} · {t(`${deck.workoutDone} done`, `已完成 ${deck.workoutDone}`)}</Text>
      {deck.unknownMinutes > 0 && <Text style={ui.note}>{t(`${deck.unknownMinutes} movements still need a set time.`, `还有 ${deck.unknownMinutes} 个动作没有设定时长。`)}</Text>}
      <View>{rows.map((row, order) => {
        const meta = prescriptionSummary(row.item, language);
        return <View key={rowKey(row)} style={ui.moveRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${row.item.label}, ${t('view details', '查看详情')}`} onPress={() => onItem(row)} style={ui.rowMain}>
            <View style={ui.number}><Text style={ui.numberText}>{order + 1}</Text></View>
            <View style={ui.grow}><Text numberOfLines={2} style={[ui.rowTitle, done(row) && ui.mutedText]}>{row.item.label}</Text>{meta ? <Text numberOfLines={1} style={ui.meta}>{meta}</Text> : null}</View>
            <Text style={ui.minutes}>{row.item.minutes == null ? t('Set time', '待定时长') : `${row.item.minutes} ${t('min', '分钟')}`}</Text>
          </Pressable>
          {check(row)}
        </View>;
      })}</View>
      <View style={ui.stack}>{startButton(false) ?? <Text style={ui.note}>{t('Every movement planned today has a mark. Tap a circle to review it.', '今天安排的动作都已标记，点圆圈可以查看。')}</Text>}</View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: showPlanNotes }} onPress={() => setShowPlanNotes(value => !value)} style={ui.linkButton}><Text style={ui.link}>{t('About plan marks', '关于计划标记')}</Text><NavigationSymbol name={showPlanNotes ? 'minus' : 'plus'} color={ui.link.color} size={16}/></Pressable>
      {showPlanNotes && <Text style={ui.note}>{t('A finished workout counts as activity; the first activity today earns +10 gems. Checkmarks track the plan only.', '完成的训练算一次运动，今天的第一次运动可获得 +10 宝石。勾选只表示计划完成。')}</Text>}
    </>;
  }

  function ingredientRow(item: PortionIngredient, key: string) {
    return <View key={key} style={ui.ingredient}><Text selectable style={ui.ingredientName}>{item.name}</Text><View style={ui.amountBox}><Text style={ui.amount}>{item.amount} {item.unit}</Text><Text style={ui.meta}>{recipeStateLabel(item.state, language)}</Text></View></View>;
  }
  function mealDetails(content: MealContent) {
    if (content.kind === 'home') return <>
      <View style={ui.portion}><Text style={ui.label}>{t(`This meal: ${content.portionServings} of ${content.servings} ${content.servings === 1 ? 'serving' : 'servings'}`, `本餐 ${content.portionServings} 份（菜谱共 ${content.servings} 份）`)}</Text>{content.source === 'ai' && <Text style={ui.note}>{t('AI-planned recipe · check portions and allergies before cooking.', 'AI 规划菜谱 · 做之前请核对份量和过敏原。')}</Text>}</View>
      <Text style={ui.section}>{t('Ingredients · this meal', '食材 · 本餐用量')}{content.total ? ` · ${content.total}` : ''}</Text>
      <View>{content.ingredients.map((item, i) => ingredientRow(item, `i${i}`))}</View>
      {content.seasonings.length > 0 && <><Text style={ui.section}>{t('Seasonings', '调料')}</Text><View>{content.seasonings.map((item, i) => ingredientRow(item, `s${i}`))}</View></>}
      {content.notes ? <Text selectable style={ui.body}>{content.notes}</Text> : null}
    </>;
    if (content.kind === 'out') return <>
      {content.notes ? <Text selectable style={ui.body}>{content.notes}</Text> : null}
      <Text style={ui.note}>{t('Eating out: no cooking steps. Log what you actually ate from a menu or product entry.', '外食无需制作步骤。记录时可以选择菜单或商品条目。')}</Text>
    </>;
    if (content.kind === 'written') return <>
      <Text style={ui.section}>{t('Ingredients · as written', '食材 · 原文')}</Text>
      <Text selectable style={ui.body}>{content.ingredients}</Text>
      <Text style={ui.note}>{t('This earlier recipe uses written portions. Edit it in Plans to add weights.', '这份旧菜谱使用文字份量，可以在计划里编辑并补充重量。')}</Text>
      {content.notes ? <Text selectable style={ui.body}>{content.notes}</Text> : null}
    </>;
    if (content.kind === 'food') {
      const n = content.nutrients; const one = (value: number) => Math.round(value * 10) / 10;
      const known = [n.kcal === null ? '' : `${Math.round(n.kcal)} kcal`, n.proteinG === null ? '' : t(`Protein ${one(n.proteinG)} g`, `蛋白质 ${one(n.proteinG)} g`), n.carbsG === null ? '' : t(`Carbs ${one(n.carbsG)} g`, `碳水 ${one(n.carbsG)} g`), n.fatG === null ? '' : t(`Fat ${one(n.fatG)} g`, `脂肪 ${one(n.fatG)} g`)].filter(Boolean);
      return <>
        <View style={ui.portion}><Text style={ui.label}>{t(`Planned portion · ${content.quantity} ${content.unit}`, `计划份量 · ${content.quantity} ${content.unit}`)}{content.household ? ` (${content.household})` : ''}</Text><Text style={ui.meta}>{content.name}{content.brand ? ` · ${content.brand}` : ''}</Text></View>
        {known.length > 0 && <View style={ui.tags}>{known.map(text => <View key={text} style={ui.tag}><Text style={ui.tagText}>{text}</Text></View>)}</View>}
        <Text style={ui.note}>{known.length < 4 ? t('From the saved label for this portion. Values the label does not give stay unknown.', '按已保存的营养标签和本餐份量计算；标签没有的数值保持未知。') : t('From the saved label for this portion. Planning is not an intake record.', '按已保存的营养标签和本餐份量计算。计划不等于实际摄入。')}</Text>
      </>;
    }
    return content.text ? <Text selectable numberOfLines={6} style={ui.body}>{content.text}</Text> : null;
  }
  function mealBlock(row: DayItem, first: boolean) {
    const content = mealContent(row.item); const steps = mealSteps(content); const id = rowKey(row); const open = Boolean(openSteps[id]);
    const detailsOpen = Boolean(openDetails[id]);
    const dish = getDishImageId(row.item.label); const status = row.progress?.local_date === date ? row.progress.status : null;
    const kind = content.kind === 'out' ? t('Eating out', '外食') : content.kind === 'food' ? t('Planned food', '计划食物') : content.kind === 'text' ? row.plan.title : t('Home cooking', '自己做');
    const disabled = busy || !ready;
    return <View key={id} style={[ui.mealBlock, !first && ui.mealDivider]}>
      <View style={ui.mealHead}>{dish && <DishImage dishId={dish} size={52} />}<View style={ui.grow}><Text accessibilityRole={first ? 'header' : undefined} accessibilityLiveRegion={first ? 'polite' : undefined} style={first ? ui.title : ui.mealName}>{row.item.label}</Text><Text style={ui.meta}>{kind}{row.item.minutes == null ? '' : ` · ${row.item.minutes} ${t('min', '分钟')}`}</Text></View></View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: detailsOpen }} accessibilityLabel={t(`Portions and details for ${row.item.label}`, `查看${row.item.label}的份量和详情`)} onPress={() => setOpenDetails(value => ({ ...value, [id]: !value[id] }))} style={ui.detailToggle}><Text style={ui.link}>{t('Portions & details', '份量和详情')}</Text><NavigationSymbol name={detailsOpen ? 'minus' : 'plus'} color={ui.chevron.color} size={18}/></Pressable>
      {detailsOpen && mealDetails(content)}
      {steps.length > 0 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={open ? t(`Hide steps for ${row.item.label}`, `收起${row.item.label}的步骤`) : t(`Get steps for ${row.item.label}`, `查看${row.item.label}的步骤`)} onPress={() => setOpenSteps(value => ({ ...value, [id]: !value[id] }))} style={ui.stepsToggle}><Text style={ui.stepsToggleText}>{open ? t('Hide steps', '收起步骤') : t('Get steps', '查看步骤')}</Text></Pressable>}
      {open && <View style={ui.steps}>{steps.map((step, i) => <View key={i} style={ui.step}><View style={ui.number}><Text style={ui.numberText}>{i + 1}</Text></View><Text selectable style={ui.stepText}>{step}</Text></View>)}</View>}
      <View style={ui.mealActions}>
        <Pressable accessibilityRole="checkbox" accessibilityLabel={done(row) ? t(`Review ${row.item.label} completion`, `查看${row.item.label}完成状态`) : t(`Mark ${row.item.label} done`, `标记${row.item.label}完成`)} accessibilityState={{ checked: done(row), disabled }} disabled={disabled} onPress={() => onComplete(row)} style={[ui.doneButton, done(row) && ui.doneButtonOn, disabled && ui.faded]}>
          <Text style={[ui.doneText, done(row) && ui.doneTextOn]}>{status === 'done' ? t('Done', '已完成') : status === 'partial' ? t('Partly done', '部分完成') : status === 'skipped' ? t('Skipped', '已跳过') : t('Done', '完成')}</Text>
        </Pressable>
        <View style={ui.grow}><Button title={t('Log what I ate', '记录我吃了什么')} onPress={() => onLogMeal(row)} /></View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`${row.item.label}, ${t('view details', '查看详情')}`} onPress={() => onItem(row)} style={ui.linkButton}><Text style={ui.link}>{t('Details & shopping list', '详情和购物清单')}</Text><NavigationSymbol name="chevronRight" color={ui.link.color} size={16}/></Pressable>
    </View>;
  }
  function mealCard(slot: DeckSlot, rows: DayItem[]) {
    const state = deck.slots[slot];
    return <>
      <View style={ui.cardHead}><Text style={[ui.context, ui.grow]}>{t(...slotLabel(slot))} · {position}</Text><View style={[ui.tag, state.state === 'done' && ui.tagDone]}><Text style={[ui.tagText, state.state === 'done' && ui.tagDoneText]}>{state.state === 'done' ? t('Done', '已完成') : state.state === 'partial' ? t(`${state.done} of ${rows.length} done`, `已完成 ${state.done}/${rows.length}`) : t('Planned', '已安排')}</Text></View></View>
      {rows.map((row, i) => mealBlock(row, i === 0))}
      <Text style={ui.note}>{t('Done marks the plan. Log what you ate to count it in today’s nutrition.', '“完成”只标记计划；记录实际吃了什么才会计入今天的营养。')}</Text>
    </>;
  }

  return <>
    {checkIn}
    {(!ready || card.kind === 'workout') && activeWorkout}
    <View style={[ui.stage, card.kind === 'overview' && ui.overviewStage]} onLayout={event => setCardWidth(event.nativeEvent.layout.width)}>
      <Animated.View
        // Capture only deliberate horizontal motion; vertical scrolling stays with the page.
        onStartShouldSetResponderCapture={event => {
          if (event.nativeEvent.touches.length !== 1) { cancelSwipe(); return false; }
          const { pageX, pageY, identifier } = event.nativeEvent;
          gesture.current = { x: pageX, y: pageY, lastX: pageX, identifier, axis: 'pending', claimed: false };
          return false;
        }}
        onMoveShouldSetResponderCapture={event => {
          const start = gesture.current;
          if (navigating.current || deck.cards.length < 2 || start.identifier === null || start.axis === 'vertical' || start.axis === 'cancelled') return false;
          if (event.nativeEvent.touches.length !== 1) { cancelSwipe(); return false; }
          const touch = event.nativeEvent.touches.find(item => item.identifier === start.identifier);
          if (!touch) return false;
          const dx = touch.pageX - start.x; const dy = touch.pageY - start.y;
          if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) { start.axis = 'vertical'; return false; }
          if (Math.abs(dx) <= 18 || Math.abs(dx) <= Math.abs(dy) * 1.5) return false;
          start.axis = 'horizontal'; start.lastX = touch.pageX;
          return true;
        }}
        onResponderGrant={() => {
          gesture.current.claimed = true; offset.stopAnimation();
          // React Native uses this return value to block Android native interception.
          return true;
        }}
        onResponderStart={event => { if (event.nativeEvent.touches.length !== 1) cancelSwipe(); }}
        onResponderMove={event => {
          const start = gesture.current;
          if (!start.claimed || start.axis !== 'horizontal') return;
          const touch = event.nativeEvent.touches.find(item => item.identifier === start.identifier);
          if (event.nativeEvent.touches.length !== 1 || !touch) { cancelSwipe(); return; }
          start.lastX = touch.pageX;
          const dx = touch.pageX - start.x;
          if (!reducedMotion) offset.setValue(dx * ((index === 0 && dx > 0) || (index === last && dx < 0) ? 0.2 : 1));
        }}
        onResponderRelease={event => {
          const start = gesture.current;
          const touch = event.nativeEvent.changedTouches.find(item => item.identifier === start.identifier);
          const dx = (touch?.pageX ?? start.lastX) - start.x;
          const canPage = start.claimed && start.axis === 'horizontal';
          start.identifier = null; start.axis = 'cancelled'; start.claimed = false;
          if (canPage && Math.abs(dx) > width * 0.2) go(index + (dx < 0 ? 1 : -1)); else if (!navigating.current) resetPosition();
        }}
        onResponderTerminate={cancelSwipe}
        onResponderReject={cancelSwipe}
        onResponderTerminationRequest={() => false}
        style={[ui.card, card.kind === 'overview' && ui.overviewCard, { transform: [{ translateX: offset }] }]}>
        {card.kind === 'overview' ? overview() : card.kind === 'workout' ? workoutCard(card.rows) : mealCard(card.slot, card.rows)}
      </Animated.View>
    </View>
    {deck.cards.length > 1 && <View style={ui.controls}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Previous card', '上一张')} accessibilityState={{ disabled: index === 0 }} disabled={index === 0} onPress={() => go(index - 1)} style={[ui.arrow,index === 0 && ui.faded]}><NavigationSymbol name="chevronLeft" color={ui.arrowText.color} size={22}/></Pressable>
      <View accessible accessibilityRole="adjustable" accessibilityLabel={t('Today’s cards', '今天的卡片')} accessibilityValue={{ text: `${position} · ${cardName(card)}` }} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={event => go(index + (event.nativeEvent.actionName === 'increment' ? 1 : -1))} style={ui.dots}>
        <Text style={ui.pagePosition}>{cardName(card)} <Text style={ui.positionCount}>· {position}</Text></Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Next card', '下一张')} accessibilityState={{ disabled: index === last }} disabled={index === last} onPress={() => go(index + 1)} style={[ui.arrow,index === last && ui.faded]}><NavigationSymbol name="chevronRight" color={ui.arrowText.color} size={22}/></Pressable>
    </View>}
    {nutrition}
    {card.kind !== 'overview' && <Pressable accessibilityRole="button" onPress={() => go(0)} style={ui.linkButton}><NavigationSymbol name="chevronLeft" color={ui.link.color} size={16}/><Text style={ui.link}>{t('Back to my day', '回到今日总览')}</Text></Pressable>}
  </>;
}

const createStyles = (colors: AppColors, target: number) => StyleSheet.create({
  stage: { paddingTop: 0, paddingBottom: 0 },
  overviewStage: { paddingTop: 0, paddingBottom: 0 }, overviewCard: { backgroundColor: 'transparent', borderWidth: 0, padding: 0, minHeight: 0 },
  overviewLayout: { gap: 24 }, overviewWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 32 }, rhythmColumn: { minWidth: 0 }, rhythmColumnWide: { flex: 1 },
  loadingPanel: { padding: 24, gap: 16, borderRadius: 24, backgroundColor: colors.card },
  agenda: { gap: 0, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }, agendaWide: { flex: 0.85, minWidth: 0 }, agendaHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  agendaTitle: { fontSize: 17, lineHeight: 24, fontWeight: '500', letterSpacing: -0.3, color: colors.ink },
  agendaRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 72, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, paddingVertical: 14 },
  card: { borderRadius: 16, backgroundColor: colors.card, padding: 20, gap: 16, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  context: { fontSize: 12, fontWeight: '500', color: colors.muted },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '600', letterSpacing: -0.7, color: colors.ink },
  lead: { fontSize: 17, lineHeight: 24, fontWeight: '600', color: colors.ink },
  body: { fontSize: 14, lineHeight: 21, color: colors.ink }, note: { fontSize: 12, lineHeight: 19, color: colors.muted },
  label: { fontSize: 13, fontWeight: '500', color: colors.ink }, meta: { fontSize: 12, lineHeight: 18, color: colors.muted },
  section: { fontSize: 12, fontWeight: '500', color: colors.muted, marginTop: 4 },
  grow: { flex: 1, minWidth: 0 }, stack: { gap: 8 }, links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18 },
  skeleton: { height: 48, borderRadius: 14, backgroundColor: colors.surfaceContainer },
  slotRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: target, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: target, paddingVertical: 4 },
  rowTitle: { fontSize: 16, lineHeight: 22, fontWeight: '500', color: colors.ink }, mutedText: { color: colors.muted }, slotLabel: { fontSize: 12, fontWeight: '500', color: colors.muted },
  chevron: { fontSize: 18, color: colors.muted },
  mark: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' }, markEmpty: { borderStyle: 'dashed' },
  markDone: { backgroundColor: colors.success, borderColor: colors.success }, tickGlyph: { width: 6, height: 10, borderRightWidth: 2, borderBottomWidth: 2, borderColor: colors.card, transform: [{ rotate: '45deg' }], marginTop: -3 },
  markPartial: { borderColor: colors.success }, partialDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  startPill: { minHeight: target, minWidth: target, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }, startPillText: { color: colors.paper, fontWeight: '600', fontSize: 12 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 'auto', paddingTop: 4 },
  track: { flex: 1, height: 6, backgroundColor: colors.soft, borderRadius: 3, overflow: 'hidden' }, fill: { height: '100%', backgroundColor: colors.accent },
  moveRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  number: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }, numberText: { color: colors.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  minutes: { fontSize: 12, fontWeight: '500', color: colors.muted, fontVariant: ['tabular-nums'] },
  check: { width: target, minHeight: target, justifyContent: 'center', alignItems: 'center' },
  portion: { paddingVertical: 8, gap: 4 },
  ingredient: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  ingredientName: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 20, color: colors.ink }, amountBox: { alignItems: 'flex-end', gap: 1 }, amount: { fontSize: 14, fontWeight: '500', color: colors.ink, fontVariant: ['tabular-nums'] },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, tag: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: colors.surfaceContainer }, tagText: { fontSize: 12, fontWeight: '500', color: colors.muted },
  tagDone: { backgroundColor: colors.successSoft }, tagDoneText: { color: colors.success },
  mealBlock: { gap: 10 }, mealDivider: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 14 }, mealHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mealName: { fontSize: 18, lineHeight: 24, fontWeight: '600', color: colors.ink },
  detailToggle: { minHeight: target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  stepsToggle: { minHeight: target, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft }, stepsToggleText: { fontSize: 14, fontWeight: '500', color: colors.ink },
  steps: { gap: 16, paddingVertical: 8 }, step: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 }, stepText: { flex: 1, fontSize: 14, lineHeight: 21, color: colors.ink },
  mealActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  doneButton: { minHeight: target, minWidth: 92, paddingHorizontal: 14, borderRadius: 24, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  doneButtonOn: { backgroundColor: colors.successSoft, borderColor: colors.successSoft }, doneText: { fontSize: 14, fontWeight: '600', color: colors.ink }, doneTextOn: { color: colors.success },
  linkButton: { minHeight: target, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6 }, link: { fontSize: 13, lineHeight: 20, fontWeight: '500', color: colors.ink },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: -16 },
  arrow: { width: target, height: target, alignItems: 'center', justifyContent: 'center' }, arrowText: { fontSize: 26, color: colors.muted }, faded: { opacity: 0.35 },
  dots: { flexDirection: 'row', alignItems: 'center', minHeight: target, paddingHorizontal: 6 }, pagePosition: { fontSize: 13, color: colors.ink }, positionCount: { color: colors.muted, fontVariant: ['tabular-nums'] },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 14 },
});
