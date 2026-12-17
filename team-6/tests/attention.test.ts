/* V4: temporal priority, grouped promises and event capture (G7, G9, G13, G14).
   Expectations written before running. Each case names the policy rule it checks; where the answer
   is a judgement call rather than an obvious one, the comment says why we think it is defensible. */
import { describe, expect, it } from 'vitest';
import {
  recommend,
  dueOf,
  urgencyOf,
  verifyEvidence,
  EVENT_CAPTURE_DAYS,
  EVENT_CAPTURED_CHARS,
} from '../src/lib/recommend';
import { build, type Spec } from '../evals/build';

// Friday 20 Nov 2026, 3pm Toronto.
const NOW = Date.parse('2026-11-20T15:00:00-05:00');
const TZ = 'America/Toronto';
const DAY = 86400000;
const run = (spec: Spec, now = NOW) => {
  const { w, history, id } = build(spec, now);
  return { ...recommend(w, { now, history }), id, w };
};
const kinds = (r: ReturnType<typeof run>) => r.shown.map((x) => x.kind);
const gateOf = (r: ReturnType<typeof run>, key: string) =>
  r.trace.find((t) => t.candidate.key === key)?.gate;

const student = {
  name: 'Maya',
  stage: 'Student',
  goals: ['Land a role'],
  goal: 'Land a UX research internship',
  interests: ['Design', 'Research'],
  focus: ['user-research'],
};
const priya = { key: 'priya', name: 'Priya Shah', role: 'UX researcher', company: 'Shopify' };
const jordan = {
  key: 'jordan',
  name: 'Jordan Lee',
  role: 'Investment banking analyst',
  company: 'RBC',
};
// Two past chats to hang promises on: Priya is on goal, Jordan is not.
const base: Spec = {
  profile: student,
  people: [priya, jordan],
  chats: [
    { key: 'cp', person: 'priya', goal: 'UX research portfolio review', daysAgo: 4 },
    { key: 'cj', person: 'jordan', goal: 'What banking analysts do', daysAgo: 4 },
  ],
};
const primary = (r: ReturnType<typeof run>) => r.shown.find((x) => x.kind === 'commitment');

describe('dates the user gave are read, not guessed', () => {
  const thu = Date.parse('2026-11-19T10:00:00-05:00');
  const sun = Date.parse('2026-11-15T10:00:00-05:00');
  const day = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ });
  it('plain phrases resolve against the day they were said', () => {
    expect(day(dueOf({ due_at: null, due_hint: 'today' }, thu, TZ)!.at)).toBe('2026-11-19');
    expect(day(dueOf({ due_at: null, due_hint: 'tomorrow' }, thu, TZ)!.at)).toBe('2026-11-20');
    expect(day(dueOf({ due_at: null, due_hint: 'Friday' }, thu, TZ)!.at)).toBe('2026-11-20');
    expect(day(dueOf({ due_at: null, due_hint: 'by Monday' }, thu, TZ)!.at)).toBe('2026-11-23');
    expect(day(dueOf({ due_at: null, due_hint: 'this week' }, thu, TZ)!.at)).toBe('2026-11-22');
    expect(day(dueOf({ due_at: null, due_hint: 'next week' }, thu, TZ)!.at)).toBe('2026-11-29');
  });
  it('said on a Sunday, "this week" is the week ahead', () => {
    expect(day(dueOf({ due_at: null, due_hint: 'this week' }, sun, TZ)!.at)).toBe('2026-11-22');
  });
  it('vague timing stays undated instead of becoming a guessed deadline', () => {
    for (const h of ['soon', 'when I can', 'after my exams', 'ASAP', ''])
      expect(dueOf({ due_at: null, due_hint: h }, thu, TZ)).toBeNull();
  });
  it('urgency: overdue, today, soon (within 2 days), later, none', () => {
    const at = (plus: number) => ({ at: Date.parse('2026-11-20T23:59:59.999-05:00') + plus * DAY });
    expect(urgencyOf(at(-1), NOW, TZ)).toBe('overdue');
    expect(urgencyOf(at(0), NOW, TZ)).toBe('today');
    expect(urgencyOf(at(2), NOW, TZ)).toBe('soon');
    expect(urgencyOf(at(3), NOW, TZ)).toBe('later');
    expect(urgencyOf(null, NOW, TZ)).toBe('none');
  });
});

