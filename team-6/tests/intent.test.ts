/* V5: user intent is policy, not a side effect of weights (G10, G11), and one Hide is not a
   preference (G8). Expectations written before running. */
import { describe, expect, it } from 'vitest';
import { recommend, intentions, INTENTION_LOOKAHEAD_DAYS } from '../src/lib/recommend';
import { plan } from '../src/lib/engagement';
import { build, type Spec } from '../evals/build';

const NOW = Date.parse('2026-11-20T15:00:00-05:00');
const run = (spec: Spec, now = NOW) => {
  const { w, history, id } = build(spec, now);
  return { ...recommend(w, { now, history }), id, w };
};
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

describe('G10: a reconnect rhythm the user set', () => {
  const rhythm = (days: number, every = 30, extra: Partial<Spec> = {}): Spec => ({
    profile: student,
    people: [{ ...priya, rhythm_days: every }],
    chats: [{ key: 'c1', person: 'priya', goal: 'Catch up', daysAgo: days }],
    ...extra,
  });
  const rec = (r: ReturnType<typeof run>) => r.shown.find((x) => x.kind === 'reconnect');
  it('due on the day the rhythm is reached, not before', () => {
    expect(rec(run(rhythm(29)))).toBeUndefined();
    expect(rec(run(rhythm(30)))!.whyNow).toBe('Today is 30 days, the rhythm you set.');
    expect(rec(run(rhythm(33)))!.whyNow).toBe('3 days past the rhythm you set.');
  });
  it('eligible because it is due, even once its score has been worn down by repeats', () => {
    const r = run({
      ...rhythm(31),
      history: (id) => ({
        [`reconnect:${id('priya')}:${build(rhythm(31), NOW).w.chats[0].debriefed_at!.slice(0, 10)}`]:
          { shown: 2 },
      }),
    });
    expect(rec(r)).toBeDefined();
  });
  it('overdue is measured against the user’s own cadence: a week late matters more on a weekly rhythm', () => {
    const weekly = rec(run(rhythm(14, 7)))!;
    const quarterly = rec(run(rhythm(97, 90)))!;
    expect(weekly.factors.timeliness).toBeGreaterThan(quarterly.factors.timeliness);
  });
  it('a chat already planned with them covers it: no reminder', () => {
    const r = run({
      ...rhythm(40),
      chats: [
        { key: 'c1', person: 'priya', goal: 'Catch up', daysAgo: 40 },
        { key: 'c2', person: 'priya', goal: 'Coffee', inDays: 5 },
      ],
    });
    expect(rec(r)).toBeUndefined();
  });
  it('states the user’s rhythm and the elapsed time; never judges the relationship', () => {
    const r = rec(run(rhythm(45)))!;
    expect(r.why).toMatch(/every 30 days/);
    expect(`${r.title} ${r.why} ${r.whyNow}`).not.toMatch(
      /drift|losing|weak|cold|neglect|fading|at risk/i,
    );
  });
  it('eligible on Home, but never permission to interrupt', () => {
    const { w, history } = build(rhythm(60), NOW);
    const p = plan(
      w,
      { type: 'background' },
      { now: NOW, history, prefs: { notifications: 'urgent-only' } },
    );
    expect(p.interrupt).toBeNull();
    expect(recommend(w, { now: NOW, history }).shown.some((x) => x.kind === 'reconnect')).toBe(
      true,
    );
  });
  it('ignored three times holds it for this cycle; a new conversation starts a fresh cycle', () => {
    const first = build(rhythm(35), NOW);
    const cycleKey = `reconnect:${first.id('priya')}:${first.w.chats[0].debriefed_at!.slice(0, 10)}`;
    const held = run({ ...rhythm(35), history: () => ({ [cycleKey]: { shown: 3 } }) });
    expect(held.trace.find((t) => t.candidate.kind === 'reconnect')?.gate).toBe('repeated');
    const later = run({
      ...rhythm(35),
      chats: [
        { key: 'c1', person: 'priya', goal: 'Catch up', daysAgo: 66 },
        { key: 'c2', person: 'priya', goal: 'Catch up again', daysAgo: 31 },
      ],
      history: () => ({ [cycleKey]: { shown: 3 } }),
    });
    expect(rec(later)).toBeDefined();
  });
  it('Hide turns off this person’s reminders across cycles (edit the rhythm to change it)', () => {
    const r = run({
      ...rhythm(45),
      dismissed: (id) => ({ [`reconnect:${id('priya')}`]: 'never' }),
    });
    expect(rec(r)).toBeUndefined();
  });
});

