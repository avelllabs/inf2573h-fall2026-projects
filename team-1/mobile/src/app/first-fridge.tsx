import { Redirect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Buddy } from '@/components/Buddy';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import { Tappable } from '@/components/Tappable';
import { Card, PixelButton, Toggle } from '@/components/ui';
import { openSystemNotificationSettings } from '@/lib/notificationPermission';
import { NOTIFICATION_TOPICS } from '@/lib/notificationPrefs';
import { setNotificationTopic, setReminderTime, turnOnNotifications } from '@/lib/notificationSettings';
import { smartReminderUnavailableReason } from '@/lib/smartReminders';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { useSettingsStore } from '@/store/settingsStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles, useTheme } from '@/theme/theme';
import { FoodCategory } from '@/types/fridge';

const FOODS: { id: string; name: string; category: FoodCategory; days: number }[] = [
  { id: 'milk', name: 'Milk', category: 'dairy', days: 7 },
  { id: 'eggs', name: 'Eggs', category: 'egg', days: 21 },
  { id: 'spinach', name: 'Spinach', category: 'produce', days: 5 },
  { id: 'cheese', name: 'Cheese', category: 'cheese', days: 14 },
  { id: 'chicken', name: 'Chicken', category: 'meat', days: 2 },
  { id: 'berries', name: 'Berries', category: 'produce', days: 4 },
  { id: 'yogurt', name: 'Yogurt', category: 'dairy', days: 10 },
  { id: 'bread', name: 'Bread', category: 'bread', days: 5 },
  { id: 'leftovers', name: 'Leftovers', category: 'leftovers', days: 3 },
];

const TIMES = [
  { hour: 8, label: 'Mornings', time: '8 AM' },
  { hour: 12, label: 'Lunchtime', time: '12 PM' },
  { hour: 17, label: 'Evenings', time: '5 PM' },
];

