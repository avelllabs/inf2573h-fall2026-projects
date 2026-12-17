import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { MotionPressable as Pressable } from './MotionPressable';
import { localDate, parseLocalDate } from '../lib/journal-data';
import { shiftDate } from '../lib/plan-dashboard';
import { planningWeekDates } from '../lib/week-planning';
import { lightColors, useAppTheme, useThemeStyles, type AppColors } from '../theme';

export type DateRailProps = {
  date: string;
  today?: string;
  onDate: (date: string) => void;
  counts?: Record<string, number>;
  /** Only supplied when an actual training schedule establishes workout/rest days. */
  dayKinds?: Record<string, 'workout' | 'rest'>;
  itemLabel?: string;
  ready?: boolean;
  showNavigation?: boolean;
};

/** A complete local Monday–Sunday week; the selected date never implies completion. */
export function DateRail({ date, today = localDate(), onDate, counts, dayKinds, itemLabel = 'planned items', ready = true, showNavigation = true }: DateRailProps) {
  const { colors, scheme } = useAppTheme();
  const ui = useThemeStyles(createStyles);
  const [width, setWidth] = useState(0);
  const dates = planningWeekDates(date);
  const first = parseLocalDate(dates[0]);
  const last = parseLocalDate(dates[6]);
  const label = first && last ? `${first.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })} – ${last.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}` : date;
  const cellWidth = Math.max(ui.day.minWidth, (width - 24) / 7);
  return <View style={ui.root} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {showNavigation && <View style={ui.heading}>
      <Text style={[ui.range, { color: colors.muted }]}>{label}</Text>
      <View style={ui.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous week" onPress={() => onDate(shiftDate(date, -7))} style={ui.arrow}><Chevron color={colors.muted} back /></Pressable>
        {!dates.includes(today) && <Pressable accessibilityRole="button" accessibilityLabel="Return to today" onPress={() => onDate(today)} style={ui.todayButton}><Text style={[ui.todayText, { color: colors.accent }]}>Today</Text></Pressable>}
        <Pressable accessibilityRole="button" accessibilityLabel="Next week" onPress={() => onDate(shiftDate(date, 7))} style={ui.arrow}><Chevron color={colors.muted} /></Pressable>
      </View>
    </View>}
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={ui.days}>
      {dates.map(value => {
        const day = parseLocalDate(value)!;
        const selected = date === value;
        const count = ready ? counts?.[value] : undefined;
        const hasItems = count !== undefined && count > 0;
        const kind = ready ? dayKinds?.[value] : undefined;
        const foreground = selected ? colors.onAccentContainer : colors.ink;
        const dotColor = kind === 'workout' ? (selected ? colors.onAccentContainer : colors.accent) : kind === 'rest' ? (selected ? lightColors.success : colors.success) : hasItems ? foreground : 'transparent';
        return <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected }}
          accessibilityLabel={`${day.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })}${value === today ? ', today' : ''}${kind ? `, ${kind === 'workout' ? 'workout day' : 'rest day'}` : ''}${count !== undefined ? `, ${count} ${itemLabel}` : ''}`}
          onPress={() => onDate(value)} style={[ui.day, { width: cellWidth }, selected && { backgroundColor: colors.accentContainer, shadowColor: colors.shadow, shadowOpacity: scheme === 'dark' ? 0.22 : 0.1, shadowOffset: { width: 0, height: 4 }, shadowRadius: 9, elevation: 2 }]}>
          <Text style={[ui.weekday, { color: selected ? foreground : colors.muted }]}>{day.toLocaleDateString('en-CA', { weekday: 'short' })}</Text>
          <Text style={[ui.number, { color: foreground }]}>{day.getDate()}</Text>
          <View style={[ui.dot, { backgroundColor: dotColor }, kind === 'rest' && { width: 8, height: 4, borderRadius: 2 }]} />
        </Pressable>;
      })}
    </ScrollView>
  </View>;
}

function Chevron({ color, back = false }: { color: string; back?: boolean }) {
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Svg width={18} height={18} viewBox="0 0 24 24" fill="none" focusable={false}><Path d={back ? 'M14 6l-6 6 6 6' : 'M10 6l6 6-6 6'} stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" /></Svg></View>;
}
const createStyles = (_colors: AppColors, target: number) => StyleSheet.create({
  root: { gap: 2 }, heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 8 },
  range: { fontSize: 13, lineHeight: 19, flexShrink: 1 }, controls: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto' },
  arrow: { minWidth: target, minHeight: target, justifyContent: 'center', alignItems: 'center' }, todayButton: { minHeight: target, minWidth: target, paddingHorizontal: 8, justifyContent: 'center' }, todayText: { fontSize: 13, lineHeight: 19 },
  days: { flexDirection: 'row', gap: 4, paddingVertical: 8 }, day: { minWidth: target, minHeight: 74, paddingVertical: 9, gap: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  weekday: { fontSize: 12, lineHeight: 17, fontWeight: '400' }, number: { fontSize: 22, lineHeight: 27, fontWeight: '400', fontVariant: ['tabular-nums'] }, dot: { width: 5, height: 5, borderRadius: 3 },
});