describe('G13 + G9: deadlines and several open promises', () => {
  it('urgent off-goal beats non-urgent on-goal', () => {
    const r = run({
      ...base,
      actions: [
        { key: 'on', chat: 'cp', text: 'I will rewrite my UX research case study intro' },
        { key: 'off', chat: 'cj', text: 'I will send Jordan my resume', dueInDays: 1 },
      ],
    });
    expect(primary(r)!.key).toBe(`commitment:${r.id('off')}`);
    expect(primary(r)!.whyNow).toBe('It is due tomorrow.');
    expect(primary(r)!.more!.map((m) => m.key)).toEqual([`commitment:${r.id('on')}`]);
  });
  it('overdue beats goal fit, and says it was due', () => {
    const r = run({
      ...base,
      actions: [
        { key: 'on', chat: 'cp', text: 'I will rewrite my UX research case study intro' },
        { key: 'late', chat: 'cj', text: 'I will send Jordan my transcript', dueInDays: -2 },
      ],
    });
    expect(primary(r)!.key).toBe(`commitment:${r.id('late')}`);
    expect(primary(r)!.whyNow).toMatch(/^It was due /);
  });
  it('several dated promises: the nearest deadline leads, the rest are listed nearest first', () => {
    const r = run({
      ...base,
      actions: [
        { key: 'd5', chat: 'cp', text: 'I will share my research plan', dueInDays: 5 },
        { key: 'd1', chat: 'cp', text: 'I will send Priya my portfolio link', dueInDays: 1 },
        { key: 'd0', chat: 'cj', text: 'I will send Jordan my resume', dueInDays: 0 },
      ],
    });
    expect(primary(r)!.key).toBe(`commitment:${r.id('d0')}`);
    expect(primary(r)!.more!.map((m) => m.due)).toEqual(['due tomorrow', 'due Wed, Nov 25']);
  });
  it('several undated promises: goal fit decides, as before', () => {
    const r = run({
      ...base,
      actions: [
        { key: 'off', chat: 'cj', text: 'I will read the article Jordan sent' },
        { key: 'on', chat: 'cp', text: 'I will rewrite my UX research case study intro' },
      ],
    });
    expect(primary(r)!.key).toBe(`commitment:${r.id('on')}`);
  });
  it('a dated promise far out does not jump the queue: score still decides beyond two days', () => {
    // Judgement call: "due in three weeks" is not near-term, so goal fit may lead.
    const r = run({
      ...base,
      actions: [
        { key: 'far', chat: 'cj', text: 'I will send Jordan my resume', dueInDays: 21 },
        { key: 'on', chat: 'cp', text: 'I will rewrite my UX research case study intro' },
      ],
    });
    expect(primary(r)!.key).toBe(`commitment:${r.id('on')}`);
  });
  it('five open promises: one recommendation, four more open, no extra cards', () => {
    const r = run({
      ...base,
      actions: ['a', 'b', 'c', 'd', 'e'].map((k, i) => ({
        key: k,
        chat: i % 2 ? 'cj' : 'cp',
        text: `I will do task ${k} for the portfolio`,
      })),
    });
    expect(kinds(r).filter((k) => k === 'commitment')).toHaveLength(1);
    expect(primary(r)!.more).toHaveLength(4);
    expect(r.shown.length).toBeLessThanOrEqual(3);
  });
  it('duplicates count once; a promise already done is not in the list', () => {
    const r = run({
      ...base,
      chats: [
        ...base.chats!,
        {
          key: 'ct',
          person: 'priya',
          goal: 'Coffee chat',
          daysAgo: 2,
          followUpDraft: 'Hi Priya,\n\nThanks for your time.',
          followUpSent: true,
        },
      ],
      actions: [
        { key: 'x1', chat: 'cp', text: 'I will send Priya my portfolio link' },
        { key: 'x2', chat: 'cp', text: 'I will send Priya my portfolio link' },
        { key: 'ty', chat: 'ct', text: 'I will send Priya a thank-you note' },
        { key: 'r', chat: 'cj', text: 'I will send Jordan my resume' },
      ],
    });
    const listed = [primary(r)!.key, ...primary(r)!.more!.map((m) => m.key)];
    expect(
      listed.filter((k) => [`commitment:${r.id('x1')}`, `commitment:${r.id('x2')}`].includes(k)),
    ).toHaveLength(1);
    expect(listed).not.toContain(`commitment:${r.id('ty')}`);
    expect(gateOf(r, `commitment:${r.id('ty')}`)).toBe('already-done');
  });
  it('grouping keeps provenance: every listed promise resolves to its own record and words', () => {
    const r = run({
      ...base,
      actions: [
        { key: 'a', chat: 'cp', text: 'I will share my research plan', due_hint: 'Monday' },
        { key: 'b', chat: 'cj', text: 'I will send Jordan my resume' },
        { key: 'c', chat: 'cp', text: 'I will send Priya my portfolio link' },
      ],
    });
    for (const m of primary(r)!.more!) {
      const action = r.w.action_items.find((a) => `commitment:${a.id}` === m.key)!;
      expect(m.text).toBe(action.text);
      expect(m.evidence.every((e) => verifyEvidence(r.w, e))).toBe(true);
    }
  });
});