// The original three-step setup (meet Sprout, stock the fridge, Smart Reminders). It now runs after the
// welcome questions, once someone says yes to "fill in your first fridge" on the home screen.
export default function FirstFridgeScreen() {
  useTheme();
  const router = useRouter();
  const addItems = useFridgeStore((s) => s.addItems);
  const setFirstFridgePending = useSettingsStore((s) => s.setFirstFridgePending);
  const signedOut = useAuthStore((s) => s.session === null);
  const [enabling, setEnabling] = useState(false);
  // Set when the system prompt was declined (now or earlier): only the Settings app can change it.
  const [declined, setDeclined] = useState(false);
  const unavailable = smartReminderUnavailableReason();
  const [step, setStep] = useState(1);
  const [picks, setPicks] = useState<Set<string>>(new Set());
  const notifications = useSettingsStore((s) => s.notifications);

  // Setup happens after sign-in, so finishing goes straight to the fridge.
  if (supabase && signedOut) return <Redirect href="/sign-in" />;

  function finish() {
    setFirstFridgePending(false);
    router.replace('/');
  }

  // The welcome questions already ask about notifications; only ask here if that was skipped.
  function afterFridge() {
    if (notifications.askedAt) finish();
    else setStep(3);
  }

  async function savePicks() {
    const chosen = FOODS.filter((f) => picks.has(f.id));
    await addItems(
      chosen.map((f) => {
        const expiry = new Date();
        expiry.setDate(expiry.getDate() + f.days);
        return { name: f.name, category: f.category, quantity: '1', expiryDate: expiry.toISOString(), source: 'quick' };
      })
    );
    afterFridge();
  }

  // The system prompt appears only here, after the screen has said what each notification is for.
  async function allowNotifications() {
    setEnabling(true);
    try {
      const permission = await turnOnNotifications();
      if (permission === 'granted') finish();
      else setDeclined(true);
    } finally {
      setEnabling(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.topRow}>
        <View style={styles.pips} accessibilityLabel={`Step ${step} of 3`}>
          {[1, 2, 3].map((i) => (
            <View key={i} style={[styles.pip, { backgroundColor: i <= step ? colors.green : colors.paper }]} />
          ))}
        </View>
        <Tappable style={styles.skip} onPress={finish} accessibilityRole="button">
          <Text style={styles.skipText}>Skip</Text>
        </Tappable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {step === 1 ? (
          <Animated.View entering={FadeIn} style={styles.center}>
            {/* Scale is a transform, so give the enlarged buddy real room above the title. */}
            <View style={styles.buddyStage}>
              <Buddy scale={1.8} stage="sprout" bob />
            </View>
            <Text style={styles.title} accessibilityRole="header">
              HI, I&rsquo;M SPROUT
            </Text>
            <Text style={styles.lead}>I live in your fridge. Use food before it goes bad, and I grow.</Text>
            {/* One receipt-style slip for all three points: a list to read, not three buttons to press. */}
            <View style={styles.receipt} accessibilityRole="list">
              <Text style={styles.receiptHead}>HOW IT WORKS</Text>
              <DashedRule />
              {[
                'Scan groceries to stock your fridge',
                'Shaky items need eating soon',
                'Cook a recipe, earn XP, grow me',
              ].map((line, i) => (
                <React.Fragment key={line}>
                  {i > 0 ? <DashedRule /> : null}
                  <View style={styles.point}>
                    <Text style={styles.pointNumber}>{i + 1}.</Text>
                    <Text style={styles.pointText}>{line}</Text>
                  </View>
                </React.Fragment>
              ))}
            </View>
          </Animated.View>
        ) : null}

        {step === 2 ? (
          <Animated.View entering={FadeIn} style={styles.block}>
            <Text style={styles.eyebrow}>STOCK YOUR FRIDGE</Text>
            <Text style={styles.title} accessibilityRole="header">
              WHAT&rsquo;S IN THERE NOW?
            </Text>
            <Text style={styles.lead}>Pick a few. I&rsquo;ll guess how long each lasts. You can change it later.</Text>
            <View style={styles.grid}>
              {FOODS.map((f) => {
                const on = picks.has(f.id);
                return (
                  <Tappable
                    key={f.id}
                    style={[styles.food, on && styles.foodOn]}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setPicks((p) => {
                        const next = new Set(p);
                        if (next.has(f.id)) next.delete(f.id);
                        else next.add(f.id);
                        return next;
                      });
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={f.name}
                  >
                    <PixelFoodArt category={f.category} name={f.name} size={40} />
                    <Text style={styles.foodName}>{f.name}</Text>
                  </Tappable>
                );
              })}
            </View>
          </Animated.View>
        ) : null}

        {step === 3 ? (
          <Animated.View entering={FadeIn} style={styles.block}>
            <Text style={styles.eyebrow}>NOTIFICATIONS</Text>
            <Text style={styles.title} accessibilityRole="header">
              WANT A HEADS-UP?
            </Text>
            <Text style={styles.lead}>
              I can tell you when food is close to its date. Pick what you&rsquo;d like. You can change it any time in Settings.
            </Text>
            <View style={styles.topics}>
              {NOTIFICATION_TOPICS.map((t, i) => (
                <React.Fragment key={t.id}>
                  {i > 0 ? <View style={styles.divider} /> : null}
                  <Toggle
                    value={notifications.topics[t.id]}
                    onValueChange={(v) => setNotificationTopic(t.id, v)}
                    label={t.id === 'updates' ? `${t.label} (optional)` : t.label}
                    sub={t.sub}
                  />
                </React.Fragment>
              ))}
            </View>
            {notifications.topics.food ? (
              <>
                <Text style={styles.eyebrow}>FOOD REMINDERS ARRIVE AROUND</Text>
                <View style={styles.times}>
                  {TIMES.map((t) => (
                    <Tappable
                      key={t.hour}
                      style={[styles.time, notifications.hour === t.hour && styles.timeOn]}
                      onPress={() => setReminderTime(t.hour)}
                      accessibilityRole="button"
                      accessibilityLabel={`${t.label}, ${t.time}`}
                      accessibilityState={{ selected: notifications.hour === t.hour }}
                    >
                      <Text style={styles.timeLabel}>{t.label}</Text>
                      <Text style={styles.timeValue}>{t.time}</Text>
                    </Tappable>
                  ))}
                </View>
              </>
            ) : null}
            <Animated.View entering={ZoomIn.delay(150)}>
              <Card tone={colors.white} shadow="none" dashed style={styles.preview}>
                <Text style={styles.eyebrow}>PREVIEW</Text>
                <Text style={styles.previewText}>A 10-day shelf life means a reminder with 2 days left. Nothing due, no notification.</Text>
              </Card>
            </Animated.View>
          </Animated.View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {step === 1 ? <PixelButton label="Let's go" onPress={() => setStep(2)} /> : null}
        {step === 2 ? (
          <PixelButton
            label={picks.size === 0 ? 'Pick at least one' : `Add ${picks.size} item${picks.size === 1 ? '' : 's'}`}
            disabled={picks.size === 0}
            onPress={savePicks}
          />
        ) : null}
        {step === 2 ? (
          <Tappable style={styles.textLink} onPress={afterFridge} accessibilityRole="button">
            <Text style={styles.textLinkText}>My fridge is empty</Text>
          </Tappable>
        ) : null}
        {step === 3 && unavailable ? <Text style={styles.note} accessibilityRole="alert">{unavailable}</Text> : null}
        {step === 3 && declined ? (
          <Text style={styles.note} accessibilityRole="alert">
            Notifications are off for FridgePal. You can turn them on in the Settings app whenever you like.
          </Text>
        ) : null}
        {step === 3 && !declined ? (
          <PixelButton
            label="Turn on notifications"
            onPress={allowNotifications}
            loading={enabling}
            disabled={!!unavailable || !Object.values(notifications.topics).some(Boolean)}
          />
        ) : null}
        {step === 3 && declined ? <PixelButton label="Continue" onPress={finish} /> : null}
        {step === 3 && declined ? (
          <Tappable style={styles.textLink} onPress={openSystemNotificationSettings} accessibilityRole="button">
            <Text style={styles.textLinkText}>Open Settings</Text>
          </Tappable>
        ) : null}
        {step === 3 && !declined ? (
          <Tappable style={styles.textLink} onPress={finish} accessibilityRole="button">
            <Text style={styles.textLinkText}>Not now</Text>
          </Tappable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

// A receipt's tear line between rows.
function DashedRule() {
  return (
    <View style={styles.rule}>
      <View style={styles.ruleLine} />
    </View>
  );
}

const styles = themedStyles(() => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 8,
  },
  pips: {
    flexDirection: 'row',
    gap: 6,
  },
  pip: {
    width: 28,
    height: 10,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  skip: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  skipText: {
    fontFamily: fonts.hand,
    fontSize: 20,
    color: colors.ink,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  center: {
    alignItems: 'center',
    gap: 16,
  },
  buddyStage: {
    height: 150,
    alignItems: 'center',
    justifyContent: 'center',
  },
  block: {
    gap: 12,
  },
  eyebrow: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.inkMuted,
  },
  title: {
    fontFamily: fonts.pixel,
    fontSize: 17,
    lineHeight: 26,
    color: colors.ink,
    textAlign: 'center',
  },
  lead: {
    fontFamily: fonts.hand,
    fontSize: 22,
    lineHeight: 23,
    color: colors.ink,
    textAlign: 'center',
  },
  receipt: {
    alignSelf: 'stretch',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.ink,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  receiptHead: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    letterSpacing: 1,
    color: colors.inkMuted,
    textAlign: 'center',
    paddingBottom: 10,
  },
  // iOS only dashes a border drawn on all four sides, so draw a dashed box and show just its top edge.
  rule: {
    height: 1,
    overflow: 'hidden',
  },
  ruleLine: {
    height: 2,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.inkMuted,
  },
  point: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    paddingVertical: 10,
  },
  pointNumber: {
    width: 20,
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.inkMuted,
  },
  pointText: {
    flex: 1,
    fontFamily: fonts.hand,
    fontSize: 20,
    color: colors.ink,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  food: {
    width: '30.5%',
    minHeight: 92,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: '#D9CDB8',
  },
  foodOn: {
    backgroundColor: '#DFF3DF',
    borderWidth: 3,
    borderColor: colors.ink,
    shadowColor: colors.green,
    shadowOffset: { width: 2, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  foodName: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.ink,
  },
  time: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  timeOn: {
    backgroundColor: colors.yellow,
    borderWidth: 3,
    shadowColor: colors.ink,
    shadowOffset: { width: 2, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  timeLabel: {
    fontFamily: fonts.hand,
    fontSize: 22,
    color: colors.ink,
  },
  timeValue: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  preview: {
    gap: 4,
  },
  topics: {
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  divider: {
    height: 2,
    backgroundColor: colors.shelf,
  },
  times: {
    gap: 6,
  },
  note: {
    fontFamily: fonts.hand,
    fontSize: 18,
    lineHeight: 20,
    color: colors.ink,
    textAlign: 'center',
  },
  previewText: {
    fontFamily: fonts.hand,
    fontSize: 20,
    color: colors.ink,
  },
  footer: {
    paddingHorizontal: 24,
    paddingBottom: 12,
    gap: 6,
  },
  textLink: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textLinkText: {
    fontFamily: fonts.hand,
    fontSize: 20,
    color: colors.ink,
  },
}));
