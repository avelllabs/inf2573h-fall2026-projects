import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { AppState, Linking, Platform } from 'react-native';

import { storeRegions, type GroceryStore } from '@/lib/groceryStores';
import { arriveAtStore, leaveStore } from '@/lib/shoppingMode';
import { arriveStoreSpec, encodeSpec, leaveStoreSpec, type DueItem } from '@/lib/nudgeCopy';
import { nudgeExtras } from '@/lib/nudgeNative';
import { ensureNotificationChannels, getNotificationPermission } from '@/lib/notificationPermission';
import { notificationsAllowed, topicInfo } from '@/lib/notificationPrefs';
import { posthog } from '@/lib/posthog';
import { setWidgetSwitch } from '@/lib/widgetSync';
import { useFridgeStore } from '@/store/fridgeStore';
import { useSettingsStore } from '@/store/settingsStore';
import { daysUntil, type FoodCategory } from '@/types/fridge';

// Turns shopping mode on when the phone arrives at one of the person's grocery stores and off when it
// leaves, even with the app closed. iOS watches the stores (geofences) and wakes the app for a few
// seconds on each arrival or departure; this file's task runs then, with no screen.
//
// Needs "Always" location access. With only "While Using", nothing happens in the background and the
// manual switch is the way to turn shopping mode on.
//
// The task must be defined when the JavaScript bundle loads, so index.ts imports this file first.

export const STORE_TASK = 'fridgepal-store-geofence';
const SNAPSHOT_KEY = 'fridgepal-store-snapshot';
const ARRIVE_ID = 'fp-store:arrive';
// Shopping mode comes on straight away, but the notification waits: driving past the store shouldn't
// buzz the phone. Leaving within this time cancels it.
const ARRIVE_NOTIFY_DELAY_S = 120;
// "Back from the store?" only after a real visit.
const LEAVE_NOTIFY_MIN_MS = 8 * 60 * 1000;

type GeofenceEvent = { eventType: Location.GeofencingEventType; region: Location.LocationRegion };
type SnapshotItem = { name: string; category: FoodCategory; expiryDate: string };

const supported = Platform.OS === 'ios' || Platform.OS === 'android';

/* ---------- permission ---------- */

export type StorePermission = 'always' | 'whileUsing' | 'denied' | 'undetermined';

export async function getStorePermission(): Promise<StorePermission> {
  if (!supported) return 'denied';
  const [fg, bg] = await Promise.all([Location.getForegroundPermissionsAsync(), Location.getBackgroundPermissionsAsync()]);
  if (bg.granted) return 'always';
  if (fg.granted) return 'whileUsing';
  return fg.canAskAgain ? 'undetermined' : 'denied';
}

// "While Using" is enough to find stores near you. Asked only when the person taps "Find stores near me".
export async function requestWhileUsingLocation(): Promise<boolean> {
  if (!supported) return false;
  const res = await Location.requestForegroundPermissionsAsync();
  return res.granted;
}

// The upgrade to "Always", asked right after someone has picked their stores. iOS asks for "While Using"
// first if it was never asked.
export async function requestAlwaysLocation(): Promise<StorePermission> {
  if (!supported) return 'denied';
  if (!(await requestWhileUsingLocation())) return getStorePermission();
  await Location.requestBackgroundPermissionsAsync().catch(() => null);
  const permission = await getStorePermission();
  posthog?.capture('store_location_permission', { permission });
  return permission;
}

export function openLocationSettings() {
  void Linking.openSettings();
}

export async function currentPosition(): Promise<{ latitude: number; longitude: number } | null> {
  const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60 * 1000 }).catch(() => null);
  const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null));
  return pos ? { latitude: pos.coords.latitude, longitude: pos.coords.longitude } : null;
}

// An address or postal code to search around, for setting up stores from somewhere else.
export async function placeFromText(text: string): Promise<{ latitude: number; longitude: number } | null> {
  const found = await Location.geocodeAsync(text).catch(() => []);
  return found[0] ? { latitude: found[0].latitude, longitude: found[0].longitude } : null;
}

/* ---------- the background task ---------- */

function settingsHydrated(): Promise<void> {
  if (useSettingsStore.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = useSettingsStore.persist.onFinishHydration(() => {
      stop();
      resolve();
    });
  });
}

// A signed-in fridge isn't kept on disk, so the app leaves a short list of what's due for the task.
async function readSnapshot(): Promise<SnapshotItem[]> {
  try {
    const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
    return raw ? (JSON.parse(raw) as SnapshotItem[]) : [];
  } catch {
    return [];
  }
}

async function mayNotify(): Promise<boolean> {
  const { notifications } = useSettingsStore.getState();
  return notifications.topics.grocery && notificationsAllowed(notifications, await getNotificationPermission());
}

async function scheduleArrival(store: GroceryStore) {
  if (!(await mayNotify())) return;
  const due: DueItem[] = (await readSnapshot())
    .map((i) => ({ name: i.name, category: i.category, daysLeft: daysUntil(i.expiryDate) }))
    .filter((i) => i.daysLeft >= 0 && i.daysLeft <= 7);
  // Shopping mode is already on, so the nudge doesn't offer to turn it on.
  const spec = due.length ? { ...arriveStoreSpec(due), actions: arriveStoreSpec(due).actions.filter((a) => a.id !== 'shopping_mode') } : null;
  const data = { kind: 'nudge', nudge: 'arrive_store', route: '/', ...(spec ? { nudgeKind: spec.kind, spec: encodeSpec(spec) } : {}) };
  await Notifications.scheduleNotificationAsync({
    identifier: ARRIVE_ID,
    content: {
      title: spec?.title ?? 'Shopping mode is on',
      subtitle: `${store.name} · shopping mode on`,
      body: spec ? spec.body : `You’re at ${store.name}. Check your fridge before you buy.`,
      data,
      ...(await nudgeExtras(data)),
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: ARRIVE_NOTIFY_DELAY_S, channelId: topicInfo('grocery').channelId },
  });
}

