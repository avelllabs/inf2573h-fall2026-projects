import * as Linking from 'expo-linking';
import React, { useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Tappable } from '@/components/Tappable';
import { PixelButton, SectionLabel } from '@/components/ui';
import { useAuthStore } from '@/store/authStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { shareText } from '@/lib/webShare';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { isPaper, pixelOr, themedStyles, useTheme } from '@/theme/theme';
import { PLAY, playHome as YH } from '@/theme/homeStyles';
import { em, exactStyles, PRINT, PRINT_FONTS } from '@/theme/print';
import { ChevronIcon } from '@/components/ThemeIcons';

export function HouseholdDropdown({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const theme = useTheme();
  const paper = isPaper(theme);
  const play = theme.id === 'play';
  const household = useFridgeStore((s) => s.household);
  const memberships = useFridgeStore((s) => s.memberships);
  const status = useFridgeStore((s) => s.loadStatus);
  const syncError = useFridgeStore((s) => s.syncError);
  const pendingWrites = useFridgeStore((s) => s.pendingWrites);
  const signedIn = useAuthStore((s) => !!s.session);
  const [code, setCode] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const busy = working || status === 'loading';

  const run = async (operation: () => Promise<string | null>) => {
    Keyboard.dismiss();
    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      const failure = await operation();
      if (failure) setError(failure);
      else { setCode(''); setNotice('Your selected fridge is ready.'); }
    } catch { setError('Check your connection and try again.'); }
    finally { setWorking(false); }
  };
  const join = () => {
    if (busy || pendingWrites > 0 || !signedIn) return;
    const normalized = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{8}$/.test(normalized)) { setError('Enter the 8-character invite code.'); return; }
    void run(() => useFridgeStore.getState().joinHousehold(normalized));
  };

  const openChat = async () => {
    Keyboard.dismiss();
    setChatError(null);
    try {
      await Linking.openURL('https://fridgepal-browser-chat.fit-gleam-9904.chatgpt.site/');
    } catch {
      setChatError("Couldn't open the chat. Try again.");
    }
  };

  return (
    <>
      <Tappable onPress={() => onOpenChange(!open)} style={styles.trigger}
        accessibilityRole="button" accessibilityLabel={`My Fridge. Active fridge: ${household?.name ?? 'Loading'}. Manage shared fridges`}
        accessibilityState={{ expanded: open }}>
        <View style={[styles.titleRow, paper && TITLE.paperRow, play && YH.titleRow]}>
          <Text style={[styles.title, paper && TITLE.paper, play && YH.title]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>My Fridge</Text>
          {paper ? (
            <View style={[TITLE.paperChev, { transform: [{ rotate: open ? '180deg' : '0deg' }] }]}>
              <ChevronIcon size={14} color={PRINT.ink3} width={1.6} />
            </View>
          ) : play ? (
            <View style={[YH.chev, { transform: [{ rotate: open ? '180deg' : '0deg' }] }]}>
              <ChevronIcon size={12} color={PLAY.ink} width={3.2} />
            </View>
          ) : (
            <Svg width={18} height={14} viewBox="0 0 18 14" style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} accessibilityElementsHidden>
              <Path d="M2 3H5V6H8V9H10V6H13V3H16V7H13V10H10V13H8V10H5V7H2Z" fill={colors.ink} />
            </Svg>
          )}
        </View>
        {household ? <Text style={styles.activeLabel} numberOfLines={1}>{household.name}</Text> : null}
      </Tappable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => onOpenChange(false)}>
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => onOpenChange(false)} accessibilityRole="button" accessibilityLabel="Close fridge dropdown" />
          <View style={[styles.panel, { marginTop: insets.top + 78, maxHeight: height - insets.top - insets.bottom - 100 }]} accessibilityViewIsModal>
            <View style={styles.panelHeader}>
              <Text style={styles.heading} accessibilityRole="header">SHARED FRIDGES</Text>
              <Tappable style={styles.close} onPress={() => onOpenChange(false)} accessibilityRole="button" accessibilityLabel="Close fridge dropdown"><Text style={styles.body}>×</Text></Tappable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.content}>
              {!signedIn ? <Text style={styles.body}>Sign in to share a fridge.</Text> : <>
                <SectionLabel>Active fridge</SectionLabel>
                <Text style={styles.name}>{household?.name ?? (busy ? 'Loading fridge…' : 'Fridge unavailable')}</Text>
                {busy ? <ActivityIndicator accessibilityLabel="Loading selected fridge" color={colors.ink} /> : null}
                {household?.members.map((m) => <Text key={m.userId} style={styles.body}>{m.displayName}</Text>)}
                {household ? <View style={styles.invite}>
                  <Text style={styles.body}>Invite code</Text>
                  <Text selectable style={styles.code} accessibilityLabel={`Invite code ${household.inviteCode.split('').join(' ')}`}>{household.inviteCode}</Text>
                  <PixelButton small label="Share fridge invite" tone="plain" disabled={busy} onPress={async () => {
                    try { await shareText(`Join my fridge on FridgePal. Open My Fridge, choose Join a fridge, and enter ${household.inviteCode}. Your existing food stays in its original fridge.`); }
                    catch { setError("Couldn't open sharing. Try again."); }
                  }} />
                </View> : null}
                <SectionLabel>Your fridges</SectionLabel>
                {memberships.map((m) => <Tappable key={m.id} style={[styles.membership, m.id === household?.id && styles.selected]}
                  disabled={busy || pendingWrites > 0} accessibilityRole="button"
                  accessibilityLabel={`Switch to ${m.name}${m.starter ? ', your starter fridge' : ''}`}
                  accessibilityState={{ selected: m.id === household?.id, disabled: busy || pendingWrites > 0 }}
                  onPress={() => void run(() => useFridgeStore.getState().selectHousehold(m.id))}>
                  <View style={styles.membershipText}><Text style={styles.body}>{m.name}</Text>{m.starter ? <Text style={styles.detail}>Your starter fridge</Text> : null}</View>
                  <Text style={styles.detail}>{m.id === household?.id ? 'ACTIVE' : 'SWITCH'}</Text>
                </Tappable>)}
                <SectionLabel>Join a fridge</SectionLabel>
                <Text style={styles.body}>Your existing food stays in its original fridge.</Text>
                <TextInput style={styles.input} value={code} onChangeText={(value) => { setCode(value); setError(null); setNotice(null); }}
                  placeholder="8-character invite code" placeholderTextColor={colors.inkMuted} autoCapitalize="characters" autoCorrect={false}
                  maxLength={12} returnKeyType="go" onSubmitEditing={join} editable={!busy && pendingWrites === 0}
                  accessibilityLabel="Fridge invite code" accessibilityHint="Enter the eight characters shared by your housemate" />
                {code.trim() || working ? <PixelButton label="Join fridge" loading={working} disabled={busy || pendingWrites > 0 || !code.trim()} onPress={join} /> : null}
                {pendingWrites > 0 ? <Text style={styles.body}>Saving changes before you switch…</Text> : null}
                {error || syncError ? <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="assertive">{error ?? syncError}</Text> : null}
                {status === 'error' ? <PixelButton label="Retry loading fridge" tone="plain" onPress={() => void run(async () => await useFridgeStore.getState().syncFromServer() ? null : 'Still unable to load. Check your connection and retry.')} /> : null}
                {notice && status === 'ready' ? <Text style={styles.body} accessibilityLiveRegion="polite">{notice}</Text> : null}
              </>}
            </ScrollView>
            <View style={styles.footer}>
              {chatError ? <Text style={styles.error} accessibilityRole="alert">{chatError}</Text> : null}
              <PixelButton label="Open WhatsApp-style chat" tone="plain" onPress={() => void openChat()} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

