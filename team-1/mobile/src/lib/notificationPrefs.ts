// What this phone is allowed to notify about. Pure, so the rules can be tested without a device.
//
// Follows Apple's notification guidance (HIG "Notifications", App Review Guideline 4.5.4):
// - Nothing is sent until the person turns notifications on in the app. The system prompt is only shown
//   when they tap "Turn on notifications", never at launch.
// - Each kind of notification can be switched off on its own, in the app, at any time.
// - "New updates" is promotional, so it stays off unless the person turns it on themselves.

export type NotificationTopic = 'food' | 'grocery' | 'updates';

export interface NotificationPrefs {
  // The in-app master switch. iOS can still block notifications on its own (Settings > Notifications).
  enabled: boolean;
  topics: Record<NotificationTopic, boolean>;
  // Food expiry reminders arrive around this local time.
  hour: number;
  minute: number;
  // When the system prompt was shown, so the app never shows its own ask twice in onboarding.
  askedAt: string | null;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  enabled: false,
  topics: { food: true, grocery: true, updates: false },
  hour: 17,
  minute: 0,
  askedAt: null,
};

export interface TopicInfo {
  id: NotificationTopic;
  label: string;
  sub: string;
  // Android shows each channel as its own switch in system settings.
  channelId: string;
  channelName: string;
  // iOS: 'active' lights up the screen and makes a sound; 'passive' goes quietly to Notification Center.
  interruptionLevel: 'active' | 'passive';
}

export const NOTIFICATION_TOPICS: TopicInfo[] = [
  {
    id: 'food',
    label: 'Food expiry',
    sub: 'When food is close to its date, and the day after it passes',
    channelId: 'food-expiry',
    channelName: 'Food expiry',
    interruptionLevel: 'active',
  },
  {
    id: 'grocery',
    label: 'Grocery nudges',
    sub: 'On your usual grocery day, and when your fridge is empty',
    channelId: 'grocery',
    channelName: 'Grocery nudges',
    interruptionLevel: 'active',
  },
  {
    id: 'updates',
    label: 'New updates',
    sub: 'New features, tips, streaks and your weekly look back',
    channelId: 'updates',
    channelName: 'New updates',
    interruptionLevel: 'passive',
  },
];

export function topicInfo(topic: NotificationTopic): TopicInfo {
  return NOTIFICATION_TOPICS.find((t) => t.id === topic)!;
}

// The system permission, reduced to what the app needs to decide.
export type PermissionState = 'granted' | 'denied' | 'undetermined';

export function permissionState(p: { granted: boolean; canAskAgain?: boolean; status?: string; ios?: { status?: number } | null }): PermissionState {
  // iOS: 2 = authorized, 3 = provisional, 4 = ephemeral. All of these deliver notifications.
  if (p.granted || (p.ios?.status != null && p.ios.status >= 2)) return 'granted';
  if (p.status === 'undetermined' || (p.status !== 'denied' && p.canAskAgain)) return 'undetermined';
  return 'denied';
}

// May anything be scheduled at all? Both the in-app switch and the system permission must say yes.
export function notificationsAllowed(prefs: NotificationPrefs, permission: PermissionState): boolean {
  return prefs.enabled && permission === 'granted';
}

// Upgrades the four groups stored by earlier builds. "New updates" never turns on by itself.
export function migrateNotificationPrefs(old: unknown): NotificationPrefs {
  const groups = (old && typeof old === 'object' ? old : {}) as Partial<Record<'food' | 'streak' | 'weekly' | 'tips', boolean>>;
  return {
    ...DEFAULT_NOTIFICATION_PREFS,
    topics: { food: groups.food ?? true, grocery: groups.tips ?? true, updates: false },
  };
}

export function formatReminderTime(hour: number, minute: number) {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}${minute ? `:${String(minute).padStart(2, '0')}` : ''} ${hour < 12 ? 'AM' : 'PM'}`;
}
