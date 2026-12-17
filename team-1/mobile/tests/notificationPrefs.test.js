import { expect, test } from 'bun:test';

const prefs = await import('../src/lib/notificationPrefs.ts');
const { NUDGE_GROUP } = await import('../src/lib/nudgePlan.ts');

test('nothing is sent until notifications are turned on in the app and allowed by the system', () => {
  const on = { ...prefs.DEFAULT_NOTIFICATION_PREFS, enabled: true };
  expect(prefs.DEFAULT_NOTIFICATION_PREFS.enabled).toBe(false);
  expect(prefs.notificationsAllowed(prefs.DEFAULT_NOTIFICATION_PREFS, 'granted')).toBe(false);
  expect(prefs.notificationsAllowed(on, 'denied')).toBe(false);
  expect(prefs.notificationsAllowed(on, 'undetermined')).toBe(false);
  expect(prefs.notificationsAllowed(on, 'granted')).toBe(true);
});

test('New updates is promotional, so it starts off and stays off after an upgrade', () => {
  expect(prefs.DEFAULT_NOTIFICATION_PREFS.topics).toEqual({ food: true, grocery: true, updates: false });
  expect(prefs.migrateNotificationPrefs({ food: false, streak: true, weekly: true, tips: true })).toMatchObject({
    enabled: false, topics: { food: false, grocery: true, updates: false },
  });
  expect(prefs.migrateNotificationPrefs(undefined).topics.updates).toBe(false);
  expect(prefs.topicInfo('updates').interruptionLevel).toBe('passive');
});

test('system permission: provisional counts as allowed, a refusal is final until Settings', () => {
  expect(prefs.permissionState({ granted: true })).toBe('granted');
  expect(prefs.permissionState({ granted: false, status: 'granted', ios: { status: 3 } })).toBe('granted');
  expect(prefs.permissionState({ granted: false, status: 'undetermined', canAskAgain: true })).toBe('undetermined');
  expect(prefs.permissionState({ granted: false, status: 'denied', canAskAgain: false })).toBe('denied');
});

test('every nudge belongs to one of the three switches, each with its own Android channel', () => {
  const topics = new Set(prefs.NOTIFICATION_TOPICS.map((t) => t.id));
  expect(Object.values(NUDGE_GROUP).every((g) => topics.has(g))).toBe(true);
  expect(new Set(prefs.NOTIFICATION_TOPICS.map((t) => t.channelId)).size).toBe(3);
  expect(prefs.formatReminderTime(17, 0)).toBe('5 PM');
});
