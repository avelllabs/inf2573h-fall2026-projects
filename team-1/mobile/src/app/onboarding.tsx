import { Redirect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, NativeScrollEvent, NativeSyntheticEvent, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { useAppSize } from '@/hooks/useAppSize';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { formatDistance, MAX_STORES, toggleStore, type GroceryStore } from '@/lib/groceryStores';
import { NOTIFICATION_TOPICS, type NotificationTopic } from '@/lib/notificationPrefs';
import { requestAlwaysLocation } from '@/lib/storeGeofence';
import { storeSearchMessage, useStoreSearch } from '@/hooks/useStoreSearch';
import { setNotificationTopic, turnOnNotifications } from '@/lib/notificationSettings';
import { supabase } from '@/lib/supabase';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import { fridgeLookFor } from '@/hooks/useFridgeLook';
import { useAuthStore } from '@/store/authStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { OnboardingAnswers, useSettingsStore } from '@/store/settingsStore';
import { em, exactStyles, PRINT, PRINT_FONTS as F } from '@/theme/print';
import { activeTheme, isPaper, THEME_ORDER, THEMES, type ThemeId, useTheme } from '@/theme/theme';
import { FoodCategory } from '@/types/fridge';

const PREVIEW_FOODS: { category: FoodCategory; name: string }[][] = [
  [
    { category: 'dairy', name: 'milk' },
    { category: 'produce', name: 'apple' },
    { category: 'produce', name: 'spinach' },
  ],
  [
    { category: 'cheese', name: 'cheddar' },
    { category: 'egg', name: 'eggs' },
    { category: 'produce', name: 'carrot' },
  ],
];

// Welcome questions, ported from the "FridgePal Onboarding Flow" Figma Make file, drawn in the Paper
// theme (newsprint: serif headlines, hairline rules, one red accent) whatever theme is active.
// The original setup steps (stock the fridge, Smart Reminders) live in first-fridge.tsx and are offered
// from the home screen once these questions are done.

type StepKey = 'persona' | 'shopping' | 'stores' | 'cooking' | 'diet' | 'fridgeStyle' | 'reminders';

const ALL_STEPS: { key: StepKey; title: string; helper: string }[] = [
  { key: 'persona', title: 'What best describes you?', helper: 'This helps us tailor FridgePal to your routine.' },
  { key: 'shopping', title: 'How often do you grocery shop?', helper: 'We’ll tune your shopping list to your rhythm.' },
  { key: 'stores', title: 'Where do you shop?', helper: 'Pick your usual grocery stores and shopping mode turns on by itself when you get there. This step is optional: you can add or change your stores anytime in Settings.' },
  { key: 'cooking', title: 'What are your cooking habits?', helper: 'We’ll match meal ideas to your kitchen rhythm.' },
  { key: 'diet', title: 'How do you like to eat?', helper: 'We’ll tailor recipe suggestions to your preferences.' },
  { key: 'fridgeStyle', title: 'Pick your look', helper: 'You can change this anytime in Settings.' },
  { key: 'reminders', title: 'Stay in the loop?', helper: 'Choose when and how FridgePal should nudge you.' },
];
// A browser can't watch your location or send phone notifications, so those two steps are left out there.
const STEPS = Platform.OS === 'web' ? ALL_STEPS.filter((s) => s.key !== 'stores' && s.key !== 'reminders') : ALL_STEPS;

const PERSONAS = [
  { label: 'Student', detail: 'Budget-friendly meals and a smaller fridge' },
  { label: 'Working professional', detail: 'Busy weekdays and quick meals' },
  { label: 'Busy parent', detail: 'Feeding a family on a full schedule' },
];

const GOALS = ['Waste less food', 'Plan easy meals', 'Shop smarter', 'Save money', 'Save time'];

const SHOPPING = [
  { label: 'A few times a week', detail: 'Small and frequent top-ups' },
  { label: 'Once a week', detail: 'One solid weekly shop' },
  { label: 'Every two weeks', detail: 'A big, well-planned haul' },
];

const COOKING_FREQUENCIES = ['0–1', '2–3', '4+'];
const COOKING_LEVELS = [
  { label: 'Beginner', detail: 'I can boil pasta' },
  { label: 'Home cook', detail: 'I follow recipes confidently' },
  { label: 'Pro chef', detail: "I improvise with what's left" },
];

const NO_RESTRICTIONS = 'None';
const DIETS = ['Plant-forward', 'Vegetarian', 'Pescatarian', 'Vegan', 'Gluten-free', 'Dairy-free', 'Nut-free', 'Halal', 'Kosher'];

const RECIPE_STYLES = [
  { label: 'Fast & quick', detail: 'Under 15 min' },
  { label: 'Easy weeknights', detail: '15–30 min' },
  { label: 'Meal prep', detail: 'Cook once, eat all week' },
  { label: 'Cooking projects', detail: '45+ min' },
];

// The same topics as Settings > Notifications (src/lib/notificationPrefs.ts).
const NOTIFICATION_TYPES: { group: NotificationTopic; label: string; detail: string }[] = NOTIFICATION_TOPICS.map((t) => ({
  group: t.id,
  label: t.id === 'updates' ? `${t.label} (optional)` : t.label,
  detail: t.sub,
}));

const EMPTY: OnboardingAnswers = {
  persona: '',
  goals: [],
  shopping: '',
  cookingFrequency: '',
  cookingLevel: '',
  diet: [],
  recipeStyles: [],
  theme: null,
  notifications: true,
};

function toggle(list: string[], value: string) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

// "None" can't be combined with a restriction, and picking a restriction clears "None".
function toggleDiet(list: string[], value: string) {
  if (value === NO_RESTRICTIONS) return list.includes(NO_RESTRICTIONS) ? [] : [NO_RESTRICTIONS];
  return toggle(list.filter((v) => v !== NO_RESTRICTIONS), value);
}

// Paper is the default look; students get the loud one and other beginners the arcade one.
function recommendedTheme(a: OnboardingAnswers): ThemeId {
  if (a.persona === 'Student') return 'play';
  if (a.persona === 'Busy parent') return 'paper';
  if (a.cookingLevel === 'Beginner') return 'pixel';
  return 'paper';
}

export default function OnboardingScreen() {
  useTheme();
  const router = useRouter();
  const signedOut = useAuthStore((s) => s.session === null);
  const markOnboarded = useFridgeStore((s) => s.markOnboarded);
  const { setOnboarded, setOnboardingAnswers, setFirstFridgePending, setThemeId } = useSettingsStore.getState();
  const topics = useSettingsStore((s) => s.notifications.topics);
  const [view, setView] = useState<'welcome' | 'steps'>('welcome');
  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState<OnboardingAnswers>(EMPTY);
  const [types, setTypes] = useState<Record<NotificationTopic, boolean>>(topics);
  const [stores, setStores] = useState<GroceryStore[]>(() => useSettingsStore.getState().groceryStores);
  const [askingLocation, setAskingLocation] = useState(false);

  // Onboarding happens after sign-in.
  if (supabase && signedOut) return <Redirect href="/sign-in" />;

  const update = (patch: Partial<OnboardingAnswers>) => {
    Haptics.selectionAsync();
    setAnswers((current) => ({ ...current, ...patch }));
  };

  // Skip and Finish both end here: save what we have, then home asks about filling the first fridge.
  function finish() {
    setOnboardingAnswers(answers);
    useSettingsStore.getState().setGroceryStores(stores);
    if (answers.theme) setThemeId(answers.theme);
    for (const t of NOTIFICATION_TYPES) setNotificationTopic(t.group, types[t.group]);
    // The system prompt only appears here, after this step has said what each notification is for.
    // Nothing is sent unless the person allows it; they can change it any time in Settings > Notifications.
    if (Platform.OS !== 'web' && answers.notifications && Object.values(types).some(Boolean)) void turnOnNotifications().catch(() => {});
    setOnboarded(true);
    markOnboarded(answers.persona || undefined);
    setFirstFridgePending(true);
    router.replace('/');
  }

  if (view === 'welcome') return <Welcome onStart={() => setView('steps')} />;

  const step = STEPS[stepIndex];
  const canContinue =
    step.key === 'persona'
      ? !!answers.persona && answers.goals.length > 0
      : step.key === 'shopping'
        ? !!answers.shopping
        : step.key === 'cooking'
          ? !!answers.cookingFrequency && !!answers.cookingLevel
          : step.key === 'diet'
            ? answers.diet.length > 0 && answers.recipeStyles.length > 0
            : true;
  const last = stepIndex === STEPS.length - 1;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <View style={styles.topActions}>
          <Pressable
            style={styles.iconTap}
            onPress={() => (stepIndex === 0 ? setView('welcome') : setStepIndex((i) => i - 1))}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Svg width={23} height={23} viewBox="0 0 24 24">
              <Path d="m14 5-7 7 7 7M7 12h11" fill="none" stroke={PRINT.ink} strokeWidth={1.75} strokeLinecap="square" />
            </Svg>
          </Pressable>
          <Pressable onPress={finish} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.skip}>Skip</Text>
          </Pressable>
        </View>
        <View style={styles.progress} accessibilityLabel={`Step ${stepIndex + 1} of ${STEPS.length}`}>
          {STEPS.map((s, i) => (
            <View key={s.key} style={[styles.segment, i < stepIndex && styles.segmentDone, i === stepIndex && styles.segmentOn]} />
          ))}
        </View>
      </View>

      {/* Keyed by step so each step opens at the top, not where the last (longer) step was scrolled to. */}
      <ScrollView key={step.key} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.stepCount}>
          STEP {stepIndex + 1}/{STEPS.length}
        </Text>
        <Text style={styles.title} accessibilityRole="header">
          {step.title}
        </Text>
        <Text style={styles.helper}>{step.helper}</Text>

        {step.key === 'persona' ? (
          <View style={styles.stack22}>
            <View style={styles.stack10} accessibilityRole="radiogroup">
              {PERSONAS.map((o) => (
                <RadioCard key={o.label} label={o.label} detail={o.detail} selected={answers.persona === o.label} onPress={() => update({ persona: o.label })} compact />
              ))}
            </View>
            <View style={styles.stack10}>
              <Text style={styles.h2}>What are your goals?</Text>
              <View style={styles.pills}>
                {GOALS.map((g) => (
                  <Pill key={g} label={g} selected={answers.goals.includes(g)} onPress={() => update({ goals: toggle(answers.goals, g) })} />
                ))}
              </View>
            </View>
          </View>
        ) : null}

        {step.key === 'shopping' ? (
          <View style={styles.stack10} accessibilityRole="radiogroup">
            {SHOPPING.map((o) => (
              <RadioCard key={o.label} label={o.label} detail={o.detail} selected={answers.shopping === o.label} onPress={() => update({ shopping: o.label })} />
            ))}
          </View>
        ) : null}

        {step.key === 'stores' ? <StoreStep stores={stores} onChange={setStores} /> : null}

        {step.key === 'cooking' ? (
          <View style={styles.stack22}>
            <View>
              <Text style={styles.h2Cooking}>How many times a week do you cook?</Text>
              <View style={styles.stack7} accessibilityRole="radiogroup">
                {COOKING_FREQUENCIES.map((f) => (
                  <RadioRow key={f} selected={answers.cookingFrequency === f} onPress={() => update({ cookingFrequency: f })} label={`${f} times a week`}>
                    <Text style={styles.freqStrong}>{f}</Text>
                    <Text style={styles.freqSmall}>times a week</Text>
                  </RadioRow>
                ))}
              </View>
            </View>
            <View>
              <Text style={styles.h2Cooking}>What&apos;s your cooking level?</Text>
              <View style={styles.stack7} accessibilityRole="radiogroup">
                {COOKING_LEVELS.map((l) => (
                  <RadioRow key={l.label} selected={answers.cookingLevel === l.label} onPress={() => update({ cookingLevel: l.label })} label={l.label} tall>
                    <View>
                      <Text style={styles.levelStrong}>{l.label}</Text>
                      <Text style={styles.levelSmall}>{l.detail}</Text>
                    </View>
                  </RadioRow>
                ))}
              </View>
            </View>
          </View>
        ) : null}

        {step.key === 'diet' ? (
          <View style={styles.stack24}>
            <View style={styles.pills} accessibilityLabel="Dietary preferences">
              <Pill label="No restrictions" selected={answers.diet.includes(NO_RESTRICTIONS)} onPress={() => update({ diet: toggleDiet(answers.diet, NO_RESTRICTIONS) })} />
              {DIETS.map((d) => (
                <Pill key={d} label={d} selected={answers.diet.includes(d)} onPress={() => update({ diet: toggleDiet(answers.diet, d) })} />
              ))}
            </View>
            <View style={styles.stack10}>
              <Text style={styles.h2Small}>What kinds of recipes do you like?</Text>
              <View style={styles.pills}>
                {RECIPE_STYLES.map((r) => (
                  <Pill
                    key={r.label}
                    label={r.label}
                    detail={r.detail}
                    wide
                    selected={answers.recipeStyles.includes(r.label)}
                    onPress={() => update({ recipeStyles: toggle(answers.recipeStyles, r.label) })}
                  />
                ))}
              </View>
            </View>
          </View>
        ) : null}

        {step.key === 'fridgeStyle' ? (
          <ThemeChoice
            selected={answers.theme ?? recommendedTheme(answers)}
            recommended={recommendedTheme(answers)}
            onSelect={(theme) => setAnswers((current) => (current.theme === theme ? current : { ...current, theme }))}
          />
        ) : null}

        {step.key === 'reminders' ? (
          <View style={styles.stack18}>
            <View style={styles.toggleCard}>
              <View style={styles.flex}>
                <Text style={styles.toggleCardTitle}>Enable notifications</Text>
                <Text style={styles.toggleCardSub}>Get a heads-up before food goes bad.</Text>
              </View>
              <Switch on={answers.notifications} onPress={() => update({ notifications: !answers.notifications })} label="Enable notifications" />
            </View>
            {answers.notifications ? (
              <View style={styles.settingsCard}>
                <View>
                  <Text style={styles.settingsTitle}>Notification settings</Text>
                  <Text style={styles.toggleCardSub}>Fine-tune your FridgePal nudges.</Text>
                </View>
                <View style={styles.typeList}>
                  {NOTIFICATION_TYPES.map((t, i) => (
                    <View key={t.group} style={[styles.typeRow, i === NOTIFICATION_TYPES.length - 1 && styles.typeRowLast]}>
                      <View style={styles.flex}>
                        <Text style={styles.typeLabel}>{t.label}</Text>
                        <Text style={styles.typeDetail}>{t.detail}</Text>
                      </View>
                      <Switch
                        small
                        on={types[t.group]}
                        label={`${t.label} notifications`}
                        onPress={() => {
                          Haptics.selectionAsync();
                          setTypes((current) => ({ ...current, [t.group]: !current[t.group] }));
                        }}
                      />
                    </View>
                  ))}
                </View>
                <Text style={styles.typeDetail}>When you finish, your phone will ask if FridgePal may send notifications.</Text>
              </View>
            ) : (
              <Text style={styles.disabledNote}>Notifications are off. You can turn them on anytime in settings.</Text>
            )}
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton
          label={last ? 'Finish setup' : step.key === 'stores' && stores.length === 0 ? 'Skip for now' : 'Continue'}
          disabled={!canContinue || askingLocation}
          onPress={async () => {
            if (last) return finish();
            // Stores picked: save them, then ask for "Always" so shopping mode can turn on with the app closed.
            // Whatever the answer, carry on; Settings > Grocery stores explains how to allow it later.
            if (step.key === 'stores' && stores.length > 0) {
              useSettingsStore.getState().setGroceryStores(stores);
              setAskingLocation(true);
              await requestAlwaysLocation().catch(() => null);
              setAskingLocation(false);
            }
            if (step.key === 'fridgeStyle' && !answers.theme) setAnswers((current) => ({ ...current, theme: recommendedTheme(current) }));
            setStepIndex((i) => i + 1);
          }}
        />
      </View>
    </SafeAreaView>
  );
}

