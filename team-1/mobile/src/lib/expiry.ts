export function dateAfterDays(days: number, from = new Date()): string {
  return new Date(
    from.getFullYear(),
    from.getMonth(),
    from.getDate() + days,
    12,
  ).toISOString();
}

export function calendarDays(year: number, month: number): (number | null)[] {
  const leading = new Date(year, month, 1).getDay();
  const count = new Date(year, month + 1, 0).getDate();
  return [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: count }, (_, i) => i + 1),
  ];
}

export function expiryLabel(iso: string, includeYear = false): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}

export function sameCalendarDay(a: string, b: string): boolean {
  const first = new Date(a),
    second = new Date(b);
  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  );
}

export function amountLabel(amount: number): string {
  return amount === 1
    ? 'Full'
    : amount === 0.75
      ? '¾'
      : amount === 0.5
        ? '½'
        : amount === 0.25
          ? '¼'
          : `${Math.round(amount * 100)}%`;
}