describe('G11: “try next time” is persistent intent', () => {
  const past = (tryNext: string[], daysAgo = 5, extra: { went_well?: string[] } = {}) => ({
    key: 'past',
    person: 'priya',
    goal: 'Portfolio review',
    daysAgo,
    reflection: { try_next: tryNext, daysAgo, ...extra },
  });
  const intent = (r: ReturnType<typeof run>) =>
    r.trace.filter((t) => t.candidate.key.startsWith('intention:'));
  const shownIntent = (r: ReturnType<typeof run>) =>
    r.shown.find((x) => x.key.startsWith('intention:'));
  it('no conversation coming up: it waits, not shown, still there', () => {
    const r = run({
      profile: student,
      people: [priya],
      chats: [past(['Bring my printed portfolio'])],
    });
    expect(shownIntent(r)).toBeUndefined();
    expect(intent(r).map((t) => t.gate)).toEqual(['waiting-for-moment']);
  });
  it('relevant conversation (same person): surfaces before it', () => {
    const r = run({
      profile: student,
      people: [priya],
      chats: [
        past(['Bring my printed portfolio']),
        { key: 'next', person: 'priya', goal: 'Second chat', inDays: 3 },
      ],
    });
    expect(shownIntent(r)!.whyNow).toMatch(/You see Priya again/);
  });
  it('relevant conversation (same topic, someone else): surfaces, and says why', () => {
    const r = run({
      profile: student,
      people: [priya, jordan],
      chats: [
        past(['Ask how analysts are staffed on deals']),
        { key: 'next', person: 'jordan', goal: 'How analysts are staffed', inDays: 2 },
      ],
    });
    expect(shownIntent(r)!.whyNow).toMatch(/is about/);
  });
  it('unrelated conversation: a specific intention waits rather than invent relevance', () => {
    const r = run({
      profile: student,
      people: [priya, jordan],
      chats: [
        past(['Bring my printed portfolio']),
        { key: 'next', person: 'jordan', goal: 'Banking recruiting timeline', inDays: 2 },
      ],
    });
    expect(shownIntent(r)).toBeUndefined();
    expect(intent(r)[0].gate).toBe('waiting-for-moment');
  });
  it('a preset conversation skill fits the next conversation, whoever it is with ("next time")', () => {
    const r = run({
      profile: student,
      people: [priya, jordan],
      chats: [
        past(['Ask more follow-ups']),
        { key: 'next', person: 'jordan', goal: 'Banking recruiting timeline', inDays: 2 },
      ],
    });
    expect(shownIntent(r)!.whyNow).toMatch(/Your next conversation/);
  });
  it('multiple intentions for one chat: one recommendation, the rest listed with it', () => {
    const r = run({
      profile: student,
      people: [priya],
      chats: [
        past(['Ask more follow-ups', 'Bring my printed portfolio', 'Watch the time']),
        { key: 'next', person: 'priya', goal: 'Second chat', inDays: 2 },
      ],
    });
    expect(r.shown.filter((x) => x.key.startsWith('intention:'))).toHaveLength(1);
    expect(shownIntent(r)!.more).toHaveLength(2);
  });
  it('a long gap does not retire it: 90 days old, surfaces at the next relevant chat', () => {
    const r = run({
      profile: student,
      people: [priya],
      chats: [
        past(['Bring my printed portfolio'], 90),
        { key: 'next', person: 'priya', goal: 'Second chat', inDays: 1 },
      ],
    });
    expect(shownIntent(r)).toBeDefined();
  });
  it('dismissed: gone for good, at every chat', () => {
    const r = run({
      profile: student,
      people: [priya],
      chats: [
        past(['Bring my printed portfolio']),
        { key: 'next', person: 'priya', goal: 'Second chat', inDays: 1 },
      ],
      dismissed: () => ({ 'intention:bring-my-printed-portfolio': 'never' }),
    });
    expect(shownIntent(r)).toBeUndefined();
    expect(intent(r)[0].gate).toBe('dismissed');
  });
  it('completed: a later reflection records the matching “went well”', () => {
    const { w } = build(
      {
        profile: student,
        people: [priya],
        chats: [
          past(['Ask more follow-ups'], 20),
          {
            key: 'later',
            person: 'priya',
            goal: 'Second chat',
            daysAgo: 5,
            reflection: { try_next: [], daysAgo: 5, went_well: ['Asked good follow-ups'] },
          },
        ],
      },
      NOW,
    );
    expect(intentions(w).find((i) => i.text === 'Ask more follow-ups')!.done).toBe(true);
  });
  it('edited out of the reflection: gone', () => {
    const { w } = build(
      { profile: student, people: [priya], chats: [past(['Bring my printed portfolio'])] },
      NOW,
    );
    w.chats[0].reflection!.try_next = [];
    expect(intentions(w)).toEqual([]);
  });
  it(`insufficient evidence: a chat beyond ${INTENTION_LOOKAHEAD_DAYS} days is not its moment yet`, () => {
    const r = run({
      profile: student,
      people: [priya],
      chats: [
        past(['Bring my printed portfolio']),
        {
          key: 'next',
          person: 'priya',
          goal: 'Second chat',
          inDays: INTENTION_LOOKAHEAD_DAYS + 0.5,
        },
      ],
    });
    expect(shownIntent(r)).toBeUndefined();
  });
});

describe('G8: one Hide is not a preference', () => {
  it('hiding one follow-up does not suppress another follow-up', () => {
    const r = run({
      profile: student,
      people: [priya, jordan],
      chats: [
        {
          key: 'a',
          person: 'priya',
          goal: 'Portfolio review',
          daysAgo: 2,
          followUpDraft: 'Hi Priya,\n\nThanks.',
        },
        {
          key: 'b',
          person: 'jordan',
          goal: 'Banking chat',
          daysAgo: 1,
          followUpDraft: 'Hi Jordan,\n\nThanks.',
        },
      ],
      dismissed: (id) => ({ [`follow_up:${id('a')}`]: 'never' }),
    });
    expect(r.shown.filter((x) => x.kind === 'follow_up').map((x) => x.key)).toEqual([
      `follow_up:${r.id('b')}`,
    ]);
  });
  it('the explicit control still works: a muted kind disappears everywhere', () => {
    const { w, history } = build(
      {
        profile: student,
        people: [jordan],
        chats: [
          {
            key: 'b',
            person: 'jordan',
            goal: 'Banking chat',
            daysAgo: 1,
            followUpDraft: 'Hi Jordan,\n\nThanks.',
          },
        ],
      },
      NOW,
    );
    const p = plan(
      w,
      { type: 'home' },
      { now: NOW, history, prefs: { mutedKinds: ['follow_up'] } },
    );
    expect(p.home.some((x) => x.kind === 'follow_up')).toBe(false);
  });
});