// Settings > Notifications demo: a playful nudge near the store to scan the receipt afterwards, sent on
// demand without being at a store. Tapping it (or "Scan groceries") opens Add.
export async function sendTestStoreArrival(): Promise<boolean> {
  if (await getNotificationPermission() !== 'granted') return false;
  await ensureNotificationChannels();
  const spec = { ...leaveStoreSpec(), title: 'Grocery Shopping?', body: 'Scan your receipt when done shopping' };
  const data = { kind: 'nudge', nudge: 'test', route: '/add', nudgeKind: spec.kind, spec: encodeSpec(spec) };
  await Notifications.scheduleNotificationAsync({
    content: { title: spec.title, body: spec.body, data, ...(await nudgeExtras(data)) },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: topicInfo('grocery').channelId },
  });
  posthog?.capture('nudge_test_sent', { nudge: 'store_test' });
  return true;
}

async function notifyLeave() {
  if (!(await mayNotify())) return;
  const spec = leaveStoreSpec();
  const data = { kind: 'nudge', nudge: 'leave_store', route: '/add', nudgeKind: spec.kind, spec: encodeSpec(spec) };
  await Notifications.scheduleNotificationAsync({
    content: { title: spec.title, body: spec.body, data, ...(await nudgeExtras(data)) },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: topicInfo('grocery').channelId },
  });
}

export async function handleStoreEvent(event: GeofenceEvent, now = new Date()) {
  await settingsHydrated();
  const settings = useSettingsStore.getState();
  const store = settings.groceryStores.find((s) => s.id === event.region.identifier);
  if (!store || !settings.storeAutoOn) return;
  const before = settings.shoppingMode;

  if (event.eventType === Location.GeofencingEventType.Enter) {
    const next = arriveAtStore(before, store.id, now);
    if (!next) return;
    useSettingsStore.setState({ shoppingMode: next });
    await setWidgetSwitch(next);
    posthog?.capture('shopping_mode_auto', { on: true });
    await scheduleArrival(store).catch(() => {});
    return;
  }

  if (event.eventType === Location.GeofencingEventType.Exit) {
    // Left before the arrival nudge went out: it was a drive-by, so say nothing.
    await Notifications.cancelScheduledNotificationAsync(ARRIVE_ID).catch(() => {});
    const next = leaveStore(before, store.id, now);
    if (!next) return;
    useSettingsStore.setState({ shoppingMode: next });
    await setWidgetSwitch(next);
    const visit = before.since ? now.getTime() - new Date(before.since).getTime() : 0;
    if (!next.on && before.on) {
      posthog?.capture('shopping_mode_auto', { on: false });
      if (visit >= LEAVE_NOTIFY_MIN_MS) await notifyLeave().catch(() => {});
    }
  }
}

if (supported && !TaskManager.isTaskDefined(STORE_TASK)) {
  TaskManager.defineTask<GeofenceEvent>(STORE_TASK, async ({ data, error }) => {
    if (error || !data?.region) return;
    await handleStoreEvent(data);
  });
}

/* ---------- keeping iOS in step ---------- */

let syncing = Promise.resolve();
// Watches the picked stores while auto shopping mode is on and "Always" is allowed; otherwise stops.
export function syncStoreGeofences(): Promise<void> {
  if (!supported) return Promise.resolve();
  syncing = syncing.then(async () => {
    const { groceryStores, storeAutoOn } = useSettingsStore.getState();
    const started = await Location.hasStartedGeofencingAsync(STORE_TASK).catch(() => false);
    const permission = await getStorePermission();
    if (!storeAutoOn || groceryStores.length === 0 || permission !== 'always') {
      if (started) await Location.stopGeofencingAsync(STORE_TASK);
      return;
    }
    // Starting again replaces the watched stores with this list.
    await Location.startGeofencingAsync(STORE_TASK, storeRegions(groceryStores));
  }).catch((e) => console.warn('[stores] could not watch stores', e));
  return syncing;
}

function writeSnapshot() {
  const items = useFridgeStore.getState().items
    .filter((i) => daysUntil(i.expiryDate) >= 0)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
    .slice(0, 8)
    .map(({ name, category, expiryDate }) => ({ name, category, expiryDate }));
  void AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(items)).catch(() => {});
}

export function startStoreGeofencing(): () => void {
  if (!supported) return () => {};
  void syncStoreGeofences();
  writeSnapshot();
  const settings = useSettingsStore.subscribe((s, p) => {
    if (s.groceryStores !== p.groceryStores || s.storeAutoOn !== p.storeAutoOn) void syncStoreGeofences();
  });
  const fridge = useFridgeStore.subscribe((s, p) => { if (s.items !== p.items) writeSnapshot(); });
  // Location access can change in the Settings app while FridgePal is in the background.
  const foreground = AppState.addEventListener('change', (state) => { if (state === 'active') void syncStoreGeofences(); });
  return () => { settings(); fridge(); foreground.remove(); };
}
