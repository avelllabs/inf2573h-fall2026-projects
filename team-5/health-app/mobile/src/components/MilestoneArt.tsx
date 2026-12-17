import React, { useId, useMemo } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { EarnedMilestone } from '../lib/workout-milestones';
import { badgeArt, treasureArt } from '../lib/badge-art';

/** Approved original enamel geometry. Rendering never grants a reward. */
export function BadgeArt({ badge, size = 74, reverse = false }: { badge: EarnedMilestone; size?: number; reverse?: boolean }) {
  const id = useId();
  // SvgXml camel-cases XML attributes; set ARIA on the wrapper, not parsed XML.
  const xml = useMemo(() => badgeArt(badge, { size, locked: !badge.earnedAt, reverse, uid: id }).replace(' aria-hidden="true"', ''), [badge, size, reverse, id]);
  return <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><SvgXml xml={xml} width={size} height={size * 1.16}/></View>;
}

/** Fixed keepsake case, not a random prize or a grant action. */
export function TreasureChest({ earned, current, size = 92 }: { earned: boolean; current: boolean; size?: number }) {
  const xml = useMemo(() => treasureArt({ size, open: earned }).replace(' aria-hidden="true"', ''), [size, earned]);
  return <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ opacity: earned || current ? 1 : .6 }}><SvgXml xml={xml} width={size} height={size * .94}/></View>;
}
