import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Path, Rect, Circle } from 'react-native-svg';

import { BottomSheet } from '@/components/BottomSheet';
import { Tappable } from '@/components/Tappable';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles } from '@/theme/theme';

export function AddFoodSheet({
  visible,
  onClose,
  onManual,
  onScan,
}: {
  visible: boolean;
  onClose: () => void;
  onManual: () => void;
  onScan: () => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} closeLabel="Close add food">
      {(dismiss) => (
        <View style={styles.sheet}>
          <View style={styles.heading}>
            <Text style={styles.title} accessibilityRole="header">
              ADD FOOD
            </Text>
            <Tappable
              onPress={onClose}
              style={styles.close}
              accessibilityRole="button"
              accessibilityLabel="Close add food"
            >
              <Text style={styles.closeText}>×</Text>
            </Tappable>
          </View>
          <Tappable
            style={[styles.option, { backgroundColor: colors.mint }]}
            onPress={() => dismiss(onManual)}
            accessibilityRole="button"
            accessibilityLabel="Add manually"
          >
            <Svg width={28} height={28} viewBox="0 0 28 28">
              <Path
                d="M5 19 18 6l4 4L9 23H5v-4Zm11-11 4 4"
                fill="none"
                stroke={colors.ink}
                strokeWidth={2.5}
              />
            </Svg>
            <Text style={styles.optionText}>Add manually</Text>
            <Text style={styles.arrow}>›</Text>
          </Tappable>
          <Tappable
            style={[styles.option, { backgroundColor: colors.sky }]}
            onPress={() => dismiss(onScan)}
            accessibilityRole="button"
            accessibilityLabel="Scan groceries: a receipt or a photo of your haul"
          >
            <Svg width={28} height={28} viewBox="0 0 28 28">
              <Path
                d="M9 8l2-3h6l2 3"
                fill="none"
                stroke={colors.ink}
                strokeWidth={2.5}
              />
              <Rect
                x={3}
                y={8}
                width={22}
                height={16}
                rx={2}
                fill="none"
                stroke={colors.ink}
                strokeWidth={2.5}
              />
              <Circle
                cx={14}
                cy={16}
                r={5}
                fill="none"
                stroke={colors.ink}
                strokeWidth={2.5}
              />
            </Svg>
            <View style={styles.optionLabel}>
              <Text style={styles.optionText}>Scan groceries</Text>
              <Text style={styles.optionSub}>A receipt or a photo of your haul</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </Tappable>
        </View>
      )}
    </BottomSheet>
  );
}

const styles = themedStyles(() => ({
  sheet: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    gap: 14,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontFamily: fonts.pixel, fontSize: 14, color: colors.ink },
  close: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeText: { fontSize: 28, color: colors.ink },
  option: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  optionText: {
    flex: 1,
    fontFamily: fonts.hand,
    fontSize: 27,
    color: colors.ink,
  },
  optionLabel: { flex: 1, gap: 2 },
  optionSub: { fontFamily: fonts.hand, fontSize: 20, color: colors.inkMuted },
  arrow: { fontSize: 28, color: colors.ink },
}));
