import AsyncStorage from '@react-native-async-storage/async-storage';

import TonightRescue from '../../modules/tonight-rescue';
import { spriteKey } from '@/components/PixelFoodArt';
import { dayKey } from '@/lib/nudgePlan';
import { posthog } from '@/lib/posthog';
import { isFinished, nextMidnight, reconcile, rescueArt, rescueCandidates, retheme, shouldStart, type RescueState } from '@/lib/rescuePlan';
import { useFeedbackStore } from '@/store/feedbackStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { useSettingsStore } from '@/store/settingsStore';

// Keeps Tonight's rescue (Dynamic Island and Lock Screen) in step with the fridge. Called by
// localNudges whenever nudges are rescheduled, so it follows the same settings and timing.

const STARTED_KEY = 'fridgepal-rescue-started';
const PREVIEW_DAY = 'preview';
// The preview runs on its own short clock instead of counting down to midnight, so the whole
// arc (countdown, then "Time's up" or "All rescued") can be seen in one sitting.
export const PREVIEW_MINUTES = 10;

// The Live Activity wears the app's theme, like the home-screen widgets: its colours, type and food pictures.
const currentTheme = () => useSettingsStore.getState().themeId;
const artFor = (theme = currentTheme()) => rescueArt(theme, spriteKey);

export const tonightRescueSupported = () => Boolean(TonightRescue?.isSupported());

// Why a preview can't start: this build has no Live Activity support, or it's switched off for FridgePal.
export function tonightRescueBlocker(): 'build' | 'off' | null {
  if (!TonightRescue) return 'build';
  return TonightRescue.isSupported() ? null : 'off';
}

// Food for the preview when the fridge has nothing in date to show.
const SAMPLE = [
  { name: 'Berries', category: 'produce' as const, daysLeft: 0 },
  { name: 'Spinach', category: 'produce' as const, daysLeft: 1 },
  { name: 'Milk', category: 'dairy' as const, daysLeft: 1 },
];

// Shows Tonight's rescue now, filled with the soonest-dated food in the fridge. Its "Used it" taps count
// like the real one's. Only an empty fridge falls back to sample food, which taps can't change.
export async function previewTonightRescue(): Promise<'fridge' | 'sample' | null> {
  if (!TonightRescue?.isSupported()) return null;
  const theme = currentTheme();
  const art = artFor(theme);
  const fridge = useFridgeStore.getState();
  const real = rescueCandidates(fridge.items, new Date(), art, 365);
  const items = real.length ? real : SAMPLE.map((s, i) => ({ id: `preview-${i}`, name: s.name, sprite: art(s.category, s.name), xp: s.daysLeft === 0 ? 20 : 15, daysLeft: s.daysLeft, status: 'pending' as const, category: s.category }));
  const endsAt = Date.now() + PREVIEW_MINUTES * 60 * 1000;
  const state: RescueState = { items, endsAt, streak: fridge.progress?.streakDays ?? 0, theme };
  try {
    if (!(await TonightRescue.start(PREVIEW_DAY, JSON.stringify(state)))) return null;
    posthog?.capture('rescue_activity_previewed', { source: real.length ? 'fridge' : 'sample', items: items.length });
    return real.length ? 'fridge' : 'sample';
  } catch {
    return null;
  }
}

async function startedOn(): Promise<string | null> {
  try { return await AsyncStorage.getItem(STARTED_KEY); } catch { return null; }
}

// Lock Screen "Used it" taps are queued natively; apply them to the fridge now.
async function applyQueuedTaps() {
  const taps = TonightRescue?.takeActions() ?? [];
  const rescued: string[] = [];
  let xp = 0;
  for (const tap of taps) {
    const fridge = useFridgeStore.getState();
    const item = fridge.items.find((i) => i.id === tap.itemId);
    if (tap.action !== 'used' || !item) continue;
    if (await fridge.resolveItem(item.id, 'used')) {
      rescued.push(item.name);
      xp += useFridgeStore.getState().log.find((l) => l.name === item.name && l.outcome === 'used')?.xp ?? 0;
      posthog?.capture('rescue_activity_used', { from: 'live_activity' });
    }
  }
  if (rescued.length) useFeedbackStore.getState().setNotice(`${rescued.join(' and ')} rescued from your Lock Screen. +${xp} XP`);
}

export async function syncTonightRescue(input: { enabled: boolean; hour: number; minute: number }) {
  if (!TonightRescue?.isSupported()) return;
  await applyQueuedTaps();

  const now = new Date();
  const today = dayKey(now);
  const fridge = useFridgeStore.getState();
  const raw = TonightRescue.current();
  const live = raw ? (JSON.parse(raw) as RescueState & { day: string }) : null;
  const theme = currentTheme();

  // The preview runs until it's finished or dismissed. It follows the fridge and the theme like the real one.
  if (live?.day === PREVIEW_DAY) {
    // Its demo clock ran out: leave "Time's up" showing for a few minutes, then it goes.
    if (Date.now() >= live.endsAt) {
      await TonightRescue.end(JSON.stringify(live), true).catch(() => {});
      return;
    }
    let next = reconcile(live, fridge.items, fridge.log, today);
    next.streak = fridge.progress?.streakDays ?? next.streak;
    if (next.theme !== theme) next = retheme(next, theme, artFor(theme));
    if (isFinished(next)) await TonightRescue.end(JSON.stringify(next), true).catch(() => {});
    else if (JSON.stringify(next) !== JSON.stringify(live)) await TonightRescue.update(JSON.stringify(next)).catch(() => {});
    return;
  }
  if (live) {
    if (!input.enabled || live.day !== today) {
      await TonightRescue.end(JSON.stringify(live), false);
      return;
    }
    let next = reconcile(live, fridge.items, fridge.log, today);
    next.streak = fridge.progress?.streakDays ?? next.streak;
    if (next.theme !== theme) next = retheme(next, theme, artFor(theme));
    if (isFinished(next)) {
      await TonightRescue.end(JSON.stringify(next), true);
      posthog?.capture('rescue_activity_finished', { rescued: next.items.filter((i) => i.status === 'used').length, total: next.items.length });
    } else if (JSON.stringify(next.items) !== JSON.stringify(live.items) || next.streak !== live.streak || next.theme !== live.theme) {
      await TonightRescue.update(JSON.stringify(next));
    }
    return;
  }

  if (!input.enabled) return;
  const items = rescueCandidates(fridge.items, now, artFor(theme));
  if (!shouldStart({ now, hour: input.hour, minute: input.minute, startedOn: await startedOn(), candidates: items.length })) return;
  const state: RescueState = { items, endsAt: nextMidnight(now), streak: fridge.progress?.streakDays ?? 0, theme };
  try {
    if (await TonightRescue.start(today, JSON.stringify(state))) {
      await AsyncStorage.setItem(STARTED_KEY, today).catch(() => {});
      posthog?.capture('rescue_activity_started', { items: items.length });
    }
  } catch {
    // Live Activities can be switched off in Settings; the notification still covers it.
  }
}
