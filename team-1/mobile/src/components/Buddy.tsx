import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { SproutBean, type SproutColors } from '@/components/ThemeIcons';
import { BuddyStage } from '@/lib/gamification';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { activeTheme, themedStyles, useTheme, type ThemeId } from '@/theme/theme';

// Play Mode draws Sprout as a round bean; the other themes keep the square Sprout below.
export const PLAY_SPROUT: SproutColors = { body: '#5CC46B', ink: '#1A1446', face: '#1A1446', leaf: '#5CC46B' };

// Sprout, the fridge buddy. Leaves grow with each stage; `bob` makes it idle-bounce. The home screen's
// profile icon and the profile page both use this, so Sprout looks the same in both places.
export function Buddy({ scale = 1, stage = 'sprout', bob = false, asleep = false }: { scale?: number; stage?: BuddyStage; bob?: boolean; asleep?: boolean }) {
  const lift = useSharedValue(0);

  useEffect(() => {
    if (!bob) return;
    lift.value = withRepeat(withSequence(withTiming(-4, { duration: 550 }), withTiming(0, { duration: 550 })), -1);
  }, [bob, lift]);

  const bobStyle = useAnimatedStyle(() => ({ transform: [{ translateY: lift.value }, { scale }] }));
  const themeId: ThemeId = useTheme().id;

  if (themeId === 'play') {
    return (
      <Animated.View style={[styles.wrap, bobStyle]} accessibilityLabel={`Sprout, ${stage} stage`}>
        <SproutBean size={64} colors={PLAY_SPROUT} stage={stage} asleep={asleep} />
        {asleep ? <Text style={styles.zzz}>Z<Text style={styles.zzzSmall}>z</Text></Text> : null}
      </Animated.View>
    );
  }

  return (
    <Animated.View style={[styles.wrap, bobStyle]} accessibilityLabel={`Sprout, ${stage} stage`}>
      {/* The stem sits right on the head (not pinned to the top), so it never floats above a smaller body. */}
      <View style={styles.stem}>
        <View style={styles.antenna} />
        {stage !== 'seed' ? <View style={[styles.leaf, styles.leafRight]} /> : null}
        {stage === 'leafy' || stage === 'bloom' ? <View style={[styles.leaf, styles.leafLeft]} /> : null}
        {stage === 'bloom' ? <View style={styles.flower} /> : null}
      </View>
      <View style={[styles.body, stage === 'seed' && styles.seedBody]}>
        <View style={styles.eyes}>
          <View style={[styles.eye, asleep && styles.eyeAsleep]} />
          <View style={[styles.eye, asleep && styles.eyeAsleep]} />
        </View>
        <View style={styles.cheeks}>
          <View style={styles.cheek} />
          <View style={styles.mouth} />
          <View style={styles.cheek} />
        </View>
      </View>
      <View style={styles.legs}>
        <View style={styles.leg} />
        <View style={styles.leg} />
      </View>
      {asleep ? <Text style={styles.zzz}>Z<Text style={styles.zzzSmall}>z</Text></Text> : null}
    </Animated.View>
  );
}

// In both Paper themes Sprout is green with darker green leaves (their theme "green" is red or blue), and
// keeps square corners to match the print look. Paper Dark adds white outlines and a dark face.
const SPROUT_GREEN = '#5CC46B';
const SPROUT_LEAF = '#2E8B47';
const SPROUT_LEAF_DARK = '#1F6B35';
const styles = themedStyles(() => {
  const id = activeTheme().id;
  const paper = id === 'paper' || id === 'paperDark';
  const body = paper ? SPROUT_GREEN : null;
  const face = id === 'paperDark' ? '#141414' : colors.ink;
  return {
  wrap: {
    width: 64,
    height: 70,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  stem: {
    width: 64,
    height: 14,
    alignItems: 'center',
    marginBottom: -1,
  },
  antenna: {
    width: 4,
    height: 14,
    backgroundColor: colors.ink,
  },
  leaf: {
    position: 'absolute',
    top: 0,
    width: 14,
    height: 9,
    backgroundColor: paper ? SPROUT_LEAF : colors.green,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  leafRight: {
    left: 33,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 8,
  },
  leafLeft: {
    right: 33,
    backgroundColor: paper ? SPROUT_LEAF_DARK : colors.mintDark,
    borderTopLeftRadius: 8,
    borderBottomRightRadius: 8,
  },
  flower: {
    position: 'absolute',
    top: -6,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.todayBadgeBg,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  body: {
    width: 50,
    height: 42,
    borderRadius: paper ? 0 : 14,
    backgroundColor: body ?? colors.mint,
    borderWidth: 2.5,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  seedBody: {
    width: 42,
    height: 36,
    backgroundColor: body ?? colors.freshBadgeBg,
  },
  eyes: {
    flexDirection: 'row',
    gap: 10,
  },
  eye: {
    width: 5,
    height: 5,
    backgroundColor: face,
  },
  eyeAsleep: {
    width: 6,
    height: 2,
    marginTop: 2,
  },
  zzz: { position: 'absolute', right: -6, top: 4, fontFamily: fonts.pixel, fontSize: 8, color: colors.inkMuted },
  zzzSmall: { fontSize: 6 },
  cheeks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cheek: {
    width: 5,
    height: 3,
    backgroundColor: colors.todayBadgeBg,
  },
  mouth: {
    width: 12,
    height: 4,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    backgroundColor: face,
  },
  legs: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 2,
  },
  leg: {
    width: 4,
    height: 7,
    backgroundColor: colors.ink,
  },
  };
});
