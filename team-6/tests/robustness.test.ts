/* Layer 1b: policy robustness. V1 checks that GRID obeys its rules. These check whether the rules
   respond to the things that should matter (goal, evidence strength, recency, completion, conflict)
   and how the current thresholds behave right at their edges.

   V2 results are saved in evals/out/v2/robustness.txt; comments below say what changed in V3.
   Expectations were written before running. Where GRID does not yet behave as we believe it should,
   the test is marked `it.fails` with "KNOWN GAP": the suite stays green, the gap stays visible, and
   if the policy is later fixed the marker fails and has to be removed on purpose. */
import { describe, expect, it } from 'vitest';
import { recommend, MAX_REPEATS, ACTED_QUIET_DAYS } from '../src/lib/recommend';
import { build, type Spec } from '../evals/build';

const NOW = Date.parse('2026-11-20T15:00:00-05:00');
const run = (spec: Spec, now = NOW) => {
  const { w, history, id } = build(spec, now);
  return { ...recommend(w, { now, history }), id };
};
const keys = (r: ReturnType<typeof run>) => r.shown.map((x) => x.key);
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

describe('personalisation: changing meaningful context changes the output', () => {
  const twoChats = (goal: string): Spec => ({
    profile: { ...student, goal },
    people: [priya, jordan],
    chats: [
      { key: 'c1', person: 'priya', goal: 'Learn how UX research teams hire interns', inDays: 4 },
      {
        key: 'c2',
        person: 'jordan',
        goal: 'Learn how investment banking analysts get hired',
        inDays: 4,
      },
    ],
  });
  // V2: KNOWN GAP G1 (prep goal fit floored at 0.6). V3: fixed; goal fit reads the chat and the person.
  it('same user, different goal: the chat that serves the goal comes first', () => {
    const ux = run(twoChats('Land a UX research internship'));
    const ib = run(twoChats('Break into investment banking'));
    expect(ux.shown[0].key).toBe(`prep:${ux.id('c1')}`);
    expect(ib.shown[0].key).toBe(`prep:${ib.id('c2')}`);
  });
  // V2: KNOWN GAP G2 (second chat always hidden). V3: narrow exception, both chats within 48 hours.
  it('two chats four days out: still one prep (the exception is for imminent chats only)', () => {
    const r = run(twoChats('Land a UX research internship'));
    expect(kinds(r).filter((k) => k === 'prep')).toHaveLength(1);
  });
  const twoSoon: Spec = {
    profile: student,
    people: [priya, jordan],
    chats: [
      { key: 'c1', person: 'priya', goal: 'Learn how UX research teams hire interns', inDays: 0.8 },
      { key: 'c2', person: 'jordan', goal: 'Learn how analysts get hired', inDays: 1.5 },
    ],
  };
  it('two chats both within 48 hours: both preps show', () => {
    expect(kinds(run(twoSoon)).filter((k) => k === 'prep')).toHaveLength(2);
  });
  it('TRADEOFF: two imminent preps leave one slot, so other useful items are crowded out (cap stays 3)', () => {
    const busy: Spec = {
      ...twoSoon,
      chats: [
        ...twoSoon.chats!,
        {
          key: 'c3',
          person: 'priya',
          goal: 'Portfolio review',
          daysAgo: 1,
          summary: 'Lead with decisions.',
          reflection: null,
        },
      ],
      actions: [
        {
          key: 'a1',
          chat: 'c3',
          text: 'I will send Priya my case study by Friday',
          due_hint: 'Friday',
        },
      ],
      practice: [
        {
          key: 'p1',
          scenario: 'introduce-yourself',
          daysAgo: 1,
          improve: ['Name the role you want first.'],
        },
      ],
    };
    const r = run(busy);
    expect(r.shown).toHaveLength(3);
    expect(kinds(r).filter((k) => k === 'prep')).toHaveLength(2);
    // Recorded, not asserted as good: something useful still loses its place. V3 marked it
    // 'displaced' (swapped out after selection); V4 orders by attention first, so the promise due
    // today and both imminent chats take the three slots and the fresh reflection is over the cap.
    expect(kinds(r)).toContain('commitment');
    expect(gateOf(r, `reflect:${r.id('c3')}`)).toBe('over-limit');
  });

  const promises = (goal: string): Spec => ({
    profile: { ...student, goal },
    people: [priya, jordan],
    chats: [
      { key: 'c1', person: 'priya', goal: 'Get feedback on my UX research portfolio', daysAgo: 6 },
      {
        key: 'c2',
        person: 'jordan',
        goal: 'Learn how to break into investment banking',
        daysAgo: 6,
      },
    ],
    actions: [
      { key: 'a1', chat: 'c1', text: 'I will rewrite my research case study' },
      { key: 'a2', chat: 'c2', text: 'I will practise a DCF model' },
    ],
  });
  // We expected this to fail; it passes. Promises carry goal fit from word overlap without a floor.
  it('after a goal change, the promise tied to the old goal loses priority', () => {
    const r = run(promises('Land a UX research internship'));
    expect(r.shown.find((x) => x.kind === 'commitment')?.key).toBe(`commitment:${r.id('a1')}`);
    const r2 = run(promises('Break into investment banking'));
    expect(r2.shown.find((x) => x.kind === 'commitment')?.key).toBe(`commitment:${r2.id('a2')}`);
  });
});

