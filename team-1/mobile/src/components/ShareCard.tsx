import React, { forwardRef } from 'react';
import { Platform, Share, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { BadgeIcon } from '@/components/BadgeTile';
import { Buddy } from '@/components/Buddy';
import { useFridgeLook } from '@/hooks/useFridgeLook';
import { Achievement } from '@/lib/badges';
import { notify } from '@/lib/confirm';
import { posthog } from '@/lib/posthog';
import { shareOnWeb } from '@/lib/webShare';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles } from '@/theme/theme';

// A card in the active theme's fridge colours, turned into an image for Stories, Messages and the rest.
export const ShareCard = forwardRef<View, { badge: Achievement; name: string }>(function ShareCard({ badge, name }, ref) {
  const look = useFridgeLook();
  return (
    <View ref={ref} collapsable={false} style={[styles.card, { backgroundColor: look.window }]}>
      <View style={[styles.top, { backgroundColor: look.header }]}>
        <Text style={[styles.brand, { color: look.headerText }]}>FRIDGEPAL</Text>
        <Text style={[styles.tier, { color: look.headerText }]}>{badge.tierName}</Text>
      </View>
      <View style={[styles.body, { backgroundColor: look.inner }]}>
        <BadgeIcon badge={badge} size={112} />
        <Text style={styles.badgeName}>{badge.name}</Text>
        <Text style={styles.line}>{badge.earnedLine}</Text>
        <View style={styles.footer}>
          <View style={styles.buddy}>
            <Buddy scale={0.55} stage="sprout" />
          </View>
          <Text style={styles.by}>{name} &amp; Sprout</Text>
        </View>
      </View>
      <View style={[styles.foot, { backgroundColor: look.foot }]}>
        <Text style={[styles.url, { color: look.footText }]}>fridgepal.expo.app</Text>
      </View>
    </View>
  );
});

export async function shareBadge(view: View | null, badge: Achievement): Promise<void> {
  const message = `I earned ${badge.name} (${badge.tierName.toLowerCase()}) on FridgePal: ${badge.earnedLine}. fridgepal.expo.app`;
  let url: string | undefined;
  try {
    if (view) url = await captureRef(view, { format: 'png', quality: 1, ...(Platform.OS === 'web' ? { result: 'data-uri' as const } : {}) });
  } catch {
    // Without an image, the text still shares.
  }
  if (Platform.OS === 'web') {
    const { shared, note } = await shareOnWeb(message, url).catch(() => ({ shared: false, note: 'Sharing isn’t available in this browser.' }));
    if (note) notify('Share badge', note);
    posthog?.capture('badge_shared', { badge: badge.id, tier: badge.tier, shared, image: Boolean(url) });
    return;
  }
  const result = await Share.share(url ? { url, message } : { message });
  posthog?.capture('badge_shared', { badge: badge.id, tier: badge.tier, shared: result.action === Share.sharedAction, image: Boolean(url) });
}

const styles = themedStyles(() => ({
  card: {
    width: 300,
    borderWidth: 3,
    borderColor: colors.ink,
    borderRadius: 18,
    overflow: 'hidden',
  },
  top: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  brand: {
    fontFamily: fonts.pixel,
    fontSize: 9,
  },
  tier: {
    fontFamily: fonts.pixel,
    fontSize: 9,
  },
  body: {
    marginHorizontal: 10,
    alignItems: 'center',
    gap: 8,
    paddingVertical: 20,
    paddingHorizontal: 12,
  },
  badgeName: {
    fontFamily: fonts.pixel,
    fontSize: 13,
    lineHeight: 19,
    color: colors.ink,
    textAlign: 'center',
    marginTop: 6,
  },
  line: {
    fontFamily: fonts.hand,
    fontSize: 24,
    color: colors.ink,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  buddy: {
    width: 36,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  by: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.inkMuted,
  },
  foot: {
    alignItems: 'center',
    paddingVertical: 8,
    marginTop: 10,
  },
  url: {
    fontFamily: fonts.hand,
    fontSize: 17,
  },
}));
