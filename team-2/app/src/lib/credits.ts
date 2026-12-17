import type { AiCredits } from "./types";

// The free plan's monthly allowance of AI breakdowns. When it runs out, Bloom uses its built-in rules.
// The count is kept with the garden, so this is a prototype limit: a real one has to be enforced by the server.
export const FREE_MONTHLY_BREAKDOWNS = 14;

const monthKey = (now: Date) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

export function breakdownsLeft(credits: AiCredits | undefined, now = new Date()): number {
  const used = credits?.month === monthKey(now) ? credits.used : 0;
  return Math.max(0, FREE_MONTHLY_BREAKDOWNS - used);
}

export function spendBreakdown(credits: AiCredits | undefined, now = new Date()): AiCredits {
  const month = monthKey(now);
  return { month, used: (credits?.month === month ? credits.used : 0) + 1 };
}

// The allowance starts again on the first of next month
export function creditsResetDate(now = new Date()): string {
  return new Date(now.getFullYear(), now.getMonth() + 1, 1).toLocaleDateString([], { month: "short", day: "numeric" });
}