describe('evidence strength', () => {
  const practice = (scenario: string): Spec => ({
    profile: { ...student, focus: ['storytelling'] },
    practice: [
      { key: 'p1', scenario, daysAgo: 2, improve: ['Open with the problem, not your title.'] },
    ],
  });
  it('practice tied to a chosen growth focus outranks the same point without that link', () => {
    const strong = run(practice('introduce-yourself')).trace.find(
      (t) => t.candidate.kind === 'practice',
    )!;
    const weak = run(practice('awkward-pause')).trace.find((t) => t.candidate.kind === 'practice')!;
    expect(strong.score).toBeGreaterThan(weak.score);
  });
  it('a generic skill with only interests behind it never fills an otherwise empty screen', () => {
    const r = run({ profile: student });
    expect(r.shown).toEqual([]);
    expect(r.trace.find((t) => t.candidate.kind === 'skill')?.gate).toBe('below-threshold');
  });
  it('several eligible but low-value items: stays quiet', () => {
    const r = run({
      profile: student,
      people: [
        { ...priya, interests: ['Research'], looking_for: 'Someone to co-host a meetup' },
        { ...jordan, interests: ['Research'] },
      ],
      chats: [{ key: 'c1', person: 'priya', goal: 'Hear about research careers', daysAgo: 40 }],
    });
    expect(r.trace.length).toBeGreaterThan(0);
    expect(r.shown).toEqual([]);
  });
});

describe('recency and completion', () => {
  const reflect = (daysAgo: number): Spec => ({
    profile: student,
    people: [priya],
    chats: [
      {
        key: 'c1',
        person: 'priya',
        goal: 'Learn about research ops',
        daysAgo,
        summary: 'Priya said ops is a good entry point.',
        reflection: null,
      },
    ],
  });
  it('a fresh conversation to reflect on scores higher than a stale one', () => {
    const fresh = run(reflect(1)).trace.find((t) => t.candidate.kind === 'reflect')!;
    const stale = run(reflect(18)).trace.find((t) => t.candidate.kind === 'reflect')!;
    expect(fresh.score).toBeGreaterThan(stale.score);
  });
  it('marking a promise done removes it and changes nothing else', () => {
    const spec = (done: boolean): Spec => ({
      profile: student,
      people: [priya],
      chats: [
        {
          key: 'c1',
          person: 'priya',
          goal: 'Portfolio review',
          daysAgo: 3,
          summary: 'Lead with decisions.',
          reflection: null,
        },
      ],
      actions: [{ key: 'a1', chat: 'c1', text: 'I will send Priya my portfolio link', done }],
    });
    const open = run(spec(false));
    const done = run(spec(true));
    expect(keys(open)).toContain(`commitment:${open.id('a1')}`);
    expect(keys(done)).not.toContain(`commitment:${done.id('a1')}`);
    expect(keys(done)).toEqual(keys(open).filter((k) => !k.startsWith('commitment:')));
  });
  // V2: KNOWN GAP G3 (silence after the chat). V3: fixed with a bounded "did it happen?" prompt.
  it('a planned chat that has just passed prompts capture', () => {
    const r = run({
      profile: student,
      people: [priya],
      chats: [{ key: 'c1', person: 'priya', goal: 'Portfolio review', inDays: -1 }],
    });
    expect(r.shown.length).toBeGreaterThan(0);
  });
});