// Paper's masthead (.t-neo .ph-house): Instrument Serif 31px, a thin grey chevron.
const TITLE = exactStyles(() => ({
  paperRow: { gap: 6, alignItems: 'center' },
  paper: { fontFamily: PRINT_FONTS.serif, fontSize: 31, lineHeight: 36, letterSpacing: em(-0.01, 31), color: PRINT.ink },
  paperChev: { marginTop: 6 },
}));

const styles = themedStyles(() => ({
  trigger: { minHeight: 44, justifyContent: 'center', gap: 5 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: fonts.pixel, fontSize: 16, lineHeight: 24, color: colors.ink, flexShrink: 1 },
  activeLabel: { fontFamily: fonts.hand, fontSize: 18, color: colors.inkMuted },
  overlay: { flex: 1, backgroundColor: pixelOr('#2B2B3A55', 'rgba(0,0,0,0.45)') },
  panel: { marginHorizontal: 16, backgroundColor: colors.paper, borderWidth: 3, borderColor: colors.ink, flexShrink: 1, shadowColor: colors.ink, shadowOffset: { width: 4, height: 5 }, shadowOpacity: 1, shadowRadius: 0 },
  panelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16, borderBottomWidth: 2, borderColor: colors.ink, backgroundColor: colors.mint },
  heading: { fontFamily: fonts.pixel, fontSize: 9, color: colors.ink, flexShrink: 1 },
  close: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, gap: 12, paddingBottom: 24 },
  footer: { padding: 16, gap: 12, borderTopWidth: 2, borderColor: colors.ink },
  name: { fontFamily: fonts.hand, fontSize: 28, color: colors.ink },
  body: { fontFamily: fonts.hand, fontSize: 21, color: colors.ink, flexShrink: 1 },
  detail: { fontFamily: fonts.hand, fontSize: 16, color: colors.inkMuted, flexShrink: 1 },
  invite: { backgroundColor: colors.sky, borderWidth: 2, borderColor: colors.ink, padding: 12, gap: 10 },
  code: { fontFamily: fonts.pixel, fontSize: 15, lineHeight: 24, color: colors.ink },
  membership: { borderWidth: 2, borderColor: colors.ink, padding: 12, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.white },
  membershipText: { flex: 1 },
  selected: { backgroundColor: colors.mint },
  input: { minHeight: 52, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.white, padding: 12, fontFamily: fonts.hand, fontSize: 22, color: colors.ink },
  error: { fontFamily: fonts.hand, fontSize: 20, color: colors.ink, backgroundColor: colors.todayBadgeBg, padding: 12 },
}));