// Pick grocery stores near you (or near an address). Shopping mode then turns itself on when you arrive.
function StoreStep({ stores, onChange }: { stores: GroceryStore[]; onChange: (stores: GroceryStore[]) => void }) {
  const search = useStoreSearch();
  const [place, setPlace] = useState('');
  const [full, setFull] = useState(false);
  const message = storeSearchMessage(search.status);
  const picked = new Set(stores.map((s) => s.id));
  // Picked stores stay listed even when a new search doesn't find them.
  const shown = [...stores.filter((s) => !search.results.some((r) => r.id === s.id)), ...search.results];

  function pick(store: GroceryStore) {
    const next = toggleStore(stores, store);
    setFull(next === null);
    if (!next) return;
    Haptics.selectionAsync();
    onChange(next);
  }

  return (
    <View style={styles.stack18}>
      {search.status === 'idle' && stores.length === 0 ? (
        <View style={styles.howList}>
          {[
            'Pick the stores you shop at.',
            'Arrive, and shopping mode turns on with what’s already in your fridge.',
            'Leave, and it turns off. You can still switch it by hand.',
          ].map((line, i) => (
            <View key={line} style={styles.howRow}>
              <Text style={styles.howNum}>{i + 1}</Text>
              <Text style={styles.howText}>{line}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <Pressable
        onPress={() => void search.searchNearMe()}
        disabled={search.status === 'searching'}
        accessibilityRole="button"
        style={({ pressed }) => [styles.findButton, pressed && styles.primaryPressed]}
      >
        <Svg width={18} height={18} viewBox="0 0 24 24">
          <Path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21Z" fill="none" stroke={PRINT.ink} strokeWidth={1.75} />
          <Path d="M12 12.3a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8Z" fill={PRINT.accent} />
        </Svg>
        <Text style={styles.findText}>{search.status === 'ready' && search.near === 'you' ? 'Search near me again' : 'Find stores near me'}</Text>
      </Pressable>

      <View style={styles.placeRow}>
        <TextInput
          value={place}
          onChangeText={setPlace}
          placeholder="Or an address or postal code"
          placeholderTextColor={PRINT.ink3}
          style={styles.placeInput}
          returnKeyType="search"
          autoCorrect={false}
          onSubmitEditing={() => void search.searchNear(place)}
          accessibilityLabel="Search for stores near an address or postal code"
        />
        <Pressable onPress={() => void search.searchNear(place)} disabled={!place.trim()} accessibilityRole="button" style={styles.placeGo}>
          <Text style={[styles.placeGoText, !place.trim() && styles.primaryTextDisabled]}>Search</Text>
        </Pressable>
      </View>

      {search.status === 'searching' ? <ActivityIndicator color={PRINT.ink} /> : null}
      {message ? <Text style={styles.disabledNote}>{message}</Text> : null}
      {search.status === 'ready' && search.results.length === 0 ? (
        <Text style={styles.disabledNote}>No grocery stores found within 5 km. Try an address closer to where you shop.</Text>
      ) : null}

      {shown.length > 0 ? (
        <View>
          <View style={styles.storeHead}>
            <Text style={styles.settingsTitle}>{search.near && search.near !== 'you' ? `Near ${search.near}` : search.near ? 'Near you' : 'Your stores'}</Text>
            <Text style={styles.settingsTitle}>{stores.length} picked</Text>
          </View>
          <View style={styles.typeList}>
            {shown.map((s) => {
              const on = picked.has(s.id);
              const distance = 'distance' in s ? formatDistance((s as { distance: number }).distance) : null;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => pick(s)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`${s.name}${s.address ? `, ${s.address}` : ''}`}
                  style={[styles.typeRow, styles.storeRow]}
                >
                  <View style={[styles.check, on && styles.checkOn]}>
                    {on ? (
                      <Svg width={12} height={12} viewBox="0 0 24 24">
                        <Path d="m4 12 5 5L20 6" fill="none" stroke={PRINT.onAccent} strokeWidth={3.5} strokeLinecap="square" />
                      </Svg>
                    ) : null}
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.typeLabel}>{s.name}</Text>
                    {s.address || distance ? <Text style={styles.typeDetail}>{[s.address, distance].filter(Boolean).join(' · ')}</Text> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
          {full ? <Text style={styles.typeDetail}>You can pick up to {MAX_STORES} stores.</Text> : null}
        </View>
      ) : null}

      {stores.length > 0 ? (
        <Text style={styles.typeDetail}>
          Next, your phone will ask to use your location “Always”, so shopping mode can turn on when FridgePal is closed. Your stores and location stay on this phone.
        </Text>
      ) : null}
      <Text style={styles.disabledNote}>Not now? Skip this step. You can add or change your grocery stores anytime in Settings › Grocery stores.</Text>
    </View>
  );
}

function Welcome({ onStart }: { onStart: () => void }) {
  const { width } = useAppSize();
  const titleSize = Math.min(64, Math.max(48, width * 0.14));
  return (
    <SafeAreaView style={[styles.screen, styles.welcome]} edges={['top', 'bottom']}>
      <View>
        <View style={styles.masthead}>
          <Text style={styles.brand}>FridgePal</Text>
        </View>
        <View style={styles.doubleRule}>
          <View style={styles.ruleLine} />
          <View style={styles.ruleLine} />
        </View>
      </View>
      <View style={styles.welcomeContent}>
        <Text style={styles.kicker}>Your smarter fridge companion</Text>
        <Text style={[styles.welcomeTitle, { fontSize: titleSize, lineHeight: titleSize * 0.98 }]} accessibilityRole="header">
          Welcome to <Text style={styles.welcomeAccent}>FridgePal</Text>
        </Text>
        <View style={styles.accentBar} />
        <Text style={styles.welcomeLead}>Let’s set up your fridge in under a minute.</Text>
      </View>
      <PrimaryButton label="Get started" onPress={onStart} />
    </SafeAreaView>
  );
}

// Paper's call to action: an ink bar with a small accent square, like "Add food" on home.
function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.primary, disabled && styles.primaryDisabled, pressed && !disabled && styles.primaryPressed]}
    >
      <Text style={[styles.primaryText, disabled && styles.primaryTextDisabled]}>{label}</Text>
      <View style={[styles.primaryArrow, disabled && styles.primaryArrowDisabled]}>
        <Svg width={14} height={14} viewBox="0 0 24 24">
          <Path d="M5 12h13M12 6l6 6-6 6" fill="none" stroke={disabled ? PRINT.ink3 : PRINT.onAccent} strokeWidth={2.5} strokeLinecap="square" />
        </Svg>
      </View>
    </Pressable>
  );
}

function RadioDot({ selected }: { selected: boolean }) {
  return <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioFill} /> : null}</View>;
}

function RadioCard({ label, detail, selected, onPress, compact }: { label: string; detail: string; selected: boolean; onPress: () => void; compact?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      style={[styles.optionCard, compact && styles.optionCompact, selected && styles.selectedCard]}
    >
      <RadioDot selected={selected} />
      <View style={styles.flex}>
        <Text style={styles.optionStrong}>{label}</Text>
        <Text style={styles.optionSmall}>{detail}</Text>
      </View>
    </Pressable>
  );
}

function RadioRow({ selected, onPress, label, tall, children }: { selected: boolean; onPress: () => void; label: string; tall?: boolean; children: React.ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      style={[styles.radioRow, tall && styles.radioRowTall, selected && styles.selectedCard]}
    >
      <RadioDot selected={selected} />
      <View style={styles.radioRowCopy}>{children}</View>
    </Pressable>
  );
}

function Pill({ label, detail, selected, onPress, wide }: { label: string; detail?: string; selected: boolean; onPress: () => void; wide?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.pill, wide && styles.pillWide, selected && styles.pillOn]}
    >
      <Text style={[styles.pillText, selected && styles.pillTextOn]}>{label}</Text>
      {detail ? <Text style={[styles.pillDetail, selected && styles.pillDetailOn]}>{detail}</Text> : null}
    </Pressable>
  );
}

