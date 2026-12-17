import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { decodeSpec } from '@/lib/nudgeCopy';
import { allCategories, categoryFor } from '@/lib/nudgeCategories';
import { spriteFileForAttachment } from '@/lib/spriteFiles';
import { themeArtFiles } from '@/lib/themeArtFiles';
import { useSettingsStore } from '@/store/settingsStore';

// The parts of a nudge only a phone can show: buttons under the message and a food picture beside it.

export async function registerNudgeCategories() {
  if (Platform.OS === 'web') return;
  for (const c of allCategories()) {
    await Notifications.setNotificationCategoryAsync(c.identifier, c.actions).catch(() => {});
  }
}

// Extra content for a scheduled nudge: its button set and, on iPhone, the food picture. A nudge with no
// spec (streaks, tips) gets neither and stays a plain notification.
export async function nudgeExtras(data: Record<string, unknown>): Promise<Pick<Notifications.NotificationContentInput, 'categoryIdentifier' | 'attachments'>> {
  const spec = decodeSpec(data.spec);
  if (!spec) return {};
  const category = categoryFor(spec);
  const extras: Pick<Notifications.NotificationContentInput, 'categoryIdentifier' | 'attachments'> = {};
  if (category) {
    await Notifications.setNotificationCategoryAsync(category.identifier, category.actions).catch(() => {});
    extras.categoryIdentifier = category.identifier;
  }
  if (Platform.OS === 'ios' && spec.thumb) {
    try {
      // The picture matches the app theme: pixel sprite, Paper riso print or Play character.
      const art = themeArtFiles(useSettingsStore.getState().themeId);
      const url = await spriteFileForAttachment(art.keyOf(spec.thumb), art.source);
      if (url) extras.attachments = [{ identifier: 'food', url, type: 'public.png', typeHint: 'public.png' }];
    } catch {
      // No picture is better than no notification.
    }
  }
  return extras;
}
