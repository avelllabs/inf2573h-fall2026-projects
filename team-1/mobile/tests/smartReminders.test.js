import { beforeEach, expect, mock, test } from 'bun:test';

const calls = [];
const constants = { expoConfig: { extra: { eas: { projectId: 'push-project' } } } };
const platform = { OS: 'ios' };
let user = 'alice', granted = true, saved = null, saveError = null, rpcError = null;
let scheduled = [], tokenAction = async () => ({ data: 'ExpoPushToken[test]' });
mock.module('expo-constants', () => ({ default: constants }));
mock.module('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'America/Toronto' }] }));
mock.module('react-native', () => ({ Platform: platform, AppState: { addEventListener: () => ({ remove() {} }) } }));
mock.module('expo-notifications', () => ({
  setNotificationHandler() {},
  SchedulableTriggerInputTypes: { DAILY: 'daily' },
  getPermissionsAsync: async () => { calls.push('permission'); return { granted }; },
  requestPermissionsAsync: async () => { calls.push('request'); return { granted }; },
  getExpoPushTokenAsync: async () => { calls.push('token'); return tokenAction(); },
  setNotificationChannelAsync: async () => { calls.push('channel'); },
  getAllScheduledNotificationsAsync: async () => scheduled,
  cancelScheduledNotificationAsync: async (id) => { calls.push(`cancel:${id}`); },
  addPushTokenListener: () => ({ remove() {} }),
}));
const client = {
  auth: {
    getSession: async () => ({ data: { session: user ? { user: { id: user } } : null } }),
    signOut: async () => ({}),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  from: () => ({
    select() { return this; },
    eq(key, value) { calls.push(`read:${key}:${value}`); return this; },
    maybeSingle: async () => ({ data: saved, error: null }),
    upsert: async (value) => { calls.push('save'); if (!saveError) saved = value; return { error: saveError }; },
  }),
  rpc: async (name) => { calls.push(name); return { error: rpcError }; },
};
mock.module('../src/lib/supabase.ts', () => ({ supabase: client }));
const reminders = await import('../src/lib/smartReminders.ts');
const { smartReminderDestination } = await import('../src/lib/smartReminderLinks.ts');
const catalogue = (await import('../src/data/recipeCatalogue.json')).default;
const enabled = { enabled: true, hour: 17, minute: 0 };
beforeEach(() => {
  calls.length = 0; user = 'alice'; granted = true; saved = null; saveError = null; rpcError = null; scheduled = [];
  constants.expoConfig.extra.eas.projectId = 'push-project'; platform.OS = 'ios';
  tokenAction = async () => ({ data: 'ExpoPushToken[test]' });
  delete process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
});

test('without push setup, opt-in saves for on-phone reminders with permission but no device token', async () => {
  delete constants.expoConfig.extra.eas.projectId;
  expect(reminders.smartReminderUnavailableReason()).toBeNull();
  expect(reminders.localRemindersOnly()).toBe(true);
  await reminders.setSmartReminderPreferences(enabled);
  expect(calls).toEqual(['permission', 'save']);
  expect(saved).toEqual({ ...enabled, user_id: 'alice', time_zone: 'America/Toronto' });
});

test('without push setup, denied permission still never enables reminders', async () => {
  delete constants.expoConfig.extra.eas.projectId; granted = false;
  await expect(reminders.setSmartReminderPreferences(enabled)).rejects.toThrow('Allow notifications');
  expect(saved).toBeNull(); expect(calls).not.toContain('token');
});

test('the web can schedule neither kind of reminder', () => {
  platform.OS = 'web';
  expect(reminders.smartReminderUnavailableReason()).toContain('mobile app');
  expect(reminders.localRemindersOnly()).toBe(false);
});

test('explicit opt-in registers this session before saving account preferences', async () => {
  await reminders.setSmartReminderPreferences(enabled);
  expect(calls).toEqual(['permission', 'token', 'register_smart_reminder_device', 'save']);
  expect(saved).toEqual({ ...enabled, user_id: 'alice', time_zone: 'America/Toronto' });
});

test('denied permission never enables the backend', async () => {
  granted = false;
  await expect(reminders.setSmartReminderPreferences(enabled)).rejects.toThrow('Allow notifications');
  expect(calls).not.toContain('save'); expect(calls).not.toContain('token');
});

test('token registration failure never enables the backend', async () => {
  tokenAction = async () => { throw new Error('push signing unavailable'); };
  await expect(reminders.setSmartReminderPreferences(enabled)).rejects.toThrow('push signing unavailable');
  expect(saved).toBeNull();
});

test('account change during native registration cannot opt in the new account', async () => {
  tokenAction = async () => { user = 'bob'; return { data: 'ExpoPushToken[test]' }; };
  await expect(reminders.setSmartReminderPreferences(enabled)).rejects.toThrow('account changed');
  expect(calls).not.toContain('register_smart_reminder_device'); expect(saved).toBeNull();
});

test('failed preference writes remain failures instead of reporting enabled', async () => {
  saveError = new Error('offline');
  await expect(reminders.setSmartReminderPreferences(enabled)).rejects.toThrow('offline');
  expect(saved).toBeNull();
});

test('off preferences can save a delivery time without push credentials or OS permission', async () => {
  delete constants.expoConfig.extra.eas.projectId;
  await reminders.setSmartReminderPreferences({ enabled: false, hour: 8, minute: 0 });
  expect(saved.hour).toBe(8); expect(saved.enabled).toBe(false);
  expect(calls).toEqual(['save', 'unregister_smart_reminder_device']);
});

test('opt-out remains saved when device cleanup needs retry', async () => {
  rpcError = new Error('offline');
  await reminders.setSmartReminderPreferences({ ...enabled, enabled: false });
  expect(saved.enabled).toBe(false);
});

test('preferences load from the current account and default off', async () => {
  expect((await reminders.loadSmartReminderPreferences()).enabled).toBe(false);
  expect(calls).toContain('read:user_id:alice');
  saved = { ...enabled, time_zone: 'America/Toronto' };
  expect(await reminders.loadSmartReminderPreferences()).toEqual(saved);
});

test('legacy Android and iOS daily digests are cancelled; one-off and weekly alerts remain', async () => {
  scheduled = [
    { identifier: 'android', trigger: { type: 'daily', hour: 17, minute: 0 } },
    { identifier: 'ios', trigger: { type: 'calendar', repeats: true, dateComponents: { hour: 17, minute: 0, second: 0, isLeapMonth: false } } },
    { identifier: 'weekly', trigger: { type: 'calendar', repeats: true, dateComponents: { hour: 17, minute: 0, weekday: 2 } } },
    { identifier: 'single', trigger: { type: 'timeInterval', repeats: false, seconds: 5 } },
  ];
  await reminders.cancelLegacyDailyNudges();
  expect(calls).toEqual(['cancel:android', 'cancel:ios']);
});

const item = { id: 'spinach', name: 'Spinach', expiryDate: new Date(2030, 5, 3, 12).toISOString() };
const payload = { kind: 'smart-reminder', householdId: 'A', itemId: item.id, expiryDate: '2030-06-03' };
test('notification taps use known routes and ignore arbitrary payload URLs', () => {
  expect(smartReminderDestination({ ...payload, url: 'https://untrusted.test' }, 'A', [item])).toEqual({ pathname: '/item/[id]', params: { id: 'spinach' } });
  expect(smartReminderDestination({ ...payload, recipeId: catalogue[0].id }, 'A', [item])).toEqual({ pathname: '/quest/[id]', params: { id: catalogue[0].id } });
});

test('resolved, edited, or other-household notifications return home', () => {
  expect(smartReminderDestination(payload, 'A', [])).toBe('/');
  expect(smartReminderDestination(payload, 'B', [item])).toBe('/');
  expect(smartReminderDestination({ ...payload, expiryDate: '2030-06-04' }, 'A', [item])).toBe('/');
  expect(smartReminderDestination({ kind: 'other' }, 'A', [item])).toBeNull();
});

test('a stale screen cannot save settings for a different signed-in account', async () => {
  user = 'bob';
  await expect(reminders.setSmartReminderPreferences(enabled, 'alice')).rejects.toThrow('account changed');
  expect(calls).toEqual([]); expect(saved).toBeNull();
});
