/* Progress is evidence, not points: every claim comes from a record, and unjudgeable items wait. */
import { describe, expect, it } from 'vitest';
import { demoWorkspace, emptyWorkspace } from '../src/lib/seed';
import { progressEvidence, wouldProve } from '../src/lib/habits';
import type { Workspace } from '../src/lib/types';

const ID = '00000000-0000-4000-7000-000000000001';
const DAY = 86_400_000;
const now = Date.now();
const iso = (daysAgo: number) => new Date(now - daysAgo * DAY).toISOString();
const habit = (w: Workspace, id: string) =>
  progressEvidence(w, now).habits.find((h) => h.id === id);

describe('progressEvidence', () => {
  it('shows nothing as zero on an empty workspace', () => {
    const ev = progressEvidence(emptyWorkspace(ID), now);
    expect(ev.habits).toEqual([]);
    expect(ev.lead).toBeNull();
    expect(ev.waiting.map((h) => h.id)).toEqual([
      'tried',
      'promises',
      'thanks',
      'asks',
      'rehearsed',
    ]);
  });

  it('leads with a "try next" that a later reflection marks as gone well', () => {
    const ev = progressEvidence(demoWorkspace(ID, 'Alex'), now);
    expect(ev.lead).not.toBeNull();
    expect(ev.lead!.from.date < ev.lead!.to.date).toBe(true);
    for (const p of ev.proofs) expect(p.from.href && p.to.href).toBeTruthy();
    // The open note from the newest reflection is still being tried, not counted as failed.
    expect(ev.trying.map((t) => t.text)).toContain('Tell my story in 30 seconds');
    expect(habit(demoWorkspace(ID, 'Alex'), 'tried')!.instances.every((x) => x.ok)).toBe(true);
  });

  it('counts a promise only once it is kept or due', () => {
    const w = demoWorkspace(ID, 'Alex');
    const chat = w.chats[0];
    chat.debriefed_at = iso(2);
    w.action_items = [
      { ...w.action_items[0], chat_id: chat.id, done: false, completed_at: null, due_at: null },
    ];
    expect(habit(w, 'promises')).toBeUndefined();
    w.action_items[0].due_at = iso(1);
    expect(habit(w, 'promises')!.ok).toBe(0);
    w.action_items[0].done = true;
    w.action_items[0].completed_at = iso(0);
    expect(habit(w, 'promises')!.ok).toBe(1);
  });

  it('waits two days before an unsent thank-you counts', () => {
    const w = demoWorkspace(ID, 'Alex');
    w.chats = [{ ...w.chats[0], scheduled_at: iso(1), follow_up_sent: false, follow_up: null }];
    expect(habit(w, 'thanks')).toBeUndefined();
    w.chats[0].scheduled_at = iso(3);
    expect(habit(w, 'thanks')!.ok).toBe(0);
    w.chats[0].follow_up_sent = true;
    expect(habit(w, 'thanks')!.ok).toBe(1);
  });

  it('counts practice in the week before a chat as rehearsing', () => {
    const w = demoWorkspace(ID, 'Alex');
    const h = habit(w, 'rehearsed')!;
    for (const x of h.instances) {
      if (x.ok) expect(x.href).toMatch(/^\/app\/learn\?session=/);
    }
    w.practice_sessions = [];
    expect(habit(w, 'rehearsed')!.ok).toBe(0);
  });

  it('only says "more often lately" when the later half beats the earlier half', () => {
    const w = demoWorkspace(ID, 'Alex');
    const base = w.chats[0];
    w.chats = [5, 4, 3, 2].map((d, i) => ({
      ...base,
      id: `c${i}`,
      scheduled_at: iso(d * 7),
      follow_up_sent: i >= 2,
      follow_up: null,
    }));
    expect(habit(w, 'thanks')!.better).toBe(true);
    w.chats.forEach((c, i) => (c.follow_up_sent = i < 2));
    expect(habit(w, 'thanks')!.better).toBe(false);
  });

  it('spots the moment a new reflection proves an open "try next"', () => {
    const w = demoWorkspace(ID, 'Alex');
    expect(wouldProve(w, ['Shared my story clearly'])).toEqual(['Tell my story in 30 seconds']);
    expect(wouldProve(w, ['Kept it to time'])).toEqual([]);
    // Editing the reflection that wrote the note never proves it.
    expect(wouldProve(w, ['Shared my story clearly'], w.chats[1].id)).toEqual([]);
  });
});
