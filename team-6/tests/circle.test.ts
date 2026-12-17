import { describe, it, expect } from 'vitest';
import { demoWorkspace, emptyWorkspace } from '../src/lib/seed';
import {
  since,
  orbit,
  introIdeas,
  insights,
  rhythm,
  discover,
  challengeDone,
  latestFocus,
  feed,
  lastTogether,
} from '../src/lib/circle';
import { commandSchema } from '../src/lib/commands';
const DAY = 86400000;
describe('circle', () => {
  const s = demoWorkspace('00000000-0000-4000-8000-0000000000aa');
  it('describes time in plain words, including the future', () => {
    const now = Date.now();
    expect(since(null)).toBe('Not yet');
    expect(since(new Date(now - 3 * DAY).toISOString(), now)).toBe('3 days ago');
    expect(since(new Date(now + 2 * DAY).toISOString(), now)).toBe('In 2 days');
  });
  // The rule, not a snapshot of who is where: the sample data is dated relative to today, so a
  // hard-coded list went stale as moments were added (a lunch moved Priya from drifting to season).
  it('places people by recency of the thread, not by rating', () => {
    const now = Date.now();
    for (const p of s.people) {
      const last = lastTogether(p.id, s, now);
      const d = last ? (now - Date.parse(last)) / DAY : null;
      const want = d === null ? 'new' : d <= 21 ? 'recent' : d <= 60 ? 'season' : 'drifting';
      expect(orbit(p.id, s, now), p.name).toBe(want);
    }
    // The sample covers every band, so the bands themselves are exercised.
    expect(new Set(s.people.map((p) => orbit(p.id, s, now)))).toEqual(
      new Set(['recent', 'season', 'drifting']),
    );
    // Someone with nothing recorded is new, whatever else you wrote about them.
    const fresh = {
      ...s.people[0],
      id: 'p-fresh',
      name: 'Fresh Person',
      notes: 'Brilliant, top tier',
    };
    expect(orbit(fresh.id, { ...s, people: [...s.people, fresh] }, now)).toBe('new');
  });
  it('suggests intros from what you wrote and skips pairs already introduced', () => {
    const ideas = introIdeas(s, 10);
    expect(ideas.length).toBeGreaterThan(0);
    const pairs = ideas.map((i) => [i.a.name, i.b.name].sort().join('+'));
    expect(pairs).not.toContain('Jordan Lee+Maya Patel');
    expect(pairs[0]).toBe('Leo Martins+Sam Kim');
  });
  it('detects follow-through from a "try next" to a later "went well"', () => {
    const ins = insights(s);
    expect(ins.followed.map((f) => f.label)).toContain('Ask more follow-ups');
    expect(ins.askRate).toBe(0.5);
  });
  it('keeps a rhythm through one quiet week', () => {
    const w = emptyWorkspace('x');
    const now = Date.now();
    w.moments = [1, 2, 4].map((wk, i) => ({
      id: `m${i}`,
      user_id: 'x',
      kind: 'win' as const,
      person_ids: ['p'],
      title: 't',
      note: '',
      happened_at: new Date(now - wk * 7 * DAY).toISOString(),
      created_at: '',
    }));
    expect(rhythm(w, 8, now).run).toBeGreaterThanOrEqual(3);
  });
  it('ranks discover samples by shared interests', () => {
    const d = discover(s.profile.prefs);
    expect(d[0].score).toBeGreaterThanOrEqual(d.at(-1)!.score);
    expect(d[0].reasons.length).toBeGreaterThan(0);
  });
  it('derives challenge completion from what you did', () => {
    // Leo was added 2 days ago. Evaluate on the day after he was added so the week boundary cannot interfere.
    const leo = s.people.find((p) => p.name === 'Leo Martins')!;
    expect(challengeDone('new', s, new Date(leo.created_at).getTime() + 3600000)).toBe(true);
    expect(challengeDone('celebrate', emptyWorkspace('y'))).toBe(false);
  });
  it('brings back your latest focus before a chat', () => {
    expect(latestFocus(s)?.items).toEqual(['Tell my story in 30 seconds']);
  });
  it('merges chats and moments into one feed, newest first', () => {
    const items = feed(s);
    expect(items.some((i) => i.kind === 'intro')).toBe(true);
    expect(items[1].date >= items[2].date).toBe(true);
  });
  it('validates moments: intros need people, titles are bounded', () => {
    const ok = commandSchema.safeParse({
      action: 'moment',
      payload: {
        id: '00000000-0000-4000-b000-000000000099',
        kind: 'intro',
        person_ids: [
          '00000000-0000-4000-8000-000000000001',
          '00000000-0000-4000-8000-000000000005',
        ],
        title: 'Sam ↔ Leo',
        note: '',
        happened_at: new Date().toISOString(),
        intro_status: 'asked',
      },
    });
    expect(ok.success).toBe(true);
    const bad = commandSchema.safeParse({
      action: 'moment',
      payload: {
        id: 'nope',
        kind: 'gossip',
        person_ids: [],
        title: '',
        note: '',
        happened_at: 'x',
      },
    });
    expect(bad.success).toBe(false);
  });
});
