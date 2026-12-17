import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { DEFAULT_NOTIFICATION_PREFS, migrateNotificationPrefs, type NotificationPrefs, type NotificationTopic } from '@/lib/notificationPrefs';
import type { GroceryStore } from '@/lib/groceryStores';
import { SHOPPING_MODE_OFF, startShoppingMode, stopShoppingMode, type ShoppingModeState } from '@/lib/shoppingMode';
import { isThemeId, type ThemeId } from '@/theme/themes';

export type RecapTheme = 'mint' | 'sunset' | 'night';

// What someone told us in the welcome questions (src/app/onboarding.tsx). Device-only for now.
export interface OnboardingAnswers {
  persona: string;
  goals: string[];
  shopping: string;
  cookingFrequency: string;
  cookingLevel: string;
  diet: string[];
  recipeStyles: string[];
  // The look picked on the fridge style step; applied when onboarding finishes.
  theme: ThemeId | null;
  notifications: boolean;
}

interface SettingsState {
  onboarded: boolean;
  keepScanPhotos: boolean;
  lastSeenLevel: number | null;
  recapTheme: RecapTheme;
  // The app's look (Pixel Art, Paper, Play Mode, Paper Dark). Kept on this phone only.
  themeId: ThemeId;
  // Notifications are a per-phone choice: the master switch, each topic, and the reminder time.
  notifications: NotificationPrefs;
  firstSeenAt: string | null;
  lastOpenedAt: string | null;
  // What people told us in onboarding.
  onboardingAnswers: OnboardingAnswers | null;
  // After the welcome questions, home asks once whether to fill in the first fridge (src/app/first-fridge.tsx).
  firstFridgePending: boolean;
  setFirstFridgePending: (value: boolean) => void;
  // Badge tiers already announced (null until the first check, which marks existing ones silently),
  // and the weeks this household hit its goal (kept on the phone).
  seenBadges: string[] | null;
  teamWeeks: string[];
  setSeenBadges: (keys: string[]) => void;
  addTeamWeek: (weekKey: string) => void;
  setOnboardingAnswers: (answers: OnboardingAnswers) => void;
  // The store switch. Read it with shoppingModeOn(), which also turns it off after 3 hours.
  shoppingMode: ShoppingModeState;
  setShoppingMode: (on: boolean) => void;
  // The grocery stores picked in onboarding or Settings > Grocery stores. Arriving at one turns shopping
  // mode on (src/lib/storeGeofence.ts) while storeAutoOn is true. Kept on this phone only.
  groceryStores: GroceryStore[];
  setGroceryStores: (stores: GroceryStore[]) => void;
  storeAutoOn: boolean;
  setStoreAutoOn: (value: boolean) => void;
  setNotifications: (patch: Partial<Omit<NotificationPrefs, 'topics'>>) => void;
  setNotificationTopic: (topic: NotificationTopic, value: boolean) => void;
  setFirstSeenAt: (iso: string) => void;
  setLastOpenedAt: (iso: string) => void;
  setOnboarded: (value: boolean) => void;
  setKeepScanPhotos: (value: boolean) => void;
  setLastSeenLevel: (level: number | null) => void;
  setRecapTheme: (theme: RecapTheme) => void;
  setThemeId: (id: ThemeId) => void;
}

// Device-only preferences; account data lives in Supabase via fridgeStore.
export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      onboarded: false,
      keepScanPhotos: false,
      lastSeenLevel: null,
      recapTheme: 'mint',
      themeId: 'paper',
      notifications: DEFAULT_NOTIFICATION_PREFS,
      firstSeenAt: null,
      lastOpenedAt: null,
      onboardingAnswers: null,
      firstFridgePending: false,
      setFirstFridgePending: (firstFridgePending) => set({ firstFridgePending }),
      seenBadges: null,
      teamWeeks: [],
      setSeenBadges: (seenBadges) => set({ seenBadges }),
      addTeamWeek: (weekKey) => set((state) => (state.teamWeeks.includes(weekKey) ? state : { teamWeeks: [...state.teamWeeks, weekKey] })),
      setOnboardingAnswers: (onboardingAnswers) => set({ onboardingAnswers }),
      shoppingMode: SHOPPING_MODE_OFF,
      setShoppingMode: (on) => set((state) => ({ shoppingMode: on ? startShoppingMode() : stopShoppingMode(state.shoppingMode) })),
      groceryStores: [],
      setGroceryStores: (groceryStores) => set({ groceryStores }),
      storeAutoOn: true,
      setStoreAutoOn: (storeAutoOn) => set({ storeAutoOn }),
      setNotifications: (patch) => set((state) => ({ notifications: { ...state.notifications, ...patch } })),
      setNotificationTopic: (topic, value) => set((state) => ({
        notifications: { ...state.notifications, topics: { ...state.notifications.topics, [topic]: value } },
      })),
      setFirstSeenAt: (firstSeenAt) => set({ firstSeenAt }),
      setLastOpenedAt: (lastOpenedAt) => set({ lastOpenedAt }),
      setOnboarded: (onboarded) => set({ onboarded }),
      setKeepScanPhotos: (keepScanPhotos) => set({ keepScanPhotos }),
      setLastSeenLevel: (lastSeenLevel) => set({ lastSeenLevel }),
      setRecapTheme: (recapTheme) => set({ recapTheme }),
      setThemeId: (themeId) => set({ themeId: isThemeId(themeId) ? themeId : 'paper' }),
    }),
    {
      name: 'fridgekeeper-settings',
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
      // v0 kept four nudge groups and read the on/off switch from the account. v1 starts with notifications
      // off on this phone until the person turns them on (see adoptAccountReminders for older opt-ins).
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Record<string, unknown>;
        if (version < 1) {
          state.notifications = migrateNotificationPrefs(state.nudgeGroups);
          delete state.nudgeGroups;
        }
        return state as unknown as SettingsState;
      },
    }
  )
);
