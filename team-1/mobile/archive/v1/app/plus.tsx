import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Tappable } from '@/components/Tappable';
import { PixelButton } from '@/components/ui';
import { posthog } from '@/lib/posthog';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';

type Plan = 'month' | 'year';

const PERKS: [string, string][] = [
  ['UNLIMITED PHOTO SCANS', 'The free plan includes a weekly scan allowance'],
  ['BIGGER HOUSEHOLDS', 'Share one fridge with your whole house'],
  ['MEAL PLANS FROM YOUR FRIDGE', 'A week of dinners built from what you have'],
  ['DEEPER $ STATS', 'Money kept by month and food type'],
  ['NIGHT ARCADE SKIN', 'Plus the seasonal skins as they drop'],
];

export default function PlusScreen() {
  const router = useRouter();
  const sessionEmail = useAuthStore((s) => s.session?.user.email ?? '');
  const [plan, setPlan] = useState<Plan>('year');
  const [email, setEmail] = useState(sessionEmail);
  const [joined, setJoined] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    posthog?.capture('plus_viewed');
    supabase
      ?.from('plus_waitlist')
      .select('plan')
      .maybeSingle()
      .then(({ data }) => {
        if (data) setJoined(true);
      });
  }, []);

  async function join() {
    if (!supabase) return;
    const address = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setError('Enter a valid email address.');
      return;
    }
    setSaving(true);
    setError(null);
    const { error: saveError } = await supabase.from('plus_waitlist').upsert({ email: address, plan });
    setSaving(false);
    if (saveError) {
      setError("Couldn't save that. Try again.");
      return;
    }
    posthog?.capture('plus_waitlist_joined', { plan });
    setJoined(true);
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.topRow}>
            <View style={styles.soon}>
              <Text style={styles.soonText}>COMING SOON</Text>
            </View>
            <Tappable
              style={styles.close}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Text style={styles.closeText}>×</Text>
            </Tappable>
          </View>

          <Text style={styles.title} accessibilityRole="header">
            {'FRIDGEKEEPER\nPLUS'}
          </Text>
          <Text style={styles.lead}>More scanning and planning for busy kitchens. The free fridge never gets worse.</Text>

          <View style={styles.perks}>
            {PERKS.map(([title, sub]) => (
              <View key={title} style={styles.perk}>
                <View style={styles.tick}>
                  <Text style={styles.tickText}>✓</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.perkTitle}>{title}</Text>
                  <Text style={styles.perkSub}>{sub}</Text>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.plans}>
            {(
              [
                { id: 'month', price: '$3.99', note: 'per month' },
                { id: 'year', price: '$29.99', note: 'per year · save 37%' },
              ] as { id: Plan; price: string; note: string }[]
            ).map((p) => (
              <Tappable
                key={p.id}
                style={[styles.plan, plan === p.id && styles.planOn]}
                onPress={() => setPlan(p.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: plan === p.id }}
              >
                <Text style={[styles.planPrice, plan === p.id && styles.inkText]}>{p.price}</Text>
                <Text style={[styles.planNote, plan === p.id && styles.inkText]}>{p.note}</Text>
              </Tappable>
            ))}
          </View>

          {joined ? (
            <Animated.View entering={ZoomIn} style={styles.joined}>
              <Text style={styles.joinedTitle}>YOU&rsquo;RE ON THE LIST</Text>
              <Text style={styles.joinedBody}>Early members get the Night Arcade skin free.</Text>
            </Animated.View>
          ) : (
            <View style={styles.form}>
              <Text style={styles.formLabel} nativeID="plusEmailLabel">
                Plus isn&rsquo;t live yet. Leave your email and we&rsquo;ll tell you first.
              </Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="you@email.com"
                placeholderTextColor={colors.inkMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabelledBy="plusEmailLabel"
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <PixelButton label="GET EARLY ACCESS" tone="reward" loading={saving} onPress={join} />
            </View>
          )}

          <Text style={styles.footer}>Fridge, rescues, quests and Sprout stay free forever. No ads.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.ink,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    padding: 20,
    gap: 14,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  soon: {
    paddingHorizontal: 7,
    paddingVertical: 5,
    backgroundColor: colors.yellow,
  },
  soonText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  close: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.background,
  },
  closeText: {
    fontSize: 26,
    lineHeight: 28,
    color: colors.background,
  },
  title: {
    fontFamily: fonts.pixel,
    fontSize: 20,
    lineHeight: 30,
    color: colors.yellow,
  },
  lead: {
    fontFamily: fonts.hand,
    fontSize: 21,
    lineHeight: 21,
    color: '#E8E4D8',
  },
  perks: {
    gap: 8,
  },
  perk: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 9,
    backgroundColor: '#3A3A4C',
    borderWidth: 2,
    borderColor: '#57566A',
  },
  tick: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.green,
    borderWidth: 2,
    borderColor: colors.background,
  },
  tickText: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  perkTitle: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    lineHeight: 12,
    color: colors.background,
  },
  perkSub: {
    fontFamily: fonts.hand,
    fontSize: 17,
    lineHeight: 17,
    color: '#C9C6D3',
  },
  plans: {
    flexDirection: 'row',
    gap: 8,
  },
  plan: {
    flex: 1,
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#3A3A4C',
    borderWidth: 2,
    borderColor: '#57566A',
  },
  planOn: {
    backgroundColor: colors.yellow,
    borderWidth: 3,
    borderColor: colors.background,
  },
  planPrice: {
    fontFamily: fonts.pixel,
    fontSize: 10,
    color: colors.background,
  },
  planNote: {
    fontFamily: fonts.hand,
    fontSize: 17,
    color: colors.background,
  },
  inkText: {
    color: colors.ink,
  },
  form: {
    gap: 8,
  },
  formLabel: {
    fontFamily: fonts.hand,
    fontSize: 18,
    color: '#E8E4D8',
  },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    backgroundColor: colors.background,
    borderWidth: 2,
    borderColor: colors.background,
    fontFamily: fonts.hand,
    fontSize: 21,
    color: colors.ink,
  },
  error: {
    fontFamily: fonts.hand,
    fontSize: 17,
    color: colors.todayBadgeBg,
  },
  joined: {
    gap: 6,
    padding: 14,
    alignItems: 'center',
    backgroundColor: colors.mint,
    borderWidth: 3,
    borderColor: colors.background,
  },
  joinedTitle: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.ink,
  },
  joinedBody: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.ink,
    textAlign: 'center',
  },
  footer: {
    fontFamily: fonts.hand,
    fontSize: 16,
    color: '#C9C6D3',
    textAlign: 'center',
  },
});
