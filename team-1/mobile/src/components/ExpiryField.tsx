import React, { useState } from 'react';
import { Text, View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { Tappable } from '@/components/Tappable';
import { PixelButton, SectionLabel } from '@/components/ui';
import {
  calendarDays,
  dateAfterDays,
  expiryLabel,
  sameCalendarDay,
} from '@/lib/expiry';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles } from '@/theme/theme';

export function ExpiryField({
  value,
  onChange,
  disabled = false,
  compact = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [month, setMonth] = useState(() => new Date(value));
  function choose(iso: string) {
    setDraft(iso);
    setMonth(new Date(iso));
  }
  const year = month.getFullYear(),
    monthIndex = month.getMonth();
  return (
    <View style={styles.field}>
      {!compact ? <SectionLabel>Good until · estimate</SectionLabel> : null}
      <Tappable
        disabled={disabled}
        onPress={() => {
          choose(value);
          setOpen(true);
        }}
        style={styles.date}
        accessibilityRole="button"
        accessibilityLabel={`Good until ${expiryLabel(value, true)}. Choose date`}
      >
        <Text style={styles.body}>{expiryLabel(value, true)}</Text>
        <Text style={styles.calendar}>▦</Text>
      </Tappable>
      {!compact ? (
        <View style={styles.pills}>
          {[5, 10, 15].map((days) => (
            <Tappable
              key={days}
              disabled={disabled}
              onPress={() => onChange(dateAfterDays(days))}
              style={[
                styles.pill,
                sameCalendarDay(value, dateAfterDays(days)) && styles.selected,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`${days} days from today`}
              accessibilityState={{
                selected: sameCalendarDay(value, dateAfterDays(days)),
                disabled,
              }}
            >
              <Text style={styles.body}>{days} days</Text>
            </Tappable>
          ))}
        </View>
      ) : null}
      <BottomSheet visible={open} onClose={() => setOpen(false)} backgroundColor={colors.paper} closeLabel="Cancel date selection">
          <View style={styles.sheetContent}>
            <View style={styles.monthRow}>
              <Tappable
                onPress={() => setMonth(new Date(year, monthIndex - 1, 1, 12))}
                style={styles.monthButton}
                accessibilityRole="button"
                accessibilityLabel="Previous month"
              >
                <Text style={styles.calendar}>‹</Text>
              </Tappable>
              <Text style={styles.month} accessibilityRole="header">
                {month.toLocaleDateString('en-US', {
                  month: 'long',
                  year: 'numeric',
                })}
              </Text>
              <Tappable
                onPress={() => setMonth(new Date(year, monthIndex + 1, 1, 12))}
                style={styles.monthButton}
                accessibilityRole="button"
                accessibilityLabel="Next month"
              >
                <Text style={styles.calendar}>›</Text>
              </Tappable>
            </View>
            <View style={styles.grid}>
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => (
                <View key={day} style={styles.cell}>
                  <Text style={styles.weekday}>{day}</Text>
                </View>
              ))}
              {calendarDays(year, monthIndex).map((day, index) => {
                const iso = day
                  ? new Date(year, monthIndex, day, 12).toISOString()
                  : '';
                const selected = !!iso && sameCalendarDay(draft, iso);
                return day ? (
                  <Tappable
                    key={index}
                    onPress={() => setDraft(iso)}
                    style={[styles.cell, selected && styles.selected]}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={expiryLabel(iso, true)}
                  >
                    <Text style={styles.body}>{day}</Text>
                  </Tappable>
                ) : (
                  <View key={index} style={styles.cell} />
                );
              })}
            </View>
            {compact ? (
              <View style={styles.pills}>
                {[5, 10, 15].map((days) => (
                  <Tappable
                    key={days}
                    onPress={() => choose(dateAfterDays(days))}
                    style={styles.pill}
                    accessibilityRole="button"
                    accessibilityLabel={`${days} days from today`}
                  >
                    <Text style={styles.body}>{days} days</Text>
                  </Tappable>
                ))}
              </View>
            ) : null}
            {!sameCalendarDay(draft, value) ? (
              <PixelButton
                label={`Set ${expiryLabel(draft)}`}
                onPress={() => {
                  onChange(draft);
                  setOpen(false);
                }}
              />
            ) : null}
            <PixelButton
              label="Cancel"
              tone="plain"
              small
              onPress={() => setOpen(false)}
            />
          </View>
      </BottomSheet>
    </View>
  );
}

const styles = themedStyles(() => ({
  field: { gap: 8 },
  body: { fontFamily: fonts.hand, fontSize: 23, color: colors.ink },
  date: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 50,
    paddingHorizontal: 12,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.white,
  },
  calendar: { fontFamily: fonts.hand, fontSize: 28, color: colors.ink },
  pills: { flexDirection: 'row', gap: 8 },
  pill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.white,
  },
  selected: {
    backgroundColor: colors.yellow,
    borderColor: colors.ink,
    borderWidth: 2,
  },
  sheetContent: { padding: 18, gap: 14 },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  month: { fontFamily: fonts.hand, fontSize: 27, color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: {
    width: `${100 / 7}%`,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekday: { fontFamily: fonts.hand, fontSize: 19, color: colors.inkMuted },
}));