// A square print switch: hairline track, ink knob, accent when on.
function Switch({ on, onPress, label, small }: { on: boolean; onPress: () => void; label: string; small?: boolean }) {
  const size = small ? { w: 40, h: 22, knob: 14, travel: 18 } : { w: 50, h: 28, knob: 18, travel: 22 };
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      hitSlop={8}
      style={[styles.switch, { width: size.w, height: size.h }, on && styles.switchOn]}
    >
      <View style={[styles.knob, { width: size.knob, height: size.knob, transform: [{ translateX: on ? size.travel : 0 }] }, on && styles.knobOn]} />
    </Pressable>
  );
}

// Jackie's sliding picker: one card per look, swipe or tap a dot. Each card draws a small fridge in
// that theme's own colours, type and corners. Whatever card settles in the middle is the pick.
function ThemeChoice({ selected, recommended, onSelect }: { selected: ThemeId; recommended: ThemeId; onSelect: (theme: ThemeId) => void }) {
  const { width } = useAppSize();
  const cardWidth = Math.min(width - 96, 320);
  const gap = 12;
  const interval = cardWidth + gap;
  const sidePad = (width - cardWidth) / 2;
  const scroller = useRef<ScrollView>(null);

  // Start on the recommended (or already chosen) look.
  useEffect(() => {
    onSelect(selected);
    const index = THEME_ORDER.indexOf(selected);
    requestAnimationFrame(() => scroller.current?.scrollTo({ x: index * interval, animated: false }));
    // Only on first show.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function show(id: ThemeId) {
    scroller.current?.scrollTo({ x: THEME_ORDER.indexOf(id) * interval, animated: true });
    if (id !== selected) Haptics.selectionAsync();
    onSelect(id);
  }

  function settle(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const index = Math.max(0, Math.min(THEME_ORDER.length - 1, Math.round(e.nativeEvent.contentOffset.x / interval)));
    const id = THEME_ORDER[index];
    if (id !== selected) {
      Haptics.selectionAsync();
      onSelect(id);
    }
  }

  return (
    <View>
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={interval}
        decelerationRate="fast"
        onMomentumScrollEnd={settle}
        style={styles.carousel}
        contentContainerStyle={{ paddingHorizontal: sidePad, gap, paddingTop: 4, paddingBottom: 12 }}
        accessibilityRole="radiogroup"
        accessibilityLabel="App look"
      >
        {THEME_ORDER.map((id) => {
          const theme = THEMES[id];
          const on = selected === id;
          const c = theme.colors;
          const look = fridgeLookFor(id);
          const corner = theme.lines === 'rule' ? 0 : theme.lines === 'chunky' ? 18 : 4;
          const line = theme.lines === 'rule' ? 1 : theme.lines === 'chunky' ? 2.5 : 3;
          return (
            <Pressable
              key={id}
              onPress={() => show(id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${theme.name}. ${theme.blurb}${id === recommended ? ' Recommended for you.' : ''}`}
              style={[styles.themeCard, { width: cardWidth }, on && styles.themeCardOn]}
            >
              <View style={[styles.themeFace, { backgroundColor: c.background }]}>
                <Text style={{ color: c.ink, fontFamily: theme.fonts.display, fontSize: 15 * theme.fonts.displayScale }} numberOfLines={1}>
                  Fridge
                </Text>
                <View style={[styles.miniFridge, { backgroundColor: look.window, borderColor: c.ink, borderWidth: line, borderRadius: corner }]}>
                  <View style={[styles.miniInside, { backgroundColor: look.inner, borderRadius: Math.max(0, corner - 6) }]}>
                    {PREVIEW_FOODS.map((row, r) => (
                      <View key={r} style={[styles.miniShelf, { borderBottomColor: look.shelf, borderBottomWidth: theme.lines === 'rule' ? 1 : 4 }]}>
                        {row.map((f) => (
                          <PixelFoodArt key={f.name} category={f.category} name={f.name} size={30} />
                        ))}
                      </View>
                    ))}
                  </View>
                </View>
              </View>
              <View style={styles.themeMeta}>
                <Text style={[styles.recommended, id !== recommended && styles.hidden]}>Recommended for you</Text>
                <Text style={styles.themeName}>{theme.name}</Text>
                <Text style={styles.optionSmall}>{theme.blurb}</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={styles.dots}>
        {THEME_ORDER.map((id) => (
          <Pressable key={id} onPress={() => show(id)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Show ${THEMES[id].name}`}>
            <View style={[styles.dot, selected === id && styles.dotOn]} />
          </Pressable>
        ))}
      </View>
      <Text style={styles.swipeHint}>Swipe to preview each look</Text>
    </View>
  );
}

// Exact Paper values (see theme/print.ts). Paper and Paper Dark show the grain behind a clear page.
const styles = exactStyles(() => {
  const P = PRINT;
  const page = isPaper(activeTheme()) ? 'transparent' : P.paper;
  const eyebrow = { fontFamily: F.semibold, fontSize: 11, letterSpacing: em(0.14, 11), textTransform: 'uppercase' as const, color: P.ink3 };
  return {
    screen: { flex: 1, backgroundColor: page },
    flex: { flex: 1, minWidth: 0 },

    welcome: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 12, justifyContent: 'space-between' },
    masthead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 16, paddingBottom: 8 },
    brand: { fontFamily: F.serif, fontSize: 30, color: P.ink },
    doubleRule: { gap: 2 },
    ruleLine: { height: 1, backgroundColor: P.rule },
    welcomeContent: { maxWidth: 360 },
    kicker: { ...eyebrow, color: P.ink2, marginBottom: 14 },
    welcomeTitle: { fontFamily: F.serif, color: P.ink, letterSpacing: -1 },
    welcomeAccent: { fontFamily: F.serif, color: P.accent },
    accentBar: { width: 44, height: 4, backgroundColor: P.accent, marginTop: 22 },
    welcomeLead: { fontFamily: F.medium, fontSize: 16, lineHeight: 23, color: P.ink2, marginTop: 16, maxWidth: 300 },

    top: { paddingHorizontal: 20, paddingTop: 18 },
    topActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
    iconTap: { width: 44, height: 44, borderWidth: 1, borderColor: P.rule, alignItems: 'center', justifyContent: 'center' },
    skip: { fontFamily: F.semibold, fontSize: 12, letterSpacing: em(0.14, 12), textTransform: 'uppercase', color: P.ink2, textDecorationLine: 'underline', paddingVertical: 10, paddingHorizontal: 4 },
    progress: { flexDirection: 'row', gap: 4, height: 4 },
    segment: { flex: 1, backgroundColor: P.hair },
    segmentDone: { backgroundColor: P.ink },
    segmentOn: { backgroundColor: P.accent },

    scroll: { paddingHorizontal: 20, paddingTop: 26, paddingBottom: 20 },
    stepCount: eyebrow,
    title: { fontFamily: F.serif, fontSize: 38, lineHeight: 40, letterSpacing: -0.6, color: P.ink, marginTop: 10, marginBottom: 8 },
    helper: { fontFamily: F.medium, fontSize: 15, lineHeight: 21, color: P.ink2, marginBottom: 22, paddingBottom: 18, borderBottomWidth: 2, borderBottomColor: P.rule },
    h2: { fontFamily: F.serif, fontSize: 24, color: P.ink },
    h2Small: { fontFamily: F.serif, fontSize: 22, color: P.ink },
    h2Cooking: { fontFamily: F.serif, fontSize: 21, lineHeight: 24, color: P.ink, marginBottom: 10 },

    stack7: { gap: 6 },
    stack10: { gap: 8 },
    stack18: { gap: 18 },
    stack22: { gap: 24 },
    stack24: { gap: 24 },

    optionCard: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: P.hair },
    optionCompact: { minHeight: 62 },
    selectedCard: { borderColor: P.ink, borderWidth: 1.5, margin: -0.5 },
    optionStrong: { fontFamily: F.semibold, fontSize: 16, color: P.ink },
    optionSmall: { fontFamily: F.medium, fontSize: 12, lineHeight: 16, color: P.ink3, marginTop: 2 },
    radio: { width: 18, height: 18, borderWidth: 1.5, borderColor: P.ink3, alignItems: 'center', justifyContent: 'center' },
    radioOn: { borderColor: P.ink },
    radioFill: { width: 8, height: 8, backgroundColor: P.accent },

    radioRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 14, borderWidth: 1, borderColor: P.hair },
    radioRowTall: { minHeight: 58 },
    radioRowCopy: { flexDirection: 'row', alignItems: 'baseline', gap: 6, flex: 1 },
    freqStrong: { fontFamily: F.serif, fontSize: 22, color: P.ink },
    freqSmall: { fontFamily: F.medium, fontSize: 12, color: P.ink3 },
    levelStrong: { fontFamily: F.semibold, fontSize: 14, color: P.ink },
    levelSmall: { fontFamily: F.medium, fontSize: 11, color: P.ink3, marginTop: 2 },

    pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    pill: { minHeight: 34, justifyContent: 'center', paddingVertical: 6, paddingHorizontal: 12, borderWidth: 1, borderColor: P.rule },
    pillWide: { flexBasis: '47%', flexGrow: 1, minHeight: 52 },
    pillOn: { backgroundColor: P.ink, borderColor: P.ink },
    pillText: { fontFamily: F.semibold, fontSize: 12, letterSpacing: em(0.02, 12), color: P.ink },
    pillTextOn: { color: P.paper },
    pillDetail: { fontFamily: F.medium, fontSize: 10, color: P.ink3, marginTop: 2 },
    pillDetailOn: { color: P.paper, opacity: 0.7 },

    toggleCard: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 16, paddingBottom: 18, borderBottomWidth: 1, borderColor: P.rule },
    toggleCardTitle: { fontFamily: F.serif, fontSize: 22, color: P.ink },
    toggleCardSub: { fontFamily: F.medium, fontSize: 12, color: P.ink3, marginTop: 2 },
    switch: { borderWidth: 1.5, borderColor: P.ink, justifyContent: 'center', paddingHorizontal: 3 },
    switchOn: { backgroundColor: P.accent, borderColor: P.accent },
    knob: { backgroundColor: P.ink },
    knobOn: { backgroundColor: P.onAccent },
    settingsCard: { gap: 14 },
    settingsTitle: eyebrow,
    typeList: { borderTopWidth: 1, borderColor: P.rule },
    typeRow: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: P.hair },
    typeRowLast: { borderBottomWidth: 1, borderBottomColor: P.rule },
    typeLabel: { fontFamily: F.semibold, fontSize: 14, color: P.ink },
    typeDetail: { fontFamily: F.medium, fontSize: 11, lineHeight: 15, color: P.ink3, marginTop: 2 },
    disabledNote: { padding: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: P.ink3, fontFamily: F.medium, fontSize: 12, color: P.ink2, textAlign: 'center' },

    howList: { borderTopWidth: 1, borderColor: P.rule },
    howRow: { flexDirection: 'row', alignItems: 'baseline', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: P.hair },
    howNum: { fontFamily: F.serif, fontSize: 22, color: P.accent, width: 16 },
    howText: { flex: 1, fontFamily: F.medium, fontSize: 14, lineHeight: 19, color: P.ink },
    findButton: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderWidth: 1.5, borderColor: P.ink },
    findText: { fontFamily: F.semibold, fontSize: 13, letterSpacing: em(0.1, 13), textTransform: 'uppercase', color: P.ink },
    placeRow: { flexDirection: 'row', alignItems: 'stretch', borderWidth: 1, borderColor: P.rule },
    placeInput: { flex: 1, minHeight: 46, paddingHorizontal: 12, fontFamily: F.medium, fontSize: 15, color: P.ink },
    placeGo: { justifyContent: 'center', paddingHorizontal: 14, borderLeftWidth: 1, borderLeftColor: P.rule },
    placeGoText: { fontFamily: F.semibold, fontSize: 12, letterSpacing: em(0.12, 12), textTransform: 'uppercase', color: P.ink },
    storeHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
    storeRow: { minHeight: 56 },
    check: { width: 20, height: 20, borderWidth: 1.5, borderColor: P.ink3, alignItems: 'center', justifyContent: 'center' },
    checkOn: { backgroundColor: P.accent, borderColor: P.accent },

    carousel: { marginHorizontal: -20 },
    themeCard: { borderWidth: 1, borderColor: P.hair, backgroundColor: P.paper },
    themeCardOn: { borderColor: P.ink, borderWidth: 1.5 },
    themeFace: { height: 190, padding: 14, gap: 10, borderBottomWidth: 1, borderBottomColor: P.hair },
    miniFridge: { flex: 1, padding: 6, overflow: 'hidden' },
    miniInside: { flex: 1, paddingHorizontal: 10, paddingTop: 6, justifyContent: 'space-around' },
    miniShelf: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-end', paddingBottom: 4 },
    themeMeta: { padding: 14, paddingTop: 12 },
    recommended: { fontFamily: F.semibold, fontSize: 10, letterSpacing: em(0.14, 10), textTransform: 'uppercase', color: P.accent, marginBottom: 4 },
    hidden: { opacity: 0 },
    themeName: { fontFamily: F.serif, fontSize: 26, color: P.ink },
    dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 4 },
    dot: { width: 8, height: 8, backgroundColor: P.hair },
    dotOn: { width: 24, backgroundColor: P.ink },
    swipeHint: { fontFamily: F.medium, fontSize: 11, color: P.ink3, textAlign: 'center', marginTop: 10 },

    footer: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 10, borderTopWidth: 1, borderTopColor: P.rule, backgroundColor: page },
    primary: { height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: P.ink, marginBottom: 6 },
    primaryPressed: { opacity: 0.85 },
    primaryDisabled: { backgroundColor: 'transparent', borderWidth: 1, borderColor: P.hair },
    primaryText: { fontFamily: F.semibold, fontSize: 13, letterSpacing: em(0.14, 13), textTransform: 'uppercase', color: P.paper },
    primaryTextDisabled: { color: P.ink3 },
    primaryArrow: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: P.accent },
    primaryArrowDisabled: { backgroundColor: 'transparent' },
  };
});
