import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';

import { encodeSpec, eatSoonSpec } from '@/lib/nudgeCopy';
import { nudgeExtras, registerNudgeCategories } from '@/lib/nudgeNative';
import { ensureNotificationChannels, getNotificationPermission } from '@/lib/notificationPermission';
import { notificationsAllowed, topicInfo } from '@/lib/notificationPrefs';
import { adoptAccountReminders } from '@/lib/notificationSettings';
import { NUDGE_GROUP, planNudges, type PlannedNudge } from '@/lib/nudgePlan';
import { posthog } from '@/lib/posthog';
import { localRemindersOnly } from '@/lib/smartReminders';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { useSettingsStore } from '@/store/settingsStore';
import { syncTonightRescue } from '@/lib/tonightRescue';
import { daysUntil } from '@/types/fridge';

// Schedules FridgePal's nudges on the phone itself. Local notifications need no push service, so they
// work in every native build. When a build can receive server pushes, the server sends food reminders
// and this only adds the other nudges.

const PREFIX = 'fp-local:';
const MEMORY_KEY = 'fridgepal-local-nudges';
// Win-back nudges must move when the app is opened; everything else keeps its first planned time.
const MOVES_ON_OPEN = new Set(['winback']);

interface Memory {
  scheduled: Record<string, { fireAt: string; covers: string[]; type: string }>;
  delivered: Record<string, string>;
}

