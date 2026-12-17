import React from 'react';
import { Text, View } from 'react-native';

import { PixelFoodArt } from '@/components/PixelFoodArt';
import { Achievement, TIER_COLORS } from '@/lib/badges';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles } from '@/theme/theme';

// A badge: the food sprite in a ring coloured by tier (bronze, silver, gold), greyed out until earned,
// with pips showing how many tiers are done.
export function BadgeIcon({ badge, size = 64 }: { badge: Achievement; size?: number }) {
  const earned = badge.tier > 0;
  const ring = badge.tierCount === 1 ? (earned ? TIER_COLORS[3] : TIER_COLORS[0]) : TIER_COLORS[badge.tier];
  return (
    <View
      style={[
        styles.ring,
        { width: size, height: size, borderColor: ring, backgroundColor: earned ? badge.tone : colors.paper },
        !earned && styles.lockedRing,
      ]}
    >
      <View style={!earned && styles.locked}>
        <PixelFoodArt category={badge.iconCategory} name={badge.iconName} size={size * 0.58} />
      </View>
    </View>
  );
}

export function TierPips({ badge }: { badge: Achievement }) {
  if (badge.tierCount === 1) return null;
  return (
    <View style={styles.pips}>
      {Array.from({ length: badge.tierCount }, (_, i) => (
        <View key={i} style={[styles.pip, { backgroundColor: i < badge.tier ? TIER_COLORS[i + 1] : colors.paper }]} />
      ))}
    </View>
  );
}

export function BadgeTile({ badge }: { badge: Achievement }) {
  const pct = badge.next ? Math.min(1, badge.value / badge.next) : 1;
  return (
    <View style={styles.tile}>
      <BadgeIcon badge={badge} />
      <TierPips badge={badge} />
      <Text style={styles.name} numberOfLines={2}>
        {badge.name}
      </Text>
      {badge.available ? (
        <View style={styles.track} accessibilityElementsHidden>
          <View style={[styles.fill, { width: `${Math.round(pct * 100)}%` }]} />
        </View>
      ) : (
        <Text style={styles.season}>{badge.seasonNote}</Text>
      )}
      <Text style={styles.count}>{badge.next ? `${Math.min(badge.value, badge.next)}/${badge.next}` : badge.tierName}</Text>
    </View>
  );
}

const styles = themedStyles(() => ({
  ring: {
    borderWidth: 4,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedRing: {
    borderStyle: 'dashed',
  },
  locked: {
    opacity: 0.3,
  },
  pips: {
    flexDirection: 'row',
    gap: 3,
  },
  pip: {
    width: 10,
    height: 6,
    borderWidth: 1.5,
    borderColor: colors.ink,
  },
  tile: {
    alignItems: 'center',
    gap: 5,
  },
  name: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    lineHeight: 11,
    color: colors.ink,
    textAlign: 'center',
    minHeight: 22,
  },
  track: {
    alignSelf: 'stretch',
    height: 6,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.white,
  },
  fill: {
    height: '100%',
    backgroundColor: colors.green,
  },
  season: {
    fontFamily: fonts.hand,
    fontSize: 15,
    color: colors.inkMuted,
  },
  count: {
    fontFamily: fonts.hand,
    fontSize: 16,
    color: colors.inkMuted,
  },
}));
