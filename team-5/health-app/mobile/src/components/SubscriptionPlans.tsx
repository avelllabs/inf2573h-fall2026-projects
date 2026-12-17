import React, { useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { useAppTheme, typography } from '../theme';
import { useAppleDesign } from '../lib/apple-design';
import { MotionPressable } from './MotionPressable';
import { Button } from './ui';
import { NavigationSymbol } from './navigation/NavigationSymbol';

/** Product-supplied pricing preview. No purchase, entitlement or quota mutation. */
export function SubscriptionPlans({ onBack }: { onBack: () => void }) {
  const { styles, colors } = useAppTheme();
  const { reducedMotion } = useAppleDesign();
  const [yearly, setYearly] = useState(false), [preview, setPreview] = useState(false);
  const price = yearly ? 'CA$59.99' : 'CA$7.99', period = yearly ? 'year' : 'month';
  const benefits = (items: string[]) => <View style={{ gap: 14 }}>{items.map(item => <View key={item} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.accent }}/><Text style={[styles.body, { flex: 1 }]}>{item}</Text></View>)}</View>;
  return <>
    <ScrollView contentContainerStyle={[styles.page, { maxWidth: 600, alignSelf: 'center', width: '100%', gap: 18 }]}>
      <MotionPressable accessibilityRole="button" accessibilityLabel="Back to Me" onPress={onBack} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' }}><NavigationSymbol name="chevronLeft" color={colors.ink}/><Text style={styles.label}>Me</Text></MotionPressable>
      <Text accessibilityRole="header" style={styles.heroTitle}>Room to grow.</Text>
      <Text style={styles.body}>Choose the support that fits your training.</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Plus billing period" style={{ flexDirection: 'row', backgroundColor: colors.surfaceContainer, borderRadius: 24, padding: 5, gap: 6 }}>{[false, true].map(value => <MotionPressable key={String(value)} accessibilityRole="radio" accessibilityState={{ checked: yearly === value }} onPress={() => setYearly(value)} style={{ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: yearly === value ? colors.accentContainer : 'transparent' }}><Text style={[styles.label, { color: yearly === value ? colors.onAccentContainer : colors.ink }]}>{value ? 'Yearly' : 'Monthly'}</Text></MotionPressable>)}</View>
      <View style={[styles.card, { padding: 22, gap: 20 }]}>
        <View style={styles.row}><Text style={[styles.title, { fontFamily: typography.display, fontSize: 28, lineHeight: 34, fontWeight: '700' }]}>Free</Text><Text style={styles.footnote}>CA$0</Text></View>
        {benefits(['Initial workout plan', 'Workout logs', '3 AI plan changes each month'])}
      </View>
      <View style={[styles.card, { padding: 22, gap: 20 }]}>
        <Text style={[styles.title, { fontFamily: typography.display, fontSize: 28, lineHeight: 34, fontWeight: '700' }]}>Plus</Text>
        <View style={{ gap: 5 }}><Text accessibilityLiveRegion="polite" style={[styles.heroTitle, { fontSize: 34, lineHeight: 42 }]}>{price}<Text style={[styles.body, { color: colors.muted }]}> / {period}</Text></Text><Text style={styles.footnote}>{price} billed {yearly ? 'yearly' : 'monthly'}</Text></View>
        {benefits(['Everything in Free', 'Plan updated every week', 'Up to 30 AI plan changes each month'])}
        <Button title="Preview Plus" onPress={() => setPreview(true)}/>
      </View>
      <Text style={[styles.footnote, { textAlign: 'center' }]}>Plan preview. Subscriptions, weekly automatic updates and these plan limits are not active in this test version.</Text>
    </ScrollView>
    <Modal visible={preview} transparent animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={() => setPreview(false)}>
      <View style={{ flex: 1, padding: 20, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center' }}><View accessibilityViewIsModal style={[styles.card, { width: '100%', maxWidth: 420, padding: 24, gap: 18 }]}>
        <Text accessibilityRole="header" style={styles.heroTitle}>A little more support.</Text><Text style={styles.title}>Plus · {price} / {period}</Text><Text style={styles.body}>Weekly plan updates and up to 30 AI plan changes each month.</Text><Text style={styles.footnote}>This preview does not take payment or change your account. Subscriptions are not available yet.</Text><Button title="Back to plans" onPress={() => setPreview(false)}/>
      </View></View>
    </Modal>
  </>;
}