describe('messy, vague and conflicting input', () => {
  it('sparse notes: offers a reflection, invents no promise', () => {
    const r = run({
      profile: student,
      people: [priya],
      chats: [
        {
          key: 'c1',
          person: 'priya',
          goal: 'Design night',
          daysAgo: 0.2,
          summary: 'figma internships?? dm later',
          reflection: null,
        },
      ],
    });
    expect(kinds(r)).toContain('reflect');
    expect(kinds(r)).not.toContain('commitment');
  });
  // V2: KNOWN GAP G4. V3 requirement (changed): vagueness lowers confidence, not importance; the
  // user's own words stay intact and GRID asks for the missing detail instead of inventing it.
  it('a vague promise ranks below a specific one, keeps the user’s words and asks for detail', () => {
    const r = run({
      profile: student,
      people: [priya, jordan],
      chats: [
        { key: 'c1', person: 'priya', goal: 'Portfolio review', daysAgo: 3 },
        { key: 'c2', person: 'jordan', goal: 'Industry chat', daysAgo: 3 },
      ],
      actions: [
        {
          key: 'a1',
          chat: 'c1',
          text: 'I will send Priya my revised case study by Friday',
          due_hint: 'Friday',
        },
        { key: 'a2', chat: 'c2', text: 'I will follow up' },
      ],
    });
    const s = (k: string) =>
      r.trace.find((t) => t.candidate.key === `commitment:${r.id(k)}`)!.score;
    expect(s('a1')).toBeGreaterThan(s('a2'));
    const vague = r.trace.find((t) => t.candidate.key === `commitment:${r.id('a2')}`)!;
    expect(vague.candidate.why).toContain('“I will follow up”');
    expect(vague.candidate.why).toMatch(/without saying what or when/);
    expect(vague.candidate.title).toBe('You left yourself a follow-up');
    expect(vague.candidate.factors.commitment).toBe(1);
    expect(vague.candidate.penalties.lowConfidence).toBeGreaterThan(0);
  });
  // V2: KNOWN GAP G5. V3: a clear completion signal suppresses it.
  it('does not push a thank-you promise when the follow-up is already marked sent', () => {
    const r = run({
      profile: student,
      people: [priya],
      chats: [
        {
          key: 'c1',
          person: 'priya',
          goal: 'Portfolio review',
          daysAgo: 3,
          followUpDraft: 'Hi Priya,\n\nThanks!',
          followUpSent: true,
        },
      ],
      actions: [{ key: 'a1', chat: 'c1', text: 'I will send Priya a thank-you note' }],
    });
    expect(keys(r)).not.toContain(`commitment:${r.id('a1')}`);
    expect(gateOf(r, `commitment:${r.id('a1')}`)).toBe('already-done');
  });
  it('genuinely ambiguous: asks “Already done?” instead of nudging or hiding', () => {
    const r = run({
      profile: student,
      people: [priya],
      chats: [
        {
          key: 'c1',
          person: 'priya',
          goal: 'Portfolio review',
          daysAgo: 3,
          followUpDraft: 'Hi Priya,\n\nThanks!',
          followUpSent: true,
        },
      ],
      actions: [
        { key: 'a1', chat: 'c1', text: 'I will follow up with Priya about the case study' },
      ],
    });
    const c = r.trace.find((t) => t.candidate.key === `commitment:${r.id('a1')}`)!;
    expect(c.candidate.title).toBe('Already done?');
    expect(c.gate).toBeNull();
  });
  it('duplicate promises never appear twice', () => {
    const r = run({
      profile: student,
      people: [priya],
      chats: [{ key: 'c1', person: 'priya', goal: 'Portfolio review', daysAgo: 3 }],
      actions: [
        { key: 'a1', chat: 'c1', text: 'I will send Priya my portfolio link' },
        { key: 'a2', chat: 'c1', text: 'I will send Priya my portfolio link' },
      ],
    });
    expect(r.shown.filter((x) => x.title.includes('portfolio link'))).toHaveLength(1);
  });
});