async function readMemory(): Promise<Memory> {
  try {
    const raw = await AsyncStorage.getItem(MEMORY_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return { scheduled: parsed?.scheduled ?? {}, delivered: parsed?.delivered ?? {} };
  } catch {
    return { scheduled: {}, delivered: {} };
  }
}

async function writeMemory(memory: Memory) {
  try {
    await AsyncStorage.setItem(MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // Losing the memory only risks a repeat reminder, never a missed one.
  }
}

export async function cancelLocalNudges() {
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(pending.filter((n) => n.identifier.startsWith(PREFIX)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

let running = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | null = null;
let lastSignature = '';

export function requestReschedule(delay = 1500) {
  if (Platform.OS === 'web') return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    running = running.then(reschedule).catch(() => console.warn('[nudges] could not schedule'));
  }, delay);
}

async function reschedule() {
  // With a Supabase project the fridge belongs to an account; without one it lives on the phone.
  if (supabase && !useAuthStore.getState().session) {
    await cancelLocalNudges();
    lastSignature = '';
    await syncTonightRescue({ enabled: false, hour: 0, minute: 0 }).catch(() => {});
    return;
  }
  const permission = await getNotificationPermission();
  const prefs = useSettingsStore.getState().notifications;
  const fridge = useFridgeStore.getState();
  const settings = useSettingsStore.getState();
  const now = new Date();
  const memory = await readMemory();

  // Anything already fired is remembered so it never repeats.
  for (const [key, s] of Object.entries(memory.scheduled)) {
    if (new Date(s.fireAt) <= now) for (const c of [key, ...s.covers]) memory.delivered[c] ??= s.fireAt;
  }
  // Forget item alerts for dates long gone so the memory stays small.
  const cutoff = Date.now() - 45 * 24 * 60 * 60 * 1000;
  for (const [key, when] of Object.entries(memory.delivered)) if (new Date(when).getTime() < cutoff) delete memory.delivered[key];

  const plan = !notificationsAllowed(prefs, permission) || fridge.loadStatus !== 'ready' ? [] : planNudges({
    now,
    enabled: true,
    hour: prefs.hour,
    minute: prefs.minute,
    groups: prefs.topics,
    serverHandlesFood: !localRemindersOnly(),
    emailRecap: fridge.profile?.emailRecap ?? false,
    emailReminders: fridge.profile?.emailReminders ?? false,
    householdId: fridge.householdId,
    items: fridge.items,
    usedDates: fridge.log.filter((l) => l.outcome === 'used').map((l) => l.decidedDate),
    addedDates: fridge.items.map((i) => i.addedDate),
    progress: fridge.progress,
    memberCount: fridge.household?.members.length ?? 1,
    firstSeenAt: settings.firstSeenAt ?? now.toISOString(),
    lastOpenedAt: settings.lastOpenedAt ?? now.toISOString(),
    delivered: memory.delivered,
  });

  // Keep a nudge's first planned time so reopening the app doesn't keep pushing it back.
  for (const n of plan) {
    const before = memory.scheduled[n.key];
    if (before && !MOVES_ON_OPEN.has(n.type) && new Date(before.fireAt) > now) n.fireAt = new Date(before.fireAt);
  }

  // The theme is part of it: notification pictures are drawn in the theme's art style.
  const signature = JSON.stringify([settings.themeId, plan.map((n) => [n.key, n.fireAt.getTime(), n.title, n.body])]);
  if (signature !== lastSignature) {
    await cancelLocalNudges();
    for (const n of plan) await schedule(n);
    lastSignature = signature;
    if (plan.length) posthog?.capture('nudges_scheduled', countByType(plan));
  }
  memory.scheduled = Object.fromEntries(plan.map((n) => [n.key, { fireAt: n.fireAt.toISOString(), covers: n.covers, type: n.type }]));
  await writeMemory(memory);

  if (fridge.loadStatus === 'ready') {
    await syncTonightRescue({ enabled: notificationsAllowed(prefs, permission) && prefs.topics.food, hour: prefs.hour, minute: prefs.minute })
      .catch(() => console.warn('[nudges] could not update Tonight’s rescue'));
  }
}

function countByType(plan: PlannedNudge[]) {
  const counts: Record<string, number> = { total: plan.length };
  for (const n of plan) counts[n.type] = (counts[n.type] ?? 0) + 1;
  return counts;
}

async function schedule(n: PlannedNudge) {
  const topic = topicInfo(NUDGE_GROUP[n.type]);
  await ensureNotificationChannels();
  await Notifications.scheduleNotificationAsync({
    identifier: `${PREFIX}${n.key}`,
    content: {
      title: n.title,
      body: n.body,
      data: { ...n.data, topic: topic.id },
      // Promotional "New updates" arrive quietly in Notification Center instead of lighting up the screen.
      interruptionLevel: topic.interruptionLevel,
      ...(await nudgeExtras(n.data)),
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.fireAt, channelId: topic.channelId },
  });
}

// Shows a real reminder a few seconds from now, so people can see what they've signed up for.
export async function sendTestNudge(): Promise<boolean> {
  if (await getNotificationPermission() !== 'granted') return false;
  await ensureNotificationChannels();
  const fridge = useFridgeStore.getState();
  const soonest = [...fridge.items].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))[0];
  const spec = soonest ? { ...eatSoonSpec([{ name: soonest.name, category: soonest.category, daysLeft: Math.max(0, daysUntil(soonest.expiryDate)) }]), itemIds: [soonest.id] } : null;
  const data = { kind: 'nudge', nudge: 'test', route: '/', ...(spec ? { nudgeKind: spec.kind, spec: encodeSpec(spec) } : {}) };
  await Notifications.scheduleNotificationAsync({
    content: {
      title: spec?.title ?? 'This is a FridgePal nudge',
      body: spec?.body ?? 'You’ll get one like this when food is close to its date.',
      data,
      ...(await nudgeExtras(data)),
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: topicInfo('food').channelId },
  });
  posthog?.capture('nudge_test_sent');
  return true;
}

// Reschedules whenever the fridge, progress or settings change, and each time the app comes back.
export function startLocalNudges(): () => void {
  if (Platform.OS === 'web') return () => {};
  const settings = useSettingsStore.getState();
  if (!settings.firstSeenAt) settings.setFirstSeenAt(new Date().toISOString());
  settings.setLastOpenedAt(new Date().toISOString());

  const fridge = useFridgeStore.subscribe((state, prev) => {
    if (state.items !== prev.items || state.log !== prev.log || state.progress !== prev.progress || state.household !== prev.household || state.loadStatus !== prev.loadStatus) requestReschedule();
  });
  // Switching notifications off cancels what's queued straight away; other changes can wait a moment.
  // The theme matters too: notification pictures are drawn in its art style.
  const prefs = useSettingsStore.subscribe((state, prev) => {
    if (state.notifications !== prev.notifications) requestReschedule(state.notifications.enabled ? 1500 : 0);
    else if (state.themeId !== prev.themeId) requestReschedule();
  });
  const auth = useAuthStore.subscribe((state, prev) => {
    if (state.session?.user.id === prev.session?.user.id) return;
    lastSignature = '';
    void adoptAccountReminders().catch(() => {}).finally(() => requestReschedule(0));
  });
  // Coming back also catches a permission change made in the Settings app.
  const foreground = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    useSettingsStore.getState().setLastOpenedAt(new Date().toISOString());
    requestReschedule();
  });
  registerNudgeCategories();
  void adoptAccountReminders().catch(() => {}).finally(() => requestReschedule());
  return () => { fridge(); prefs(); auth(); foreground.remove(); };
}
