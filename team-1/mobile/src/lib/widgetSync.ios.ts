import { addUserInteractionListener, widgetsDirectory } from 'expo-widgets';
import { Directory } from 'expo-file-system';
import { AppState } from 'react-native';

import { ensureSpriteFiles } from '@/lib/spriteFiles';
import { themeArtFiles } from '@/lib/themeArtFiles';
import { widgetSkin } from '@/lib/widgetSkin';
import { foodsInModels, buildWidgetProps, storable, type WidgetImages } from '@/lib/widgetProps';
import { buildWidgetModels, type WidgetModels } from '@/lib/widgetData';
import { supabase } from '@/lib/supabase';
import { SHOPPING_MODE_HOURS, reconcileShoppingMode, shoppingModeOn, type ShoppingModeState } from '@/lib/shoppingMode';
import { useFridgeStore } from '@/store/fridgeStore';
import { useSettingsStore } from '@/store/settingsStore';
import { WIDGETS } from '@/widgets';
import type { ToggleWidgetProps, WidgetKind } from '@/widgets/types';

// Keeps the iPhone widgets in step with the fridge. Each widget gets a timeline for the next 7 days, one
// entry per midnight, so "Good until today" and the week strip are right even if the app never opens.
// Doing this needs a development build with the expo-widgets plugin; it does nothing in Expo Go.

const DAYS = 7;
const TOGGLE_TARGET = 'toggle-shopping-mode';
const startOfDay = (d: Date, plus = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus);

async function syncNow() {
  const now = new Date();
  const fridge = useFridgeStore.getState();
  // Without a Supabase project the fridge lives on the phone and is never "loading".
  const items = !supabase || fridge.loadStatus === 'ready' ? fridge.items : [];
  const shopping = useSettingsStore.getState().shoppingMode;

  // What the widgets will show on each of the next 7 days.
  const days = Array.from({ length: DAYS }, (_, n) => (n === 0 ? now : startOfDay(now, n)));
  const models: WidgetModels[] = days.map((date) => buildWidgetModels(items, date, shopping));

  // The widgets wear the app's theme: its colours and type (skin) and its food pictures (art).
  const theme = useSettingsStore.getState().themeId;
  const skin = widgetSkin(theme);
  const art = themeArtFiles(theme);

  // Copy just the pictures those models use into the folder widgets can read.
  const keys = [...models.flatMap((m) => foodsInModels(m).map(art.keyOf)), art.sproutAsleep, art.basket];
  const files = await ensureSpriteFiles(keys, new Directory(widgetsDirectory, 'sprites'), art.source);
  const images: WidgetImages = { food: (f) => files[art.keyOf(f)] ?? null, sproutAsleep: files[art.sproutAsleep] ?? null, basket: files[art.basket] ?? null };

  const propsByDay = models.map((m) => storable(buildWidgetProps(m, images, skin)));
  for (const kind of Object.keys(WIDGETS) as WidgetKind[]) {
    if (kind === 'toggle') continue;
    WIDGETS[kind].updateTimeline(days.map((date, n) => ({ date, props: propsByDay[n][kind] })));
  }

  // The switch turns itself off after 3 hours, so schedule that too.
  const on = shoppingModeOn(shopping, now);
  const toggleOn = propsByDay[0].toggle;
  const entries = [{ date: now, props: toggleOn }];
  if (on && shopping.since) {
    const off: ToggleWidgetProps = { ...toggleOn, on: false, tint: skin.tints.cream };
    entries.push({ date: new Date(new Date(shopping.since).getTime() + SHOPPING_MODE_HOURS * 60 * 60 * 1000), props: off });
  }
  WIDGETS.toggle.updateTimeline(entries);
}

// Flips only the shopping mode widget, from the background (arriving at or leaving a store). The other
// widgets need the fridge, which a signed-in phone doesn't keep on disk, so they wait for the next open.
// Without this the widget would still say "off" on the next open and win over the store's "on".
export async function setWidgetSwitch(shopping: ShoppingModeState) {
  try {
    const now = new Date();
    const skin = widgetSkin(useSettingsStore.getState().themeId);
    const entries = await WIDGETS.toggle.getTimeline();
    const latest = entries.filter((e) => e.date.getTime() <= now.getTime()).sort((a, b) => b.date.getTime() - a.date.getTime())[0];
    const base: ToggleWidgetProps = latest ? (latest.props as ToggleWidgetProps) : { kind: 'toggle', skin, tint: skin.tints.cream, on: false, toGet: 0, img: null };
    const on = shoppingModeOn(shopping, now);
    const next = [{ date: now, props: { ...base, on, tint: on ? skin.tints.shopOn : skin.tints.cream } }];
    if (on && shopping.since) {
      next.push({ date: new Date(new Date(shopping.since).getTime() + SHOPPING_MODE_HOURS * 60 * 60 * 1000), props: { ...base, on: false, tint: skin.tints.cream } });
    }
    WIDGETS.toggle.updateTimeline(next);
  } catch {
    // No widget extension in this build.
  }
}

// The widget's own switch is the newest tap, so read it back and update the app's setting to match.
async function readSwitchFromWidget() {
  try {
    const now = Date.now();
    const entries = await WIDGETS.toggle.getTimeline();
    const latest = entries.filter((e) => e.date.getTime() <= now).sort((a, b) => b.date.getTime() - a.date.getTime())[0];
    const next = reconcileShoppingMode(latest ? (latest.props as ToggleWidgetProps).on : null, useSettingsStore.getState().shoppingMode);
    if (next) useSettingsStore.setState({ shoppingMode: next });
  } catch {
    // No widget on the home screen yet, or a build without the widget extension: nothing to read.
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;
let running = Promise.resolve();
function requestSync(delay = 1500) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    running = running.then(syncNow).catch((error) => console.warn('[widgets] could not update', error));
  }, delay);
}

export function startWidgetSync(): () => void {
  const fridge = useFridgeStore.subscribe((s, p) => { if (s.items !== p.items || s.loadStatus !== p.loadStatus) requestSync(); });
  // A new theme redraws the widgets straight away in its look.
  const settings = useSettingsStore.subscribe((s, p) => {
    if (s.shoppingMode !== p.shoppingMode) requestSync();
    else if (s.themeId !== p.themeId) requestSync(0);
  });
  const foreground = AppState.addEventListener('change', async (state) => {
    if (state !== 'active') return;
    await readSwitchFromWidget();
    requestSync(0);
  });
  // A tap on the widget's switch while the app is running.
  const taps = addUserInteractionListener((event) => { if (event.target === TOGGLE_TARGET) void readSwitchFromWidget(); });
  void readSwitchFromWidget().then(() => requestSync(0));
  return () => { fridge(); settings(); foreground.remove(); taps.remove(); if (timer) clearTimeout(timer); };
}