/* ---------- Thresholds are design hypotheses. These record what happens on either side. ---------- */
describe('boundaries (current behaviour, not validated values)', () => {
  const chatIn = (d: number) =>
    run({
      profile: student,
      people: [priya],
      chats: [{ key: 'c1', person: 'priya', goal: 'Portfolio review', inDays: d }],
    });
  it('upcoming window: a chat 6.9 days away gets prep; 7.1 days away does not', () => {
    expect(kinds(chatIn(6.9))).toContain('prep');
    expect(kinds(chatIn(7.1))).not.toContain('prep');
  });
  it('after a chat (V2: nothing from 0.6 days): 0.4 days past prep; 0.6 and 2.9 days ask to capture; 3.1 nothing', () => {
    expect(kinds(chatIn(-0.4))).toContain('prep');
    expect(kinds(chatIn(-0.6))).toEqual(['capture']);
    expect(kinds(chatIn(-2.9))).toEqual(['capture']);
    expect(chatIn(-3.1).shown).toEqual([]);
  });

  const promise = (daysAgo: number, history?: Spec['history'], dismissed?: Spec['dismissed']) =>
    run({
      profile: student,
      people: [priya],
      chats: [{ key: 'c1', person: 'priya', goal: 'Portfolio review', daysAgo }],
      actions: [{ key: 'a1', chat: 'c1', text: 'I will send Priya my portfolio link' }],
      history,
      dismissed,
    });
  it('promise age (V2: gone at 30.1 days): fades after 14 days; from 30 days a one-time “Still relevant?”', () => {
    const at = (d: number) => promise(d).trace.find((t) => t.candidate.kind === 'commitment')!;
    expect(at(10).candidate.factors.commitment).toBe(1);
    expect(at(29.9).candidate.factors.commitment).toBeLessThan(1);
    expect(at(29.9).candidate.title).not.toBe('Still relevant?');
    expect(at(30.1).candidate.title).toBe('Still relevant?');
    expect(at(90).candidate.title).toBe('Still relevant?');
  });
  it('“Still relevant?” is asked once; silence is an answer; opening it reaffirms the promise', () => {
    const asked = promise(40, (id, ago) => ({
      [`commitment:${id('a1')}`]: { shown: 1, lastShown: ago(1) },
    }));
    expect(gateOf(asked, `commitment:${asked.id('a1')}`)).toBe('stale-asked');
    const kept = promise(40, (id, ago) => ({
      [`commitment:${id('a1')}`]: { shown: 1, opened: ago(8) },
    }));
    const c = kept.trace.find((t) => t.candidate.key === `commitment:${kept.id('a1')}`)!;
    expect(c.gate).toBeNull();
    expect(c.candidate.title).not.toBe('Still relevant?');
  });
  it(`repetition: shown ${MAX_REPEATS - 1} times without a response stays; ${MAX_REPEATS} times is held`, () => {
    const at = (n: number) =>
      promise(3, (id, ago) => ({ [`commitment:${id('a1')}`]: { shown: n, lastShown: ago(1) } }));
    const below = at(MAX_REPEATS - 1);
    const atLimit = at(MAX_REPEATS);
    expect(gateOf(below, `commitment:${below.id('a1')}`)).toBeNull();
    expect(gateOf(atLimit, `commitment:${atLimit.id('a1')}`)).toBe('repeated');
  });
  it(`acted on: ${ACTED_QUIET_DAYS - 0.1} days ago is held; ${ACTED_QUIET_DAYS + 0.1} days ago can return`, () => {
    const at = (d: number) =>
      promise(3, (id, ago) => ({ [`commitment:${id('a1')}`]: { shown: 1, acted: ago(d) } }));
    const inside = at(ACTED_QUIET_DAYS - 0.1);
    const outside = at(ACTED_QUIET_DAYS + 0.1);
    expect(gateOf(inside, `commitment:${inside.id('a1')}`)).toBe('acted');
    expect(gateOf(outside, `commitment:${outside.id('a1')}`)).toBeNull();
  });
  it('snooze: hidden until the moment it ends, back right after', () => {
    const at = (untilDays: number) =>
      promise(3, undefined, (id) => ({ [`commitment:${id('a1')}`]: untilDays }));
    const still = at(0.01);
    const over = at(-0.01);
    expect(gateOf(still, `commitment:${still.id('a1')}`)).toBe('dismissed');
    expect(gateOf(over, `commitment:${over.id('a1')}`)).toBeNull();
  });

  const tryNext = (daysAgo: number) =>
    run({
      profile: student,
      people: [priya],
      chats: [
        {
          key: 'c1',
          person: 'priya',
          goal: 'Portfolio review',
          daysAgo,
          reflection: { try_next: ['Ask more follow-up questions'], daysAgo },
        },
      ],
    });
  // V3/V4: the "try next" showed at 5.5 days and fell below the quiet line by 6.5 (a side effect of
  // weights, G11). V5: it no longer competes on score at all; with no conversation coming up it
  // waits, at any age, instead of decaying away.
  it('the user\'s own "try next" never decays below a line; with no chat coming up it waits', () => {
    for (const d of [2, 5.5, 6.5, 40])
      expect(tryNext(d).trace.find((t) => t.candidate.kind === 'practice')?.gate).toBe(
        'waiting-for-moment',
      );
  });
  // V3/V4: nothing on the day the rhythm was reached; a reminder only from the next day, because
  // that is when the score happened to cross 1.8 (G10). V5: due on the day it is reached.
  it('user-set rhythm: nothing on day 29, due on day 30, still there on day 31', () => {
    const rhythm = (daysSince: number) =>
      run({
        profile: student,
        people: [{ ...priya, rhythm_days: 30 }],
        chats: [{ key: 'c1', person: 'priya', goal: 'Catch up', daysAgo: daysSince }],
      });
    expect(kinds(rhythm(29))).not.toContain('reconnect');
    expect(kinds(rhythm(30))).toContain('reconnect');
    expect(kinds(rhythm(31))).toContain('reconnect');
  });
});

