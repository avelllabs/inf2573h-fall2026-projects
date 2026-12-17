/* Engagement policy: recommendation ≠ notification. Each case asks where something should appear,
   and whether it should interrupt at all. */
import { describe, expect, it } from 'vitest';
import { plan } from '../src/lib/engagement';
import { build, type Spec } from '../evals/build';

// 2pm Toronto, a Friday.
const NOW = Date.parse('2026-11-20T14:00:00-05:00');
const HOUR = 3600000;
const student = {
  name: 'Maya',
  stage: 'Student',
  goals: ['Land a role'],
  goal: 'Land a UX research internship',
  interests: ['Research'],
  focus: ['user-research'],
};
const priya = { key: 'priya', name: 'Priya Shah', role: 'UX researcher', company: 'Shopify' };
const go = (
  spec: Spec,
  moment: Parameters<typeof plan>[1],
  opts: Parameters<typeof plan>[2] = {},
) => {
  const { w, history, id } = build(spec, NOW);
  return { ...plan(w, moment, { now: NOW, history, ...opts }), id };
};
const chatIn = (hours: number): Spec => ({
  profile: student,
  people: [priya],
  chats: [
    {
      key: 'c1',
      person: 'priya',
      goal: 'Learn how research teams hire interns',
      inDays: hours / 24,
    },
  ],
});
const justTalked: Spec = {
  profile: student,
  people: [priya, { key: 'jordan', name: 'Jordan Lee', role: 'PM', company: 'Linear' }],
  chats: [
    {
      key: 'c1',
      person: 'priya',
      goal: 'Portfolio review',
      daysAgo: 0.05,
      summary: 'Priya said lead with the decision.',
      followUpDraft: 'Hi Priya,\n\nThank you.',
      reflection: null,
    },
    { key: 'c2', person: 'jordan', goal: 'PM chat', daysAgo: 4 },
  ],
  actions: [
    { key: 'a1', chat: 'c1', text: 'I will send Priya my case study by Friday' },
    { key: 'a2', chat: 'c2', text: 'I will read the PM article Jordan sent' },
  ],
};

describe('useful, but should not interrupt', () => {
  it('a fresh conversation to reflect on appears on Home and never as a push', () => {
    const home = go(justTalked, { type: 'home' });
    expect(home.home.map((r) => r.kind)).toContain('reflect');
    const bg = go(justTalked, { type: 'background' }, { prefs: { notifications: 'urgent-only' } });
    expect(bg.interrupt).toBeNull();
    expect(bg.held).toContain('nothing urgent enough to interrupt');
  });
  it('a reconnect from a user-set rhythm stays on Home; it never pushes', () => {
    const r = go(
      {
        profile: student,
        people: [{ ...priya, rhythm_days: 30 }],
        chats: [{ key: 'c1', person: 'priya', goal: 'Catch up', daysAgo: 40 }],
      },
      { type: 'background' },
      { prefs: { notifications: 'urgent-only' } },
    );
    expect(r.interrupt).toBeNull();
  });
});

describe('urgent enough to surface', () => {
  it('a chat in three hours can push one prep reminder, if the user allowed it', () => {
    const on = go(chatIn(3), { type: 'background' }, { prefs: { notifications: 'urgent-only' } });
    expect(on.interrupt?.kind).toBe('prep');
  });
  it('the same chat never pushes when notifications are off (the default)', () => {
    const off = go(chatIn(3), { type: 'background' });
    expect(off.interrupt).toBeNull();
    expect(off.held).toContain('notifications are off');
  });
  it('a chat 30 hours away waits on Home', () => {
    const r = go(chatIn(30), { type: 'background' }, { prefs: { notifications: 'urgent-only' } });
    expect(r.interrupt).toBeNull();
  });
  it('never during quiet hours', () => {
    const r = go(
      chatIn(3),
      { type: 'background' },
      { prefs: { notifications: 'urgent-only', quietHours: { start: 13, end: 15 } } },
    );
    expect(r.interrupt).toBeNull();
    expect(r.held).toContain('quiet hours');
  });
});

describe('repeated recommendations become annoying', () => {
  it('at most one push a day', () => {
    const r = go(
      chatIn(3),
      { type: 'background' },
      {
        prefs: { notifications: 'urgent-only' },
        lastInterruptAt: new Date(NOW - 5 * HOUR).toISOString(),
      },
    );
    expect(r.interrupt).toBeNull();
    expect(r.held).toContain('already interrupted today');
  });
  it('no push for something the user already opened', () => {
    const r = go(
      {
        ...chatIn(3),
        history: (id, ago) => ({ [`prep:${id('c1')}`]: { shown: 1, opened: ago(0.1) } }),
      },
      { type: 'background' },
      { prefs: { notifications: 'urgent-only' } },
    );
    expect(r.interrupt).toBeNull();
  });
  it('something ignored three times leaves Home and the digest', () => {
    const spec: Spec = {
      ...justTalked,
      history: (id, ago) => ({ [`commitment:${id('a1')}`]: { shown: 3, lastShown: ago(1) } }),
    };
    const home = go(spec, { type: 'home' });
    expect(home.home.map((r) => r.key)).not.toContain(`commitment:${home.id('a1')}`);
  });
  it('a kind the user muted disappears everywhere', () => {
    const r = go(justTalked, { type: 'home' }, { prefs: { mutedKinds: ['follow_up'] } });
    expect(r.home.some((x) => x.kind === 'follow_up')).toBe(false);
  });
});

describe('contextual, right after a meaningful event', () => {
  it('after saving notes, shows only what that conversation created', () => {
    const r = go(justTalked, { type: 'after-capture', chatId: '' });
    expect(r.contextual).toEqual([]);
    const c = go(justTalked, { type: 'after-capture', chatId: build(justTalked, NOW).id('c1') });
    expect(c.contextual.length).toBeGreaterThan(0);
    expect(c.contextual.length).toBeLessThanOrEqual(2);
    expect(c.contextual.every((x) => !x.why.includes('Jordan'))).toBe(true);
  });
});

describe('GRID should stay quiet', () => {
  it('no digest is sent when nothing is worth saying', () => {
    const r = go(
      { profile: student },
      { type: 'digest' },
      { prefs: { digest: 'weekly', digestDay: 5 } },
    );
    expect(r.digest).toBeNull();
    expect(r.held).toContain('nothing worth a digest');
  });
  it('the digest is opt-in', () => {
    const r = go(justTalked, { type: 'digest' });
    expect(r.digest).toBeNull();
    expect(r.held).toContain('digest is off');
  });
  it('an opted-in digest on its day carries at most three items', () => {
    const r = go(justTalked, { type: 'digest' }, { prefs: { digest: 'weekly', digestDay: 5 } });
    expect(r.digest?.length).toBeGreaterThan(0);
    expect(r.digest!.length).toBeLessThanOrEqual(3);
  });
});
