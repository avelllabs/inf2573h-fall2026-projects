// The comms rules: one place that decides whether a message may go out, across email and push.
// Everything here is pure so it can be tested without a database.
//
//  1. One track at a time. Someone idle for 7+ days is in re-activation: no recap, no activation emails.
//  2. Email caps. Never two marketing emails within 3 days, never more than 2 in 7 days.
//     Transactional email (welcome, deletion receipt) doesn't count and is never blocked.
//  3. Push goes first. If a push for the same moment went out in the last 48 hours, the email waits.
//  4. Nothing repeats. Every message has a key, and a key is only ever sent once per person.
import type { Moment } from './messages.ts';

export const DAY = 24 * 60 * 60 * 1000;

export interface LogRow {
  channel: 'email' | 'push';
  held?: boolean; // planned for a holdout person and not sent; counts toward caps so both groups keep the same rhythm
  moment: Moment | string;
  key: string;
  sent_at: string;
}

export type Verdict = { ok: true } | { ok: false; reason: 'repeat' | 'push_first' | 'too_soon' | 'weekly_cap' };

export function mayEmail(log: LogRow[], moment: Moment, key: string, now: number): Verdict {
  if (log.some((r) => r.key === key)) return { ok: false, reason: 'repeat' };
  if (moment === 'transactional') return { ok: true };
  if (log.some((r) => r.channel === 'push' && r.moment === moment && now - Date.parse(r.sent_at) < 2 * DAY)) {
    return { ok: false, reason: 'push_first' };
  }
  const marketing = log.filter((r) => r.channel === 'email' && r.moment !== 'transactional');
  const ago = (r: LogRow) => now - Date.parse(r.sent_at);
  // The weekly recap is expected and scheduled, so it only answers to the 7-day cap.
  if (moment !== 'recap' && marketing.some((r) => ago(r) < 3 * DAY)) return { ok: false, reason: 'too_soon' };
  if (marketing.filter((r) => ago(r) < 7 * DAY).length >= 2) return { ok: false, reason: 'weekly_cap' };
  return { ok: true };
}

// Round numbers worth celebrating. A milestone folds into that week's recap instead of being its own email.
export const MILESTONES = [10, 25, 50, 100, 250, 500];

export function milestoneCrossed(totalNow: number, thisWeek: number): number | undefined {
  const before = totalNow - thisWeek;
  return [...MILESTONES].reverse().find((m) => before < m && totalNow >= m);
}

// The next January 5 (people who tap "check in with me in January").
export function nextJanuary(now: Date): string {
  const year = now.getUTCMonth() === 0 && now.getUTCDate() < 5 ? now.getUTCFullYear() : now.getUTCFullYear() + 1;
  return `${year}-01-05`;
}

// 1 in 10 people are a holdout: their lifecycle emails are planned and logged but not sent, so we can
// measure what the emails actually change (activation and retention, holdout vs everyone else).
// Stable per person. Transactional email and the weekly recap (a feature people switch on) are never held.
export function inHoldout(userId: string): boolean {
  return parseInt(userId.replace(/-/g, '').slice(-2), 16) % 10 === 0;
}
