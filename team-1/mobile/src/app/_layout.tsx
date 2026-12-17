import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Nunito_800ExtraBold } from '@expo-google-fonts/nunito/800ExtraBold';
import { Nunito_900Black } from '@expo-google-fonts/nunito/900Black';
import { PressStart2P_400Regular } from '@expo-google-fonts/press-start-2p';
import { VT323_400Regular } from '@expo-google-fonts/vt323';
import { useFonts } from 'expo-font';
import { DefaultTheme, router, Stack, ThemeProvider, useGlobalSearchParams, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { PostHogProvider } from 'posthog-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { PixelButton } from '@/components/ui';
import { ItemFeedback } from '@/components/ItemFeedback';
import { NudgeBannerHost } from '@/components/nudge/NudgeBannerHost';
import { subscribeToHousehold } from '@/lib/householdRealtime';
import { fonts } from '@/theme/fonts';
import { posthog } from '@/lib/posthog';
import { startLocalNudges } from '@/lib/localNudges';
import { startWidgetSync } from '@/lib/widgetSync';
import { startStoreGeofencing } from '@/lib/storeGeofence';
import { resolveNotificationAction } from '@/lib/nudgeActions';
import { NUDGE_ROUTES } from '@/lib/nudgePlan';
import { startSmartReminderRegistration } from '@/lib/smartReminders';
import { smartReminderDestination } from '@/lib/smartReminderLinks';
import { supabase } from '@/lib/supabase';
import { startAuthListener, useAuthStore } from '@/store/authStore';
import { useFridgeLook } from '@/hooks/useFridgeLook';
import { useFridgeStore } from '@/store/fridgeStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useFeedbackStore } from '@/store/feedbackStore';
import { WebFrame } from '@/components/WebFrame';
import { colors } from '@/theme/colors';
import { PaperGrain } from '@/components/PaperGrain';
import { isPaper, themed, useTheme } from '@/theme/theme';

const NAV_THEME = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: 'transparent' } };

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const theme = useTheme();
  const [fontsLoaded] = useFonts({
    VT323_400Regular,
    PressStart2P_400Regular,
    // Paper and Play faces (see theme/themes.ts).
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    InstrumentSerif_400Regular,
    Nunito_700Bold,
    Nunito_800ExtraBold,
    Nunito_900Black,
    BricolageGrotesque_800ExtraBold,
  });
  const userId = useAuthStore((s) => s.session?.user.id ?? null);
  const householdId = useFridgeStore((s) => s.householdId);
  const hydrated = useFridgeStore((s) => s.hydrated);
  const look = useFridgeLook();
  const authReady = useAuthStore((s) => s.ready);
  const [settingsReady, setSettingsReady] = useState(() => useSettingsStore.persist.hasHydrated());
  useEffect(() => useSettingsStore.persist.onFinishHydration(() => setSettingsReady(true)), []);
  const ready = fontsLoaded && hydrated && authReady && settingsReady;

  useEffect(() => startAuthListener(), []);
  useEffect(() => useFeedbackStore.getState().clear(), [userId, householdId]);
  useEffect(() => startSmartReminderRegistration(), []);
  useEffect(() => startLocalNudges(), []);
  useEffect(() => startWidgetSync(), []);
  useEffect(() => (settingsReady ? startStoreGeofencing() : undefined), [settingsReady]);
  useAccountSync(authReady && hydrated);
  useSmartReminderResponses(ready, userId);

  const onLayoutRootView = useCallback(async () => {
    if (ready) {
      await SplashScreen.hideAsync();
    }
  }, [ready]);

  useEffect(() => {
    onLayoutRootView();
  }, [onLayoutRootView]);

  if (!ready) return null;

  const screens = (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: look.page }}>
      {/* Paper themes print on grained stock (the design's 7% / 6% noise), behind every screen. */}
      {isPaper(theme) ? (
        <PaperGrain dark={theme.dark} />
      ) : null}
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <ScreenTracker />
      {/* The navigator paints its own grey (rgb 242) behind screens; keep it clear so the page and grain show. */}
      <ThemeProvider value={NAV_THEME}>
        <Stack key={`${userId}:${householdId}`}
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: isPaper(theme) ? 'transparent' : look.page },
          }}
        />
      </ThemeProvider>
      <InventoryBoundary />
      <ItemFeedback />
      <NudgeBannerHost />
    </GestureHandlerRootView>
  );

  // In a browser the app sits in a phone-width column on wide screens, and fills a phone's screen.
  const app = Platform.OS === 'web' ? <WebFrame page={look.page}>{screens}</WebFrame> : screens;

  if (!posthog) return app;

  // Expo Router screens are tracked by ScreenTracker; PostHog's own screen autocapture only understands React Navigation.
  return (
    <PostHogProvider client={posthog} autocapture={{ captureScreens: false }}>
      {app}
    </PostHogProvider>
  );
}

