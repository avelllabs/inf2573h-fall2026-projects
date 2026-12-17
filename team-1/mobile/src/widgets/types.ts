import type { WidgetSkin } from '@/lib/widgetSkin';

// What each iPhone widget is given to draw. Plain JSON only: the widget runs in its own tiny
// JavaScript runtime and can't see the app. Pictures are file paths to PNGs in the shared widget folder.

export interface WidgetRow { name: string; sub: string; img: string | null }
export interface WidgetDay { label: string; date: number; today: boolean; imgs: (string | null)[]; more: number; bar: string | null }
export interface WidgetIngredient { img: string | null; have: boolean; bg: string }

// `skin` is the app theme's widget look (lib/widgetSkin.ts), carried along so the widget can draw it.
interface Base { tint: string; skin: WidgetSkin }
export interface UseWidgetProps extends Base { kind: 'use'; calm: boolean; name: string; line: string; count: number; img: string | null; bg: string }
export interface CookWidgetProps extends Base { kind: 'cook'; empty: boolean; dish: string; tag: string; tagBg: string; note: string; items: WidgetIngredient[]; dishImg: string | null }
export interface WeekWidgetProps extends Base { kind: 'week'; total: number; days: WidgetDay[] }
export interface PastWidgetProps extends Base { kind: 'past'; empty: boolean; total: number; rows: (WidgetRow & { label: string; bg: string })[] }
export interface ShopWidgetProps extends Base { kind: 'shop'; tag: string; skip: WidgetRow[]; get: WidgetRow[] }
export interface ToggleWidgetProps extends Base { kind: 'toggle'; on: boolean; toGet: number; img: string | null }
export interface LockWidgetProps extends Base { kind: 'lock'; name: string | null; line: string; count: number }

export type WidgetProps = UseWidgetProps | CookWidgetProps | WeekWidgetProps | PastWidgetProps | ShopWidgetProps | ToggleWidgetProps | LockWidgetProps;
export type WidgetKind = WidgetProps['kind'];

// The names in app.json (plugins > expo-widgets > widgets) and the open-the-app links.
export const WIDGET_NAMES = {
  use: 'UseToday', cook: 'CookTonight', week: 'ThisWeek', past: 'PastDate', shop: 'BeforeYouShop', toggle: 'ShoppingMode', lock: 'UseFirstLock',
} as const satisfies Record<WidgetKind, string>;
