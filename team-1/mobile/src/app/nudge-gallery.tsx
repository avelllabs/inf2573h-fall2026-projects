import { useRouter, type Href } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { NudgeBanner } from '@/components/nudge/NudgeBanner';
import { Tappable } from '@/components/Tappable';
import { PixelButton, ScreenHeader, SectionLabel } from '@/components/ui';
import { BeforeYouShopWidget, CalmWidget, CookTonightWidget, PastDateWidget, ShoppingModeWidget, ThisWeekWidget, UseTodayWidget } from '@/components/widgets/Widgets';
import { resolveNudgeAction } from '@/lib/nudgeActions';
import { sampleFridge, sampleNudges } from '@/lib/nudgeSamples';
import { SHOPPING_MODE_OFF, startShoppingMode, type ShoppingModeState } from '@/lib/shoppingMode';
import { buildWidgetModels } from '@/lib/widgetData';
import { useBannerStore } from '@/store/bannerStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles, useTheme } from '@/theme/theme';

// Design review screen: every nudge banner and home-screen widget, from sample data or your own fridge.
// Reached from Settings in development builds.
export default function NudgeGalleryScreen() {
  useTheme();
  const router = useRouter();
  const mine = useFridgeStore((s) => s.items);
  const [source, setSource] = useState<'sample' | 'mine'>('sample');
  const [shopping, setShopping] = useState<ShoppingModeState>(SHOPPING_MODE_OFF); // local to this screen
  const [note, setNote] = useState<string | null>(null);
  const [popup, setPopup] = useState(0);

  // A fresh "now" whenever the switch changes, so a switch turned on just now counts as on.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => new Date(), [shopping]);
  const items = useMemo(() => (source === 'sample' ? sampleFridge(now) : mine), [source, mine, now]);
  const models = useMemo(() => buildWidgetModels(items, now, shopping), [items, now, shopping]);
  const nudges = useMemo(() => sampleNudges(), []);

  function onAction(label: string, run: () => void) {
    setNote(`Pressed "${label}".`);
    run();
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ScreenHeader back eyebrow="Design review" title="Nudge gallery" />

        <View style={styles.seg} accessibilityRole="tablist">
          {(['sample', 'mine'] as const).map((s) => (
            <Tappable key={s} style={[styles.segItem, source === s && styles.segOn]} onPress={() => setSource(s)} accessibilityRole="tab" accessibilityState={{ selected: source === s }}>
              <Text style={[styles.segText, source === s && { color: colors.ink }]}>{s === 'sample' ? 'SAMPLE FRIDGE' : 'MY FRIDGE'}</Text>
            </Tappable>
          ))}
        </View>
        <Text style={styles.help}>
          {source === 'sample' ? 'Made-up food, dated from today.' : `Widgets use your ${mine.length} real items. Banners always use examples.`}
        </Text>

        <PixelButton
          label="TRY THE POP-UP BANNER"
          small
          tone="plain"
          onPress={() => {
            useBannerStore.getState().show(nudges[popup % nudges.length].spec);
            setPopup(popup + 1);
          }}
        />
        <Text style={styles.help}>This is what appears at the top of the app when a nudge arrives while it is open. Each press shows the next one.</Text>

        <SectionLabel>Home-screen widgets</SectionLabel>
        <Text style={styles.help}>Tapping a widget opens the app, so none have buttons. The Shopping mode switch is the one control.</Text>
        <View style={styles.wall}>
          <View style={styles.row}>
            {models.use ? <UseTodayWidget model={models.use} /> : <CalmWidget model={models.calm} />}
            <ShoppingModeWidget model={models.toggle} onToggle={(on) => setShopping(on ? startShoppingMode() : SHOPPING_MODE_OFF)} />
          </View>
          {models.cook ? <CookTonightWidget model={models.cook} /> : null}
          <ThisWeekWidget model={models.week} />
          {models.past ? <PastDateWidget model={models.past} /> : null}
          <BeforeYouShopWidget model={models.shop} />
          {models.use ? <Text style={styles.wallNote}>Shown in place of Use today when nothing is due:</Text> : null}
          {models.use ? <CalmWidget model={models.calm} /> : null}
        </View>

        <SectionLabel>Notification banners</SectionLabel>
        <Text style={styles.help}>The in-app version. The phone notification carries the same words.</Text>
        {nudges.map(({ n, title, trigger, spec }) => (
          <View key={n} style={styles.item}>
            <Text style={styles.itemTitle}>{n} · {title}</Text>
            <Text style={styles.help}>{trigger}</Text>
            <NudgeBanner
              spec={spec}
              onPress={() => onAction('card', () => router.push('/' as Href))}
              onAction={(id) => {
                const result = resolveNudgeAction(id, spec);
                onAction(id, () => {
                  if (result.type === 'shopping_mode') setShopping(startShoppingMode());
                  else if (result.type === 'route') router.push(result.href as Href);
                });
              }}
            />
          </View>
        ))}
        {note ? <Text style={styles.note}>{note}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: 17, gap: 12, paddingBottom: 48 },
  help: { fontFamily: fonts.hand, fontSize: 18, lineHeight: 19, color: colors.inkMuted },
  seg: { flexDirection: 'row', gap: 3, padding: 3, backgroundColor: colors.shelf, borderWidth: 2, borderColor: colors.ink, borderRadius: 10 },
  segItem: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 7 },
  segOn: { backgroundColor: colors.white, borderWidth: 2, borderColor: colors.ink },
  segText: { fontFamily: fonts.pixel, fontSize: 8, color: colors.inkMuted },
  wall: { backgroundColor: '#9FCFC4', borderRadius: 16, padding: 16, gap: 14, alignItems: 'flex-start' },
  row: { flexDirection: 'row', gap: 22 },
  wallNote: { fontFamily: fonts.hand, fontSize: 18, color: colors.ink },
  item: { gap: 6 },
  itemTitle: { fontFamily: fonts.pixel, fontSize: 9, color: colors.ink },
  note: { fontFamily: fonts.hand, fontSize: 19, color: colors.inkMuted },
}));
