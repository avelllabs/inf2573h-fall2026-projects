import React from 'react';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Buddy } from '@/components/Buddy';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import { Tappable } from '@/components/Tappable';
import { PixelButton, ScreenHeader, SectionLabel } from '@/components/ui';
import { buddyStage, DOLLARS_PER_ITEM, shortDate, startOfWeek } from '@/lib/gamification';
import { useFridgeStore } from '@/store/fridgeStore';
import { RecapTheme, useSettingsStore } from '@/store/settingsStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';

const THEMES: Record<RecapTheme, { label: string; bg: string; fg: string; sub: string; rule: string; chip: string }> = {
  mint: { label: 'MINT', bg: colors.mint, fg: colors.ink, sub: '#3D5A4C', rule: colors.ink, chip: colors.paper },
  sunset: { label: 'SUNSET', bg: colors.urgentBadgeBg, fg: colors.ink, sub: '#5C3A12', rule: colors.ink, chip: colors.paper },
  night: { label: 'NIGHT', bg: colors.ink, fg: colors.background, sub: '#C9C6D3', rule: '#C9C6D3', chip: colors.yellow },
};

export default function RecapScreen() {
  const log = useFridgeStore((s) => s.log);
  const questCompletions = useFridgeStore((s) => s.questCompletions);
  const progress = useFridgeStore((s) => s.progress);
  const theme = useSettingsStore((s) => s.recapTheme);
  const setTheme = useSettingsStore((s) => s.setRecapTheme);
  const t = THEMES[theme];

  const thisWeek = startOfWeek();
  const lastWeek = new Date(thisWeek);
  lastWeek.setDate(lastWeek.getDate() - 7);
  const lastSunday = new Date(thisWeek);
  lastSunday.setDate(lastSunday.getDate() - 1);
  const inLastWeek = (iso: string) => {
    const d = new Date(iso);
    return d >= lastWeek && d < thisWeek;
  };

  const rescued = log.filter((l) => l.outcome === 'used' && inLastWeek(l.decidedDate));
  const tossed = log.filter((l) => l.outcome === 'tossed' && inLastWeek(l.decidedDate)).length;
  const meals = questCompletions.filter((q) => q.questId !== 'daily' && inLastWeek(q.createdAt)).length;
  const top = [...rescued].sort((a, b) => (b.xp ?? 0) - (a.xp ?? 0))[0];
  const level = progress?.level ?? 1;
  const range = `${shortDate(lastWeek)}–${shortDate(lastSunday)}`;

  function share() {
    Share.share({
      message:
        `My FridgeKeeper week (${range}): ${rescued.length} items rescued, about $${rescued.length * DOLLARS_PER_ITEM} kept out of the bin` +
        (meals ? `, ${meals} rescue meal${meals === 1 ? '' : 's'} cooked` : '') +
        `. Sprout is level ${level}!`,
    });
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ScreenHeader back eyebrow="YOUR WEEK, SHAREABLE" title="RECAP" />

        <View style={[styles.card, { backgroundColor: t.bg }]}>
          <Text style={[styles.small, { color: t.sub }]}>LAST WEEK · {range}</Text>
          <View style={styles.bigRow}>
            <Text style={[styles.big, { color: t.fg }]}>{rescued.length}</Text>
            <Text style={[styles.bigLabel, { color: t.fg }]}>{'ITEMS\nRESCUED'}</Text>
          </View>
          {rescued.length > 0 ? (
            <View style={styles.sprites}>
              {rescued.slice(0, 6).map((r) => (
                <PixelFoodArt key={r.id} category={r.category} name={r.name} size={34} />
              ))}
            </View>
          ) : null}
          <View style={[styles.lines, { borderTopColor: t.rule }]}>
            <Text style={[styles.line, { color: t.fg }]}>${rescued.length * DOLLARS_PER_ITEM} kept out of the bin (est.)</Text>
            <Text style={[styles.line, { color: t.fg }]}>
              {meals} rescue quest{meals === 1 ? '' : 's'} cooked · {tossed} tossed
            </Text>
            {top ? <Text style={[styles.line, { color: t.fg }]}>Top rescue: {top.name.toLowerCase()}</Text> : null}
          </View>
          <View style={[styles.chip, { backgroundColor: t.chip }]}>
            <Buddy scale={0.55} stage={buddyStage(level)} />
            <Text style={styles.chipText}>
              SPROUT IS LV {level} · {progress?.streakDays ?? 0} DAY STREAK
            </Text>
          </View>
          <Text style={[styles.small, styles.brand, { color: t.sub }]}>FRIDGEKEEPER</Text>
        </View>

        <View style={styles.section}>
          <SectionLabel>CARD STYLE</SectionLabel>
          <View style={styles.themes}>
            {(Object.keys(THEMES) as RecapTheme[]).map((key) => (
              <Tappable
                key={key}
                style={[styles.themeButton, { backgroundColor: THEMES[key].bg }, key === theme && styles.themeActive]}
                onPress={() => setTheme(key)}
                accessibilityRole="button"
                accessibilityState={{ selected: key === theme }}
              >
                <Text style={[styles.themeText, { color: key === 'night' ? colors.background : colors.ink }]}>{THEMES[key].label}</Text>
              </Tappable>
            ))}
          </View>
        </View>

        <PixelButton label="SHARE MY WEEK" onPress={share} />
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
    padding: 20,
    gap: 16,
  },
  card: {
    gap: 14,
    padding: 20,
    borderWidth: 3,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 6, height: 7 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  small: {
    fontFamily: fonts.pixel,
    fontSize: 7,
  },
  brand: {
    textAlign: 'right',
  },
  bigRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
  },
  big: {
    fontFamily: fonts.pixel,
    fontSize: 44,
    lineHeight: 48,
  },
  bigLabel: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    lineHeight: 14,
    paddingBottom: 4,
  },
  sprites: {
    flexDirection: 'row',
    gap: 6,
  },
  lines: {
    gap: 6,
    paddingTop: 12,
    borderTopWidth: 2,
    borderStyle: 'dashed',
  },
  line: {
    fontFamily: fonts.hand,
    fontSize: 20,
    lineHeight: 20,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 10,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  chipText: {
    flex: 1,
    fontFamily: fonts.pixel,
    fontSize: 7,
    lineHeight: 11,
    color: colors.ink,
  },
  section: {
    gap: 8,
  },
  themes: {
    flexDirection: 'row',
    gap: 8,
  },
  themeButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.ink,
  },
  themeActive: {
    borderWidth: 3,
    shadowColor: colors.ink,
    shadowOffset: { width: 2, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  themeText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
  },
});
