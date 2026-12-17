import { expect, test } from 'bun:test';
import { amountLabel, calendarDays, dateAfterDays, sameCalendarDay } from '../src/lib/expiry.ts';
import { daysUntil } from '../src/types/fridge.ts';

test('quick expiry choices use calendar days across month and year boundaries', () => {
  const from = new Date(2026, 11, 28, 23, 30);
  for (const days of [5, 10, 15]) {
    const result = dateAfterDays(days, from);
    expect(daysUntil(result, from)).toBe(days);
    expect(new Date(result).getHours()).toBe(12);
  }
  expect(sameCalendarDay(dateAfterDays(5, from), new Date(2027, 0, 2, 8).toISOString())).toBe(true);
});

test('calendar correctly handles leading empty cells and leap February', () => {
  const october = calendarDays(2026, 9);
  expect(october.slice(0, 5)).toEqual([null, null, null, null, 1]);
  expect(october.at(-1)).toBe(31);
  expect(calendarDays(2028, 1).filter(Boolean)).toHaveLength(29);
  expect(calendarDays(2027, 1).filter(Boolean)).toHaveLength(28);
  expect(amountLabel(.5)).toBe('½');
  expect(amountLabel(.25)).toBe('¼');
});
