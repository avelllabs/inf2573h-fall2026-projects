import { useRouter } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleProp, Text, View, ViewStyle } from 'react-native';

import { Tappable } from '@/components/Tappable';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { activeTheme, themedConst, themedStyles } from '@/theme/theme';

export function ScreenHeader({
  eyebrow,
  title,
  back = false,
  right,
}: {
  eyebrow?: string;
  title: string;
  back?: boolean;
  right?: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <View style={styles.header}>
      {back ? (
        <Tappable
          style={styles.iconButton}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Text style={styles.iconButtonText}>‹</Text>
        </Tappable>
      ) : null}
      <View style={styles.headerText}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

type ButtonTone = 'go' | 'plain' | 'danger' | 'reward' | 'ink';

// Button fills per theme. Pixel keeps its arcade colours; Paper prints in black with one red (blue in
// the dark) accent; Play uses big coral and green buttons.
const BUTTON_TONES: Record<ButtonTone, { bg: string; fg: string }> = themedConst(() => {
  const id = activeTheme().id;
  if (id === 'paper' || id === 'paperDark') {
    return {
      go: { bg: colors.ink, fg: colors.background },
      plain: { bg: colors.white, fg: colors.ink },
      danger: { bg: colors.white, fg: colors.red },
      reward: { bg: colors.ink, fg: colors.background },
      ink: { bg: colors.ink, fg: colors.background },
    };
  }
  if (id === 'play') {
    return {
      go: { bg: colors.green, fg: colors.ink },
      plain: { bg: colors.white, fg: colors.ink },
      danger: { bg: colors.todayBadgeBg, fg: colors.ink },
      reward: { bg: colors.red, fg: '#FFFFFF' },
      ink: { bg: colors.ink, fg: colors.yellow },
    };
  }
  return {
    go: { bg: colors.green, fg: colors.ink },
    plain: { bg: colors.white, fg: colors.ink },
    danger: { bg: colors.todayBadgeBg, fg: colors.ink },
    reward: { bg: colors.yellow, fg: colors.ink },
    ink: { bg: colors.ink, fg: colors.yellow },
  };
});

export function PixelButton({
  label,
  onPress,
  tone = 'go',
  disabled,
  loading,
  small,
  style,
}: {
  label: string;
  onPress?: () => void;
  tone?: ButtonTone;
  disabled?: boolean;
  loading?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = BUTTON_TONES[tone];
  return (
    <Tappable
      style={[small ? styles.buttonSmall : styles.button, { backgroundColor: t.bg, opacity: disabled ? 0.5 : 1 }, style]}
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
    >
      {loading ? (
        <ActivityIndicator color={t.fg} />
      ) : (
        <Text style={[small ? styles.buttonLabelSmall : styles.buttonLabel, { color: t.fg }]}>{label}</Text>
      )}
    </Tappable>
  );
}

export function Card({
  children,
  tone = colors.white,
  shadow = 'hard',
  dashed,
  style,
}: {
  children: React.ReactNode;
  tone?: string;
  shadow?: 'hard' | 'mint' | 'none';
  dashed?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: tone, borderStyle: dashed ? 'dashed' : 'solid' },
        shadow === 'hard' && styles.hardShadow,
        shadow === 'mint' && styles.mintShadow,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function ProgressBar({ value, fill = colors.green, height = 14 }: { value: number; fill?: string; height?: number }) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      style={[styles.bar, { height }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
    >
      <View style={[styles.barFill, { width: `${pct * 100}%`, backgroundColor: fill }]} />
    </View>
  );
}

export function Pips({ total, done }: { total: number; done: number }) {
  return (
    <View style={styles.pips} accessibilityLabel={`${done} of ${total} done`}>
      {Array.from({ length: total }).map((_, i) => (
        <View key={i} style={[styles.pip, { backgroundColor: i < done ? colors.green : colors.paper }]} />
      ))}
    </View>
  );
}

export function Chip({ label, tone = colors.white, dashed }: { label: string; tone?: string; dashed?: boolean }) {
  return (
    <View style={[styles.chip, { backgroundColor: tone, borderStyle: dashed ? 'dashed' : 'solid' }]}>
      <Text style={styles.chipText}>{label}</Text>
    </View>
  );
}

export function SectionLabel({ children }: { children: string }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

export function Toggle({
  value,
  onValueChange,
  label,
  sub,
  disabled,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  label: string;
  sub?: string;
  disabled?: boolean;
}) {
  return (
    <Tappable
      style={[styles.toggleRow, disabled && { opacity: 0.5 }]}
      onPress={() => onValueChange(!value)}
      disabled={disabled}
      scaleTo={0.99}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
    >
      <View style={styles.toggleText}>
        <Text style={styles.toggleLabel}>{label}</Text>
        {sub ? <Text style={styles.toggleSub}>{sub}</Text> : null}
      </View>
      <View style={[styles.track, { backgroundColor: value ? colors.green : colors.shelf }]}>
        <View style={[styles.knob, { left: value ? 24 : 2 }]} />
      </View>
    </Tappable>
  );
}

const styles = themedStyles(() => ({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
  },
  headerText: {
    flex: 1,
    gap: 6,
  },
  eyebrow: {
    textTransform: 'uppercase',
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.inkMuted,
  },
  title: {
    textTransform: 'uppercase',
    fontFamily: fonts.pixel,
    fontSize: 16,
    lineHeight: 22,
    color: colors.ink,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  iconButtonText: {
    fontSize: 28,
    lineHeight: 30,
    fontWeight: '700',
    color: colors.ink,
  },
  button: {
    minHeight: 54,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  buttonSmall: {
    minHeight: 44,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  buttonLabel: {
    textTransform: 'uppercase',
    fontFamily: fonts.pixel,
    fontSize: 9,
    textAlign: 'center',
  },
  buttonLabelSmall: {
    textTransform: 'uppercase',
    fontFamily: fonts.pixel,
    fontSize: 7,
    textAlign: 'center',
  },
  card: {
    borderWidth: 2,
    borderColor: colors.ink,
    padding: 12,
  },
  hardShadow: {
    shadowColor: colors.ink,
    shadowOffset: { width: 3, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  mintShadow: {
    shadowColor: colors.mintDark,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  bar: {
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.paper,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
  },
  pips: {
    flexDirection: 'row',
    gap: 4,
  },
  pip: {
    width: 14,
    height: 14,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  chip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  chipText: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.ink,
  },
  sectionLabel: {
    textTransform: 'uppercase',
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.inkMuted,
  },
  toggleRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  toggleText: {
    flex: 1,
  },
  toggleLabel: {
    fontFamily: fonts.hand,
    fontSize: 20,
    lineHeight: 20,
    color: colors.ink,
  },
  toggleSub: {
    fontFamily: fonts.hand,
    fontSize: 16,
    lineHeight: 16,
    color: colors.inkMuted,
  },
  track: {
    width: 48,
    height: 26,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  knob: {
    position: 'absolute',
    top: 2,
    width: 18,
    height: 18,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
}));