describe('G14: what deserves attention first', () => {
  const chatIn = (
    days: number,
    who = 'priya',
    goal = 'UX research portfolio review',
  ): Spec['chats'] => [{ key: 'next', person: who, goal, inDays: days }];
  it('chat tomorrow beats a non-urgent promise', () => {
    const r = run({
      ...base,
      chats: [...base.chats!, ...chatIn(0.8)!],
      actions: [{ key: 'u', chat: 'cp', text: 'I will rewrite my UX research case study intro' }],
    });
    expect(r.shown[0].kind).toBe('prep');
  });
  it('a promise due today comes before a chat tomorrow: nearest deadline first', () => {
    const r = run({
      ...base,
      chats: [...base.chats!, ...chatIn(0.8)!],
      actions: [{ key: 't', chat: 'cj', text: 'I will send Jordan my resume', dueInDays: 0 }],
    });
    expect(kinds(r).slice(0, 2)).toEqual(['commitment', 'prep']);
  });
  it('an overdue promise comes before a chat in three days', () => {
    const r = run({
      ...base,
      chats: [...base.chats!, ...chatIn(3)!],
      actions: [{ key: 'o', chat: 'cj', text: 'I will send Jordan my resume', dueInDays: -1 }],
    });
    expect(r.shown[0].kind).toBe('commitment');
    expect(kinds(r)).toContain('prep');
  });
  it('two chats within 48 hours: both shown, the sooner first', () => {
    const r = run({
      ...base,
      chats: [
        ...base.chats!,
        { key: 'n1', person: 'jordan', goal: 'Banking recruiting timeline', inDays: 1.6 },
        { key: 'n2', person: 'priya', goal: 'UX research portfolio review', inDays: 0.7 },
      ],
    });
    expect(r.shown.slice(0, 2).map((x) => x.key)).toEqual([
      `prep:${r.id('n2')}`,
      `prep:${r.id('n1')}`,
    ]);
  });
  it('an imminent off-goal chat still comes first: it happens whatever the goal', () => {
    const r = run({
      ...base,
      chats: [...base.chats!, ...chatIn(0.8, 'jordan', 'Banking recruiting timeline')!],
      actions: [{ key: 'u', chat: 'cp', text: 'I will rewrite my UX research case study intro' }],
    });
    expect(r.shown[0].key).toBe(`prep:${r.id('next')}`);
  });
  it('a fresh follow-up waits behind prep for a chat in two days', () => {
    // Judgement call: the follow-up "lands best" in the first days but has no deadline; the chat
    // happens on a fixed date. Both stay on screen.
    const r = run({
      profile: student,
      people: [priya, jordan],
      chats: [
        {
          key: 'done',
          person: 'jordan',
          goal: 'What banking analysts do',
          daysAgo: 1,
          followUpDraft: 'Hi Jordan,\n\nThank you for the time today.',
        },
        { key: 'next', person: 'priya', goal: 'UX research portfolio review', inDays: 1.8 },
      ],
    });
    expect(kinds(r).indexOf('prep')).toBeLessThan(kinds(r).indexOf('follow_up'));
    expect(kinds(r)).toContain('follow_up');
  });
  it('with nothing time-bound, order is by score as before', () => {
    const r = run({
      ...base,
      actions: [{ key: 'u', chat: 'cp', text: 'I will rewrite my UX research case study intro' }],
    });
    const scores = r.shown.map((x) => x.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });
});

describe('G7 boundaries: event capture window and what counts as captured', () => {
  const fair = (daysAgo: number, note = ''): Spec => ({
    profile: student,
    people: [{ ...priya, met: 'Design career fair', addedDaysAgo: 1 }],
    moments: [
      { key: 'm', kind: 'event', people: ['priya'], title: 'Design career fair', daysAgo, note },
    ],
  });
  const asks = (r: ReturnType<typeof run>) => r.shown.some((x) => x.kind === 'event_capture');
  it(`window ${EVENT_CAPTURE_DAYS.from}–${EVENT_CAPTURE_DAYS.to} days: 2.9 days asks, 3.1 days does not`, () => {
    expect(asks(run(fair(0.1)))).toBe(true);
    expect(asks(run(fair(2.9)))).toBe(true);
    expect(asks(run(fair(3.1)))).toBe(false);
  });
  it(`a note of ${EVENT_CAPTURED_CHARS - 1} characters is not a capture; ${EVENT_CAPTURED_CHARS} is`, () => {
    expect(asks(run(fair(1, 'x'.repeat(EVENT_CAPTURED_CHARS - 1))))).toBe(true);
    expect(asks(run(fair(1, 'x'.repeat(EVENT_CAPTURED_CHARS))))).toBe(false);
  });
  it('hidden by the user: does not come back', () => {
    const spec = fair(1);
    const r = run({ ...spec, dismissed: (id) => ({ [`event_capture:${id('m')}`]: 'never' }) });
    expect(asks(r)).toBe(false);
  });
});