/* ---------- Investigations (V3): are G7, G9, G11 reproducible policy problems? Not fixed. ---------- */
describe('G7 (V4): after a networking event', () => {
  const fair: Spec = {
    profile: student,
    people: [
      {
        key: 'r1',
        name: 'Lena Park',
        role: 'University recruiter',
        company: 'Shopify',
        met: 'Fall career fair',
        addedDaysAgo: 1,
      },
      {
        key: 'r2',
        name: 'Tom Reyes',
        role: 'Product manager',
        company: 'Wealthsimple',
        met: 'Fall career fair',
        addedDaysAgo: 1,
      },
    ],
    moments: [
      { key: 'm1', kind: 'event', people: ['r1', 'r2'], title: 'Fall career fair', daysAgo: 1 },
    ],
  };
  // V3: reproducible gap, no candidate at all. V4 adds one event-level capture prompt.
  it('one capture prompt for the event, not one per person, and it claims nothing they learned', () => {
    const r = run(fair);
    const ev = r.shown.filter((x) => x.kind === 'event_capture');
    expect(ev).toHaveLength(1);
    expect(r.trace.filter((t) => t.candidate.kind === 'event_capture')).toHaveLength(1);
    expect(ev[0].people).toEqual(['Lena Park', 'Tom Reyes']);
    expect(ev[0].why).toMatch(/Fall career fair/);
    expect(`${ev[0].title} ${ev[0].why}`).not.toMatch(/learn(ed|t)|said|advice|recommend/i);
  });
  it('an event with a written note or a reflection is already captured: nothing', () => {
    const r = run(fair);
    const { w, history } = build(fair, NOW);
    w.moments![0].note = 'Lena said Shopify screens interns on research portfolios, not grades.';
    expect(recommend(w, { now: NOW, history }).shown.some((x) => x.kind === 'event_capture')).toBe(
      false,
    );
    expect(r.shown.some((x) => x.kind === 'event_capture')).toBe(true);
  });
  it('an event with nobody attached is not enough context: nothing', () => {
    const r = run({ ...fair, moments: [{ ...fair.moments![0], people: [] }] });
    expect(r.shown.some((x) => x.kind === 'event_capture')).toBe(false);
  });
  it('the gap is candidate generation, not ranking: one planned chat with someone met there is surfaced', () => {
    const r = run({
      ...fair,
      chats: [{ key: 'c1', person: 'r1', goal: 'Ask how Shopify screens interns', inDays: 3 }],
    });
    expect(kinds(r)).toContain('prep');
  });
});

