/* One queue: Home, People, a person's page and the map read the same ranked list. */
import { describe, expect, it } from 'vitest';
import { demoWorkspace } from '../src/lib/seed';
import { recommend } from '../src/lib/recommend';
import { needsYou, nextFor, nextForAll } from '../src/lib/people';

const ID = '00000000-0000-4000-7000-000000000001';
const now = Date.now();

describe('the next-up queue', () => {
  it('puts everything Home shows in the queue, marked as on Home, in the same order', () => {
    const w = demoWorkspace(ID, 'Alex');
    const { shown, queue } = recommend(w, { now });
    const keys = queue.map((q) => q.key);
    expect(shown.every((s) => keys.includes(s.key))).toBe(true);
    expect(queue.filter((q) => q.onHome).map((q) => q.key)).toEqual(
      keys.filter((k) => shown.some((s) => s.key === k)),
    );
    // Home's order is the queue's order.
    const homeIdx = shown.map((s) => keys.indexOf(s.key));
    expect([...homeIdx].sort((a, b) => a - b)).toEqual(homeIdx);
  });

  it('keeps items Home has no room for, but drops what the user hid', () => {
    const w = demoWorkspace(ID, 'Alex');
    const { queue, trace } = recommend(w, { now });
    expect(queue.length).toBeGreaterThan(3);
    const capped = trace.filter((t) => t.gate === 'over-limit' || t.gate === 'same-kind');
    expect(capped.every((t) => queue.some((q) => q.key === t.candidate.key))).toBe(true);
    const hidden = queue.find((q) => q.personIds.length)!;
    w.profile.dismissed = { [hidden.dismissKey || hidden.key]: 'never' };
    const again = recommend(w, { now }).queue;
    expect(again.some((q) => q.key === hidden.key)).toBe(false);
    for (const pid of hidden.personIds)
      expect(nextFor(w, pid, now).some((n) => n.key === hidden.key)).toBe(false);
  });

  it('gives a person’s page the queue’s items for them, first and in queue order', () => {
    const w = demoWorkspace(ID, 'Alex');
    const { queue } = recommend(w, { now });
    for (const p of w.people) {
      const fromQueue = queue
        .filter((q) => q.personIds.includes(p.id) && q.kind !== 'practice' && q.kind !== 'skill')
        .map((q) => q.key);
      const page = nextFor(w, p.id, now);
      expect(page.slice(0, fromQueue.length).map((n) => n.key)).toEqual(fromQueue);
    }
  });

  it('still lists open records the queue leaves out of attention', () => {
    const w = demoWorkspace(ID, 'Alex');
    const c = w.chats.find((x) => x.status === 'prepped')!;
    c.scheduled_at = new Date(now + 20 * 86400000).toISOString();
    const page = nextFor(w, c.person_id, now);
    expect(page.some((n) => n.kind === 'chat' && /Chat in 2\d days/.test(n.label))).toBe(true);
  });

  it('counts the same people as needing you on every surface', () => {
    const w = demoWorkspace(ID, 'Alex');
    const all = nextForAll(w, now);
    const a = needsYou(w, now).map((x) => x.person.id);
    const b = needsYou(w, now, all).map((x) => x.person.id);
    expect(a).toEqual(b);
    for (const id of a) expect(nextFor(w, id, now)[0].key ?? 'record').toBeTruthy();
  });

  it('orders People the way Home orders the queue', () => {
    const w = demoWorkspace(ID, 'Alex');
    const { queue } = recommend(w, { now });
    const all = nextForAll(w, now);
    const top = (id: string) => all.get(id)?.[0]?.weight ?? 0;
    const firstPerson = queue.find(
      (q) => q.personIds.length && q.kind !== 'practice' && q.kind !== 'skill',
    )!.personIds[0];
    const sorted = [...w.people].sort((a, b) => top(b.id) - top(a.id));
    expect(sorted[0].id).toBe(firstPerson);
  });
});
