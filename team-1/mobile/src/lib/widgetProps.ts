import type { FoodRef } from '@/lib/nudgeCopy';
import type { WidgetModels } from '@/lib/widgetData';
import { WIDGET_SKINS, type WidgetSkin } from '@/lib/widgetSkin';
import type { CookWidgetProps, PastWidgetProps, ShopWidgetProps, ToggleWidgetProps, UseWidgetProps, WeekWidgetProps, LockWidgetProps } from '@/widgets/types';

// Turns the widget models into the plain props the iPhone widgets draw, in the look of the app's theme
// (`skin`). Pure, so it is tested without a phone. `images` says where each picture lives (a file path
// in the shared widget folder), already in the theme's art style.

export interface WidgetImages {
  food: (food: FoodRef) => string | null;
  sproutAsleep: string | null;
  basket: string | null;
}

export interface AllWidgetProps { use: UseWidgetProps; cook: CookWidgetProps; week: WeekWidgetProps; past: PastWidgetProps; shop: ShopWidgetProps; toggle: ToggleWidgetProps; lock: LockWidgetProps }

export function buildWidgetProps(m: WidgetModels, images: WidgetImages, skin: WidgetSkin = WIDGET_SKINS.pixel): AllWidgetProps {
  const BG = skin.tileBg;
  const BAR = skin.bars;
  const TINT = skin.tints;
  const use: UseWidgetProps = m.use
    ? { kind: 'use', skin, calm: false, tint: TINT.cream, name: m.use.food.name, line: m.use.line, count: m.use.dueCount, img: images.food(m.use.food), bg: BG[m.use.food.urgency] }
    : { kind: 'use', skin, calm: true, tint: TINT.fridge, name: 'Nothing due', line: m.calm.next ?? '', count: 0, img: images.sproutAsleep, bg: BG.fresh };

  const cook: CookWidgetProps = m.cook
    ? {
        kind: 'cook', skin, empty: false, tint: TINT.pink, dish: m.cook.dish, tag: m.cook.tag, tagBg: m.cook.missing ? skin.urgent : skin.warm, note: m.cook.note,
        items: m.cook.ingredients.map((i) => ({ img: images.food(i.food), have: i.have, bg: BG[i.urgency ?? 'fresh'] })),
        dishImg: images.food(m.cook.dishFood),
      }
    : { kind: 'cook', skin, empty: true, tint: TINT.pink, dish: 'No idea yet', tag: '', tagBg: skin.surface, note: 'Add food and Cook tonight picks a recipe.', items: [], dishImg: null };

  const week: WeekWidgetProps = {
    kind: 'week', skin, tint: TINT.sky, total: m.week.total,
    days: m.week.days.map((d) => ({ label: d.label, date: d.date, today: d.today, imgs: d.foods.slice(0, 2).map((f) => images.food(f)), more: Math.max(0, d.foods.length - 2), bar: d.tone ? BAR[d.tone] : null })),
  };

  const past: PastWidgetProps = m.past
    ? { kind: 'past', skin, empty: false, tint: TINT.butter, total: m.past.total, rows: m.past.rows.map((r) => ({ name: r.food.name, sub: '', label: r.label, img: images.food(r.food), bg: BG.past })) }
    : { kind: 'past', skin, empty: true, tint: TINT.butter, total: 0, rows: [] };

  const row = (r: { food: FoodRef; sub: string }) => ({ name: r.food.name, sub: r.sub, img: images.food(r.food) });
  const shop: ShopWidgetProps = { kind: 'shop', skin, tint: TINT.sky, tag: m.shop.tag, skip: m.shop.skip.map(row), get: m.shop.get.map(row) };

  const toggle: ToggleWidgetProps = { kind: 'toggle', skin, tint: m.toggle.on ? TINT.shopOn : TINT.cream, on: m.toggle.on, toGet: m.toggle.toGet, img: images.basket };
  const lock: LockWidgetProps = { kind: 'lock', skin, tint: TINT.cream, name: m.use?.food.name ?? null, line: m.use?.line ?? 'Nothing due', count: m.use?.dueCount ?? 0 };
  return { use, cook, week, past, shop, toggle, lock };
}

// iOS stores widget props in a property list, which cannot hold null: one null makes the whole update
// throw. This swaps every null for '' (still "nothing" to the layout) and keeps list positions.
export function storable<T>(value: T): T {
  if (value === null || value === undefined) return '' as T;
  if (Array.isArray(value)) return value.map(storable) as T;
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, storable(v)])) as T;
  return value;
}

// Every food a set of widgets will show, so the app copies just those pictures.
export function foodsInModels(m: WidgetModels): FoodRef[] {
  const foods: FoodRef[] = [];
  if (m.use) foods.push(m.use.food);
  if (m.cook) foods.push(...m.cook.ingredients.map((i) => i.food), m.cook.dishFood);
  for (const d of m.week.days) foods.push(...d.foods.slice(0, 2));
  if (m.past) foods.push(...m.past.rows.map((r) => r.food));
  foods.push(...m.shop.skip.map((r) => r.food), ...m.shop.get.map((r) => r.food));
  return foods;
}
