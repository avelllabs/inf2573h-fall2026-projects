import React from 'react';
import { Text, View } from 'react-native';

import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles } from '@/theme/theme';

// A small pixel label, like the day badge on a fridge item.
export function Tag({ label, tone = colors.paper }: { label: string; tone?: string }) {
  return (
    <View style={[styles.tag, { backgroundColor: tone }]}>
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = themedStyles(() => ({
  tag: { borderWidth: 2, borderColor: colors.ink, paddingHorizontal: 5, paddingTop: 4, paddingBottom: 3, alignSelf: 'flex-start' },
  text: { fontFamily: fonts.pixel, fontSize: 7, color: colors.ink, letterSpacing: 0.5 },
}));
