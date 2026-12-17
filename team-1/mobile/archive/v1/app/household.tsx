import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PixelFoodArt } from '@/components/PixelFoodArt';
import { Card, PixelButton, ProgressBar, ScreenHeader, SectionLabel } from '@/components/ui';
import { HOUSE_GOAL, startOfWeek } from '@/lib/gamification';
import { useAuthStore } from '@/store/authStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { daysUntil } from '@/types/fridge';

const AVATAR_TONES = [colors.mint, colors.accentPink, colors.sky, colors.yellow, colors.urgentBadgeBg];

function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export default function HouseholdScreen() {
  const me = useAuthStore((s) => s.session?.user.id ?? null);
  const household = useFridgeStore((s) => s.household);
  const houseEvents = useFridgeStore((s) => s.houseEvents);
  const items = useFridgeStore((s) => s.items);
  const claimItem = useFridgeStore((s) => s.claimItem);
  const joinHousehold = useFridgeStore((s) => s.joinHousehold);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const members = household?.members ?? [];
  const nameOf = (id: string) => (id === me ? 'You' : (members.find((m) => m.userId === id)?.displayName ?? 'Housemate'));

  const weekStart = startOfWeek();
  const rescuesThisWeek = houseEvents.filter((e) => e.kind === 'used' && new Date(e.createdAt) >= weekStart);
  const perMember = members
    .map((m, i) => ({ ...m, tone: AVATAR_TONES[i % AVATAR_TONES.length], count: rescuesThisWeek.filter((e) => e.userId === m.userId).length }))
    .sort((a, b) => b.count - a.count);
  const maxCount = Math.max(1, ...perMember.map((m) => m.count));
  const goalLeft = Math.max(0, HOUSE_GOAL - rescuesThisWeek.length);

  const upForGrabs = items.filter((i) => daysUntil(i.expiryDate) <= 1 && i.addedBy && i.addedBy !== me);

  async function join() {
    setJoining(true);
    setJoinError(null);
    const error = await joinHousehold(code.trim());
    setJoining(false);
    if (error) setJoinError(error);
    else setCode('');
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <ScreenHeader
            back
            eyebrow={`SHARED FRIDGE · ${members.length} MEMBER${members.length === 1 ? '' : 'S'}`}
            title={(household?.name ?? 'My fridge').toUpperCase()}
          />

          <Card tone={colors.yellow} style={styles.goal}>
            <View style={styles.rowBetween}>
              <Text style={styles.label}>HOUSE GOAL · RESCUE {HOUSE_GOAL}</Text>
              <Text style={styles.label}>
                {Math.min(rescuesThisWeek.length, HOUSE_GOAL)}/{HOUSE_GOAL}
              </Text>
            </View>
            <ProgressBar value={rescuesThisWeek.length / HOUSE_GOAL} height={16} />
            <Text style={styles.body}>
              {goalLeft === 0
                ? 'Goal reached! The Cozy Cabin skin is unlocked for everyone this week.'
                : `${goalLeft} more this week unlocks the Cozy Cabin skin for everyone.`}
            </Text>
          </Card>

          <View style={styles.section}>
            <SectionLabel>RESCUES THIS WEEK</SectionLabel>
            {perMember.map((m) => (
              <View key={m.userId} style={styles.member}>
                <View style={[styles.avatar, { backgroundColor: m.tone }]}>
                  <View style={styles.eye} />
                  <View style={styles.eye} />
                </View>
                <Text style={styles.memberName} numberOfLines={1}>
                  {nameOf(m.userId)}
                </Text>
                <View style={styles.memberBar}>
                  <ProgressBar value={m.count / maxCount} height={12} />
                </View>
                <Text style={styles.memberCount}>{m.count}</Text>
              </View>
            ))}
            <Text style={styles.muted}>Every rescue counts toward the house goal.</Text>
          </View>

          <Card shadow="none" style={styles.invite}>
            <SectionLabel>INVITE HOUSEMATES</SectionLabel>
            <View style={styles.rowBetween}>
              <Text style={styles.code} selectable>
                {household?.inviteCode ?? '········'}
              </Text>
              <PixelButton
                label="SHARE CODE"
                tone="reward"
                small
                disabled={!household}
                onPress={() =>
                  Share.share({ message: `Join my fridge on FridgeKeeper with code ${household?.inviteCode}` })
                }
              />
            </View>
            <Text style={styles.muted}>Or join someone else&rsquo;s fridge:</Text>
            <View style={styles.joinRow}>
              <TextInput
                style={styles.input}
                value={code}
                onChangeText={(t) => setCode(t.toUpperCase())}
                placeholder="INVITE CODE"
                placeholderTextColor={colors.inkMuted}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={8}
                accessibilityLabel="Invite code"
              />
              <PixelButton label="JOIN" small disabled={code.trim().length < 8} loading={joining} onPress={join} />
            </View>
            {joinError ? <Text style={styles.error}>{joinError}</Text> : null}
          </Card>

          {upForGrabs.length > 0 ? (
            <View style={styles.section}>
              <SectionLabel>UP FOR GRABS</SectionLabel>
              {upForGrabs.map((item) => {
                const mine = item.claimedBy === me;
                const takenBy = item.claimedBy && !mine ? nameOf(item.claimedBy) : null;
                return (
                  <Card key={item.id} shadow="none" style={styles.grab}>
                    <PixelFoodArt category={item.category} name={item.name} size={40} />
                    <View style={styles.flex}>
                      <Text style={styles.grabName}>
                        {item.name} · {daysUntil(item.expiryDate) <= 0 ? 'today' : '1 day'}
                      </Text>
                      <Text style={styles.muted}>
                        Added by {nameOf(item.addedBy!)}
                        {takenBy ? ` · ${takenBy} called dibs` : ''}
                      </Text>
                    </View>
                    {takenBy ? null : (
                      <PixelButton
                        label={mine ? 'YOURS' : 'DIBS!'}
                        tone={mine ? 'go' : 'reward'}
                        small
                        onPress={() => claimItem(item.id, !mine)}
                      />
                    )}
                  </Card>
                );
              })}
            </View>
          ) : null}

          <View style={styles.section}>
            <SectionLabel>LATELY</SectionLabel>
            {houseEvents.length === 0 ? (
              <Text style={styles.muted}>Nothing yet this week.</Text>
            ) : (
              houseEvents.slice(0, 8).map((e) => (
                <View key={e.id} style={styles.rowBetween}>
                  <Text style={styles.feed} numberOfLines={1}>
                    {nameOf(e.userId)} {e.kind === 'used' ? 'rescued' : e.kind === 'tossed' ? 'tossed' : 'half-finished'}{' '}
                    {e.itemName.toLowerCase()}
                  </Text>
                  <Text style={styles.muted}>{timeAgo(e.createdAt)}</Text>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    padding: 17,
    paddingBottom: 40,
    gap: 16,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  body: {
    fontFamily: fonts.hand,
    fontSize: 18,
    lineHeight: 18,
    color: colors.ink,
  },
  muted: {
    fontFamily: fonts.hand,
    fontSize: 17,
    color: colors.inkMuted,
  },
  goal: {
    gap: 8,
    borderWidth: 3,
  },
  section: {
    gap: 8,
  },
  member: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  avatar: {
    width: 30,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  eye: {
    width: 4,
    height: 4,
    backgroundColor: colors.ink,
  },
  memberName: {
    width: 70,
    fontFamily: fonts.hand,
    fontSize: 20,
    color: colors.ink,
  },
  memberBar: {
    flex: 1,
  },
  memberCount: {
    width: 22,
    textAlign: 'right',
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.ink,
  },
  invite: {
    gap: 8,
  },
  code: {
    fontFamily: fonts.pixel,
    fontSize: 16,
    letterSpacing: 3,
    color: colors.ink,
  },
  joinRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 10,
    backgroundColor: colors.background,
    borderWidth: 2,
    borderColor: colors.ink,
    fontFamily: fonts.pixel,
    fontSize: 11,
    letterSpacing: 2,
    color: colors.ink,
  },
  error: {
    fontFamily: fonts.hand,
    fontSize: 17,
    color: '#B3261E',
  },
  grab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    shadowColor: colors.orange,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  grabName: {
    fontFamily: fonts.hand,
    fontSize: 20,
    lineHeight: 20,
    color: colors.ink,
  },
  feed: {
    flex: 1,
    fontFamily: fonts.hand,
    fontSize: 18,
    color: colors.ink,
  },
});