// Pulls the fridge from Supabase when someone signs in or reopens the app, and clears it on sign-out.
function useAccountSync(enabled: boolean) {
  const userId = useAuthStore((s) => s.session?.user.id ?? null);
  const isTest = useAuthStore((s) => s.session?.user.is_anonymous === true);
  const householdId = useFridgeStore((s) => s.householdId);
  const switching = useFridgeStore((s) => s.switching);
  const previousUserId = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || !supabase || !userId || !householdId || switching) return;
    return subscribeToHousehold(supabase, householdId, async () => {
      const state = useFridgeStore.getState();
      if (useAuthStore.getState().session?.user.id === userId && state.householdId === householdId && !state.switching) {
        await state.syncFromServer();
      }
    }, (connected) => {
      const state = useFridgeStore.getState();
      if (useAuthStore.getState().session?.user.id === userId && state.householdId === householdId && !state.switching) useFridgeStore.setState({ liveConnected: connected });
    });
  }, [enabled, userId, householdId, switching]);

  useEffect(() => {
    if (!enabled) return;
    const { syncFromServer, resetLocal } = useFridgeStore.getState();

    // Feeds the re-activation emails: lapsed days are counted from the last time the app was opened.
    const touch = () => supabase?.rpc('touch_activity').then(({ error }) => error && console.warn('[activity]', error));
    if (userId) {
      // Usability-test profiles are tagged on every event so they can be filtered out of real usage.
      posthog?.identify(userId, { test_profile: isTest });
      posthog?.register({ test_profile: isTest, platform: Platform.OS });
      syncFromServer();
      touch();
    } else if (previousUserId.current) {
      resetLocal();
      posthog?.reset();
    }
    previousUserId.current = userId;

    if (!userId) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncFromServer();
        touch();
      }
    });
    return () => subscription.remove();
  }, [enabled, userId, isTest]);
}

function ScreenTracker() {
  const pathname = usePathname();
  // Email buttons open the app with ?src=email&m=<message key>, so we can see which emails bring people back.
  const { src, m } = useGlobalSearchParams<{ src?: string; m?: string }>();

  useEffect(() => {
    posthog?.screen(pathname);
  }, [pathname]);

  useEffect(() => {
    if (src !== 'email' || !m) return;
    // Keys like "re7:2026-11-02" carry a date; only the message name is useful in analytics.
    posthog?.capture('comms_opened', { channel: 'email', message: String(m).split(':')[0] });
  }, [src, m]);

  return null;
}

// Protect open editor/scan routes as well as the home screen during a switch or failed load.
function InventoryBoundary() {
  const pathname = usePathname();
  const signedIn = useAuthStore((s) => !!s.session);
  const status = useFridgeStore((s) => s.loadStatus);
  const error = useFridgeStore((s) => s.syncError);
  if (!supabase || !signedIn || status === 'ready' || ['/', '/sign-in', '/auth-callback', '/settings', '/profile'].includes(pathname)) return null;
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, justifyContent: 'center', padding: 24, gap: 20 }]}>
    {status === 'loading' ? <ActivityIndicator color={colors.ink} /> : null}
    <Text style={themed({ fontFamily: fonts.hand, fontSize: 24, color: colors.ink })} accessibilityRole={error ? 'alert' : undefined}>{error ?? 'Loading your fridge…'}</Text>
    {status === 'error' ? <PixelButton label="Retry loading fridge" onPress={() => void useFridgeStore.getState().syncFromServer()} /> : null}
    <PixelButton label="Back to My Fridge" tone="plain" onPress={() => router.replace('/')} />
  </View>;
}

// Handle both a cold launch and a tap while the app is already open.
function useSmartReminderResponses(ready: boolean, userId: string | null) {
  useEffect(() => {
    // With a Supabase project, wait for sign-in. Without one the fridge is on the phone and there is no account.
    if (Platform.OS === 'web' || !ready || (supabase && !userId)) return;
    let stopped = false;
    let pending = Promise.resolve();
    const open = async (response: Notifications.NotificationResponse) => {
      const data = response.notification.request.content.data ?? {};
      if (stopped) return;
      // A button under a nudge (Used it, Cook it, Shopping mode ...) rather than a tap on the message.
      const action = resolveNotificationAction(response.actionIdentifier, Notifications.DEFAULT_ACTION_IDENTIFIER, data);
      if (action) {
        Notifications.clearLastNotificationResponse();
        posthog?.capture('nudge_action', { action: response.actionIdentifier, type: String(data.nudgeKind ?? data.nudge ?? '') });
        if (action.type === 'route') router.push(action.href as never);
        else if (action.type === 'shopping_mode') useSettingsStore.getState().setShoppingMode(true);
        return;
      }
      if (data.kind === 'nudge' || data.kind === 'smart-reminder') {
        posthog?.capture('nudge_opened', { type: String(data.nudge ?? 'food'), source: data.remote === '1' ? 'push' : data.local === '1' || data.kind === 'nudge' ? 'local' : 'push' });
      }
      // Growth nudges open one of a few known screens; anything else is ignored.
      if (data.kind === 'nudge') {
        Notifications.clearLastNotificationResponse();
        const route = NUDGE_ROUTES.find((r) => r === data.route);
        if (route) router.push(route);
        return;
      }
      if (data.kind !== 'smart-reminder') return;
      if (!await useFridgeStore.getState().syncFromServer()) return;
      if (stopped || useAuthStore.getState().session?.user.id !== userId) return;
      const state = useFridgeStore.getState();
      const destination = smartReminderDestination(data, state.householdId, state.items);
      if (destination) {
        Notifications.clearLastNotificationResponse();
        router.push(destination);
      }
    };
    const queue = (response: Notifications.NotificationResponse) => {
      pending = pending.then(() => open(response)).catch(() => console.warn('[smart-reminders] could not open reminder'));
    };
    const subscription = Notifications.addNotificationResponseReceivedListener(queue);
    const initial = Notifications.getLastNotificationResponse();
    if (initial) queue(initial);
    return () => { stopped = true; subscription.remove(); };
  }, [ready, userId]);
}
