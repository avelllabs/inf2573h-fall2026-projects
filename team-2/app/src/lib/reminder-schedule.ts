import { formatWhen } from "./dates";
import { morningDigestFor } from "./today";
import type { BloomData } from "./types";

// Which iPhone notifications Bloom should have waiting, worked out from the garden alone.
// native-reminders.ts compares this plan with what iOS already has scheduled and fixes the difference.

export type PlannedNotification = {
  id: number;
  kind: "reminder" | "morning";
  title: string;
  body: string;
  at: Date;
  url: string;
  // Changes whenever anything shown or the time changes, so an edited step is rescheduled
  key: string;
};

export const MORNING_ID = 1;
// iOS keeps at most 64 pending notifications per app; leave room for the morning note
export const MAX_REMINDERS = 60;

// A stable id per step, so scheduling the same step again replaces it instead of adding a duplicate.
// FNV-1a, kept above the small ids Bloom reserves (MORNING_ID).
export function notificationId(stepId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < stepId.length; i++) {
    hash ^= stepId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return 1000 + ((hash >>> 0) % 2_000_000_000);
}

// The next time the morning note is due, in the phone's own time zone. Matches the in-app note,
// which only shows before noon.
export function nextMorning(time: string, now: Date): Date | null {
  const [h, m] = time.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h >= 12) return null;
  const at = new Date(now);
  at.setHours(h, m, 0, 0);
  if (at <= now) at.setDate(at.getDate() + 1);
  return at;
}

export function planNotifications(data: BloomData, now = new Date()): PlannedNotification[] {
  const ideas = new Map(data.ideas.map((i) => [i.id, i]));
  const reminders = data.steps
    .filter((s) => !s.doneAt && s.remindAt && ideas.get(s.ideaId)?.status === "growing")
    .map((s) => ({ step: s, at: new Date(s.remindAt!) }))
    .filter(({ at }) => !Number.isNaN(at.getTime()) && at > now)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, MAX_REMINDERS)
    .map(({ step, at }): PlannedNotification => {
      const title = `Time to grow "${ideas.get(step.ideaId)?.title ?? "your idea"}"`;
      // The time in the body is fixed when it's scheduled, so say the time rather than "Today"
      const body = `${step.text} · ${formatWhen(step.remindAt!, at)}`;
      const url = `/garden/${step.ideaId}`;
      return { id: notificationId(step.id), kind: "reminder", title, body, at, url, key: `${at.toISOString()}|${title}|${body}|${url}` };
    });

  const plan = [...reminders];
  const morningAt = data.settings.morningEnabled ? nextMorning(data.settings.morningTime, now) : null;
  if (morningAt) {
    const { title, body } = morningDigestFor(data, morningAt);
    plan.push({ id: MORNING_ID, kind: "morning", title, body, at: morningAt, url: "/today", key: `${morningAt.toISOString()}|${title}|${body}|/today` });
  }
  return plan;
}

// What to change so iOS ends up with exactly the plan: notifications Bloom owns that are no longer
// planned (or have changed) are cancelled; new or changed ones are scheduled.
export function diffPending(plan: PlannedNotification[], pending: { id: number; key?: string }[]) {
  const planned = new Map(plan.map((p) => [p.id, p]));
  const cancel = pending.filter((p) => planned.get(p.id)?.key !== p.key).map((p) => p.id);
  const kept = new Set(pending.filter((p) => planned.get(p.id)?.key === p.key).map((p) => p.id));
  const schedule = plan.filter((p) => !kept.has(p.id));
  return { cancel, schedule };
}