describe('G9 + G13 (V4): several open promises', () => {
  const many: Spec = {
    profile: student,
    people: [priya, jordan],
    chats: [
      { key: 'c1', person: 'priya', goal: 'Portfolio review', daysAgo: 12 },
      { key: 'c2', person: 'jordan', goal: 'Industry chat', daysAgo: 5 },
    ],
    actions: [
      { key: 'a1', chat: 'c1', text: 'I will rewrite my case study intro' },
      { key: 'a2', chat: 'c1', text: 'I will send Priya my portfolio link' },
      { key: 'a3', chat: 'c2', text: 'I will send Jordan my resume', due_hint: 'this week' },
      { key: 'a4', chat: 'c2', text: 'I will read the article Jordan sent' },
    ],
  };
  // V3: four eligible, one visible, nothing said three more were open (G9); and the on-goal
  // promise to Priya outranked the one due this week, which was hidden (G13).
  it('one commitment recommendation, the other three discoverable with their own evidence', () => {
    const r = run(many);
    const c = r.shown.filter((x) => x.kind === 'commitment');
    expect(c).toHaveLength(1);
    expect(c[0].more).toHaveLength(3);
    for (const m of c[0].more!) {
      expect(m.evidence[0].source).toBe('action');
      expect(gateOf(r, m.key)).toBe('grouped');
    }
  });
  it('the promise due this week is the primary one, ahead of the on-goal undated ones', () => {
    const r = run(many);
    expect(r.shown.find((x) => x.kind === 'commitment')!.key).toBe(`commitment:${r.id('a3')}`);
  });
});

describe('G11 (V5): the user’s own “try next time” is persistent intent', () => {
  const tryNext = (daysAgo: number, shown = 0) =>
    run({
      profile: student,
      people: [priya],
      chats: [
        {
          key: 'c1',
          person: 'priya',
          goal: 'Portfolio review',
          daysAgo,
          reflection: { try_next: ['Ask more follow-up questions'], daysAgo },
        },
      ],
      history: shown
        ? (_id, ago) => ({ [`practice:reflection:${ago(daysAgo)}`]: { shown, lastShown: ago(1) } })
        : undefined,
    });
  const practice = (r: ReturnType<typeof run>) =>
    r.trace.find((t) => t.candidate.kind === 'practice')!;
  // V3/V4: unseen it cleared the line until about day 6; shown once it fell below at day 2 because
  // novelty decayed. Both were side effects of weights, not decisions.
  it('age and earlier impressions no longer retire it: it waits for its moment instead', () => {
    expect(practice(tryNext(6.5)).gate).toBe('waiting-for-moment');
    expect(practice(tryNext(2, 1)).gate).toBe('waiting-for-moment');
  });
});

describe('V3 regression guard: one promise, one mention', () => {
  it('a user-set reconnect that cites an old promise is kept; the bare “Still relevant?” for it is not shown too', () => {
    const r = run({
      profile: student,
      people: [{ ...priya, rhythm_days: 30 }],
      chats: [{ key: 'c1', person: 'priya', goal: 'Mentorship', kind: 'mentorship', daysAgo: 45 }],
      actions: [{ key: 'a1', chat: 'c1', text: 'I will send Priya an update on my applications' }],
    });
    expect(kinds(r)).toEqual(['reconnect']);
    expect(gateOf(r, `commitment:${r.id('a1')}`)).toBe('same-thread');
  });
});
