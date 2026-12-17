import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PixelFoodArt } from '@/components/PixelFoodArt';
import { Tappable } from '@/components/Tappable';
import { Card, Chip, Pips, PixelButton, ProgressBar, ScreenHeader } from '@/components/ui';
import {
  bossTip,
  DAILY_QUEST_TARGET,
  dayKey,
  matchQuests,
  QUEST_BONUS_XP,
  rescueXp,
  startOfToday,
  startOfWeek,
} from '@/lib/gamification';
import { sortedByUrgency, useFridgeStore } from '@/store/fridgeStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { daysUntil } from '@/types/fridge';

export default function QuestsScreen() {
  const router = useRouter();
  const items = useFridgeStore((s) => s.items);
  const log = useFridgeStore((s) => s.log);
  const questCompletions = useFridgeStore((s) => s.questCompletions);
  const shoppingCount = useFridgeStore((s) => s.shopping.filter((i) => !i.checked).length);

  const matches = useMemo(() => matchQuests(items), [items]);
  const boss = sortedByUrgency(items)[0];
  const today = startOfToday();
  const dailyDone = log.filter((l) => l.outcome === 'used' && new Date(l.decidedDate) >= today && (l.xp ?? 0) >= 15).length;
  const doneToday = new Set(questCompletions.filter((q) => q.completedOn === dayKey(new Date())).map((q) => q.questId));

  const weekStart = startOfWeek();
  const tossedThisWeek = log.filter((l) => l.outcome === 'tossed' && new Date(l.decidedDate) >= weekStart).length;
  const daysLeft = 7 - ((new Date().getDay() + 6) % 7) - 1;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ScreenHeader
          eyebrow="USE IT UP"
          title="RESCUE QUESTS"
          right={
            <PixelButton
              label={shoppingCount > 0 ? `LIST · ${shoppingCount}` : 'SHOPPING LIST'}
              tone="plain"
              small
              onPress={() => router.push('/shopping')}
            />
          }
        />

        {boss ? (
          <Tappable
            style={styles.boss}
            onPress={() => router.push({ pathname: '/item/[id]', params: { id: boss.id } })}
            accessibilityRole="button"
            accessibilityLabel={`Boss item: ${boss.name}`}
          >
            <View style={styles.bossArt}>
              <PixelFoodArt category={boss.category} name={boss.name} size={46} />
            </View>
            <View style={styles.bossText}>
              <Text style={styles.eyebrowInk}>
                BOSS ITEM · {daysUntil(boss.expiryDate) <= 0 ? 'TODAY' : `${daysUntil(boss.expiryDate)} DAY${daysUntil(boss.expiryDate) === 1 ? '' : 'S'}`}
              </Text>
              <Text style={styles.bossName}>{boss.name}</Text>
              <Text style={styles.bossTip}>{bossTip(boss)}</Text>
            </View>
            <View style={styles.xpChip}>
              <Text style={styles.xpChipText}>+{rescueXp(daysUntil(boss.expiryDate))} XP</Text>
            </View>
          </Tappable>
        ) : null}

        <Card shadow="mint" style={styles.daily}>
          <Text style={[styles.eyebrowInk, styles.flex]}>
            DAILY · RESCUE {DAILY_QUEST_TARGET} DUE WITHIN A DAY
          </Text>
          <Pips total={DAILY_QUEST_TARGET} done={Math.min(dailyDone, DAILY_QUEST_TARGET)} />
        </Card>

        {matches.length === 0 ? (
          <Card shadow="none" dashed style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              Add a few more foods and Sprout will find recipes that use up what&rsquo;s about to expire.
            </Text>
          </Card>
        ) : (
          matches.map((m) => {
            const completed = doneToday.has(m.quest.id);
            return (
              <View key={m.quest.id} style={[styles.quest, { backgroundColor: m.quest.tone }]}>
                <View style={styles.questTop}>
                  <Chip label={`USES ${m.items.length} · ${m.atRiskCount} AT RISK`} />
                  <Text style={styles.questXp}>+{QUEST_BONUS_XP} XP BONUS</Text>
                </View>
                <View style={styles.questMiddle}>
                  <View style={styles.sprites}>
                    {m.items.map((item, i) => (
                      <View key={item.id} style={[styles.sprite, { marginLeft: i === 0 ? 0 : -10, zIndex: 10 - i }]}>
                        <PixelFoodArt category={item.category} name={item.name} size={30} />
                      </View>
                    ))}
                  </View>
                  <View style={styles.questText}>
                    <Text style={styles.questTitle}>{m.quest.title}</Text>
                    <Text style={styles.questMeta}>
                      {m.quest.minutes} min · {m.quest.difficulty}
                    </Text>
                  </View>
                </View>
                {m.missing.length > 0 ? <Text style={styles.missing}>Also needs: {m.missing.join(', ').toLowerCase()}</Text> : null}
                <PixelButton
                  label={completed ? 'DONE TODAY · COOK AGAIN →' : 'START QUEST →'}
                  tone="plain"
                  small
                  onPress={() => router.push({ pathname: '/quest/[id]', params: { id: m.quest.id } })}
                />
              </View>
            );
          })
        )}

        <Card tone={colors.sky} shadow="none" style={styles.weekly}>
          <View style={styles.weeklyRow}>
            <Text style={styles.eyebrowInk}>WEEKLY · ZERO-WASTE WEEK</Text>
            <Text style={styles.eyebrowInk}>{daysLeft} DAY{daysLeft === 1 ? '' : 'S'} LEFT</Text>
          </View>
          <Text style={styles.weeklyBody}>
            {tossedThisWeek === 0
              ? 'Nothing tossed so far. Keep it at zero for a badge.'
              : `${tossedThisWeek} tossed this week. Next week is a fresh start.`}
          </Text>
          <ProgressBar value={tossedThisWeek === 0 ? (7 - daysLeft) / 7 : 0} fill={colors.green} height={12} />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    padding: 17,
    paddingBottom: 40,
    gap: 14,
  },
  flex: {
    flex: 1,
  },
  eyebrowInk: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  boss: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    backgroundColor: colors.todayBadgeBg,
    borderWidth: 3,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 4, height: 5 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  bossArt: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paper,
    borderWidth: 3,
    borderColor: colors.ink,
  },
  bossText: {
    flex: 1,
    gap: 3,
  },
  bossName: {
    fontFamily: fonts.hand,
    fontSize: 22,
    lineHeight: 20,
    color: colors.ink,
  },
  bossTip: {
    fontFamily: fonts.hand,
    fontSize: 17,
    lineHeight: 16,
    color: colors.ink,
  },
  xpChip: {
    paddingHorizontal: 6,
    paddingVertical: 5,
    backgroundColor: colors.yellow,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  xpChipText: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  daily: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  emptyCard: {
    padding: 16,
  },
  emptyText: {
    fontFamily: fonts.hand,
    fontSize: 20,
    color: colors.ink,
    textAlign: 'center',
  },
  quest: {
    gap: 10,
    padding: 14,
    borderWidth: 3,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 4, height: 5 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  questTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  questXp: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  questMiddle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sprites: {
    flexDirection: 'row',
  },
  sprite: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  questText: {
    flex: 1,
    gap: 2,
  },
  questTitle: {
    fontFamily: fonts.pixel,
    fontSize: 10,
    lineHeight: 15,
    color: colors.ink,
  },
  questMeta: {
    fontFamily: fonts.hand,
    fontSize: 18,
    color: colors.ink,
  },
  missing: {
    fontFamily: fonts.hand,
    fontSize: 16,
    color: colors.ink,
  },
  weekly: {
    gap: 8,
  },
  weeklyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  weeklyBody: {
    fontFamily: fonts.hand,
    fontSize: 18,
    color: colors.ink,
  },
});
