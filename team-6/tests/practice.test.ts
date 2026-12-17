/* Practice redesign: the debrief notices rather than grades, every observation is tied to the
   learner's own words, and only what the learner keeps becomes part of GRID. */
import { describe, expect, it } from 'vitest';
import {
  asksQuestion,
  holdFor,
  replyPhase,
  RECEIPT_MS,
  thinkingFloor,
  isQuoteFrom,
  mockReply,
  observe,
  scenarioById,
  SCENARIOS,
} from '../src/lib/practice';
import { intentions, recommend, verifyEvidence } from '../src/lib/recommend';
import { build } from '../evals/build';
import type { PracticeTurn } from '../src/lib/types';

const at = '2026-11-20T10:00:00.000Z';
const coffee = scenarioById('start-coffee-chat')!;
const convo = (...lines: string[]): PracticeTurn[] => [
  { role: 'coach', text: coffee.opener, at },
  ...lines.flatMap((l, i) => [
    { role: 'you' as const, text: l, at },
    { role: 'coach' as const, text: coffee.script[Math.min(i, coffee.script.length - 1)], at },
  ]),
];
const JUDGING =
  /\b(great|good job|excellent|well done|perfect|wrong|bad|poor|failed|passed|score|should have|you need to)\b/i;

describe('the debrief notices; it does not grade', () => {
  it('every moment quotes the learner’s own turn, word for word', () => {
    const t = convo(
      'Hi! Thanks so much for making time. I am moving from operations into product design and wanted to hear how you made the switch.',
      'That makes sense. What did you have to unlearn when you switched?',
    );
    const fb = observe(coffee, t);
    expect(fb.moments!.length).toBeGreaterThan(0);
    for (const m of fb.moments!) {
      expect(t[m.turn].role).toBe('you');
      expect(isQuoteFrom(t[m.turn].text, m.quote)).toBe(true);
    }
  });
  it('no praise words, no scores, no verdicts', () => {
    const fb = observe(
      coffee,
      convo('Hi, thanks for your time. How did you get into product?', 'Why that team?'),
    );
    expect([fb.summary, ...fb.moments!.map((m) => m.note)].join(' ')).not.toMatch(JUDGING);
    expect(fb.strengths).toEqual([]);
    expect(fb.improve).toEqual([]);
  });
  it('the audit case: an indirect question and a stated reason are recognised, not flagged as missing', () => {
    // The old review told this learner to "ask a question" and "say why you asked for the time".
    const line =
      'Hi! Thanks so much for making time. I am moving from operations into product design and wanted to hear how you made the switch.';
    expect(asksQuestion(line)).toBe(true);
    const fb = observe(coffee, convo(line));
    expect(fb.moments![0].note).toMatch(/thanking them and saying why/);
    expect(fb.next.join(' ')).not.toMatch(/open first question/);
    expect(fb.next.join(' ')).not.toMatch(/Thank them and say why|hoping to learn/);
  });
  it('a long turn is noted as where it got harder, with its length, not a judgement', () => {
    const long = Array.from({ length: 90 }, (_, i) => `word${i}`).join(' ');
    const fb = observe(coffee, convo('Thanks for meeting me.', long));
    const h = fb.moments!.find((m) => m.kind === 'harder')!;
    expect(h.note).toMatch(/about 90 words/);
  });
  it('walkthrough case: no trivial echoes, no word-count “answers”, no opener quoted twice', () => {
    // From the browser walkthrough: "point" was reported as picked up, a handed-back question was
    // described as an answer "with 12 words", and the opener was quoted as both opener and question.
    const t: PracticeTurn[] = [
      { role: 'coach', text: coffee.opener, at },
      {
        role: 'you',
        text: 'Hi Sam, thanks so much for making time. I am moving from operations into product design and wanted to hear how you made the switch.',
        at,
      },
      { role: 'coach', text: 'Sure, happy to talk about that. Where would you like to start?', at },
      {
        role: 'you',
        text: 'That makes sense. What did you have to unlearn when you switched?',
        at,
      },
      {
        role: 'coach',
        text: 'We have a few minutes left. Is there anything specific I can point you to?',
        at,
      },
      {
        role: 'you',
        text: 'Could you point me to one portfolio you think shows judgement well?',
        at,
      },
    ];
    const notes = observe(coffee, t).moments!;
    expect(notes.map((m) => m.note).join(' ')).not.toMatch(/“point”|answered with \d+ words/);
    const quotedTurns = notes.map((m) => m.turn);
    expect(new Set(quotedTurns).size).toBe(quotedTurns.length);
    expect(notes.find((m) => /handed the conversation/.test(m.note))!.turn).toBe(3);
  });
  it('a written message with paragraphs still gets observations that pass the grounding check', () => {
    // From the walkthrough: clipped quotes are one line, the message had blank lines, and the
    // exact-match guard dropped every observation.
    const mira = scenarioById('follow-up-after-meeting')!;
    const msg =
      'Hi Mira,\n\nThanks again for yesterday. What you said about saying no to good ideas stuck with me.\n\nAlex';
    const t: PracticeTurn[] = [
      { role: 'coach', text: mira.opener, at },
      { role: 'you', text: msg, at },
    ];
    const moments = observe(mira, t).moments!;
    expect(moments.length).toBeGreaterThan(0);
    for (const m of moments) expect(isQuoteFrom(t[m.turn].text, m.quote)).toBe(true);
    expect(isQuoteFrom(msg, 'Thanks again for yesterday, and')).toBe(false);
    // A message is not a conversation: no "why you wanted to talk".
    expect(moments[0].note).toBe('Your message starts by thanking them.');
    expect(observe(mira, t).summary).toBe('1 message to Mira.');
  });
  it('an intention about length gets its evidence: the longest turn, in words and rough seconds', () => {
    // Walkthrough: "Tell my story in 30 seconds" with a 68-word story got no observation about length.
    const story = Array.from({ length: 68 }, (_, i) => `w${i}`).join(' ');
    const fb = observe(
      coffee,
      convo('Thanks for meeting me.', story),
      'Tell my story in 30 seconds',
    );
    const m = fb.moments!.find((x) => /longest turn/.test(x.note))!;
    expect(m.note).toMatch(/about 68 words, roughly 25 seconds/);
    expect(m.note).not.toMatch(JUDGING);
    // Without that intention, no length note under the threshold.
    expect(
      observe(coffee, convo('Thanks for meeting me.', story)).moments!.some((x) =>
        /longest/.test(x.note),
      ),
    ).toBe(false);
  });
  it('the learner’s chosen focus comes first among things to try', () => {
    const fb = observe(coffee, convo('Hi there.'), 'Pause before answering');
    expect(fb.next[0]).toBe('Pause before answering');
    expect(fb.focus).toBe('Pause before answering');
  });
  it('nothing said, nothing noticed', () => {
    expect(observe(coffee, [{ role: 'coach', text: coffee.opener, at }]).moments).toEqual([]);
  });
  it('the partner never coaches during the conversation', () => {
    expect(mockReply(coffee, convo('Hello.')).hint).toBeNull();
  });
});

describe('the library', () => {
  it('writing tasks are written, not roleplayed out loud', () => {
    for (const id of ['follow-up-after-meeting', 'reach-out-to-mentor', 'maintain-relationship'])
      expect(scenarioById(id)!.mode).toBe('written');
  });
  it('every scenario has a partner name and a place in the life of a conversation', () => {
    for (const s of SCENARIOS) {
      expect(s.partner.length).toBeGreaterThan(1);
      expect(['before', 'opening', 'during', 'after']).toContain(s.stage);
    }
  });
});

describe('only what the learner keeps becomes part of GRID', () => {
  const NOW = Date.parse('2026-11-20T15:00:00-05:00');
  const spec = {
    profile: {
      name: 'Maya',
      stage: 'Student',
      goals: ['Land a role'],
      goal: 'Land a UX research internship',
    },
    people: [{ key: 'priya', name: 'Priya Shah', role: 'UX researcher', company: 'Shopify' }],
    chats: [{ key: 'next', person: 'priya', goal: 'Portfolio review', inDays: 2 }],
  };
  const withSession = (keep: string[], next: string[] = ['Ask about her team']) => {
    const { w } = build(spec, NOW);
    w.practice_sessions = [
      {
        id: '00000000-0000-4000-9000-0000000000f1',
        user_id: w.profile.id,
        scenario_id: 'chat:' + w.people[0].id,
        chat_id: w.chats[0].id,
        person_id: w.people[0].id,
        turns: [],
        feedback: {
          summary: '',
          strengths: [],
          improve: [],
          next,
          self: { feeling: 'okay', keep, note: '' },
        },
        status: 'completed',
        created_at: new Date(NOW - 86400000).toISOString(),
        completed_at: new Date(NOW - 86400000).toISOString(),
      },
    ];
    return w;
  };
  it('a kept note becomes an intention and surfaces before the next chat with that person', () => {
    const w = withSession(['Pause before answering the hard question']);
    expect(intentions(w).map((i) => i.text)).toContain('Pause before answering the hard question');
    const r = recommend(w, { now: NOW });
    const shown = r.shown.find((x) => x.key.startsWith('intention:'))!;
    expect(shown.whyNow).toMatch(/You see Priya again/);
    expect(shown.evidence.every((e) => verifyEvidence(w, e))).toBe(true);
  });
  it('suggestions the learner did not keep are not intentions', () => {
    const w = withSession([], ['Ask about her team']);
    expect(intentions(w)).toEqual([]);
  });
  it('deleting the session removes what it kept', () => {
    const w = withSession(['Pause before answering the hard question']);
    w.practice_sessions = [];
    expect(intentions(w)).toEqual([]);
  });
});

describe('length evidence for a length intention survives a one-turn conversation', () => {
  it('a single story turn gets the word count, not a generic opener note', () => {
    // Audit: "Tell my story in 30 seconds" with one 25-word turn showed only "You opened by saying
    // why you wanted to talk", which was neither the evidence asked for nor accurate.
    const intro = scenarioById('introduce-yourself')!;
    const line =
      "I'm Alex. I spent four years in operations, fixing scheduling tools nobody liked, and now I'm moving into product design. What got you into design?";
    const fb = observe(
      intro,
      [
        { role: 'coach', text: intro.opener, at },
        { role: 'you', text: line, at },
      ],
      'Tell my story in 30 seconds',
    );
    const notes = fb.moments!.map((m) => m.note).join(' ');
    expect(notes).toMatch(/about 25 words, roughly 10 seconds/);
    expect(notes).not.toMatch(/why you wanted to talk/);
  });
  it('saying where you are heading is not described as saying why you wanted to talk', () => {
    const fb = observe(coffee, convo("Hi, I'm moving into product design."));
    expect(fb.moments![0].note).toBe('You opened by saying where you’re heading.');
  });
});

describe('reply rhythm: a human beat, then real latency', () => {
  it('stages: receipt, reading, thinking, then slow and stalled by elapsed time', () => {
    expect(replyPhase(0)).toBe('received');
    expect(replyPhase(RECEIPT_MS)).toBe('reading');
    expect(replyPhase(1300)).toBe('thinking');
    expect(replyPhase(5000)).toBe('slow');
    expect(replyPhase(13000)).toBe('stalled');
  });
  it('the partner always takes a short beat, a little longer for longer turns, and bounded', () => {
    expect(thinkingFloor('Hi.')).toBe(1625);
    expect(thinkingFloor(Array(30).fill('word').join(' '))).toBe(2350);
    expect(thinkingFloor(Array(300).fill('word').join(' '))).toBe(2800);
  });
  it('a reply that is already back waits for the beat; a slow reply is never padded', () => {
    expect(holdFor(300, 1625)).toBe(1325);
    expect(holdFor(2500, 1625)).toBe(0);
  });
});

describe('the partner listens: interview prep', () => {
  const said = [
    'Hi Priya, I have an interview next week for a UX researcher role and wanted to talk about how I am preparing',
    'It is the second round with the hiring manager',
    'I am a bit nervous about the portfolio part',
    'Probably my onboarding study, because it changed the signup flow',
    'Not yet, I always freeze when they ask tell me about a time',
    'Okay thanks, that really helps',
  ];
  const run = () => {
    const turns: PracticeTurn[] = [{ role: 'coach', text: coffee.opener, at }];
    const replies: string[] = [];
    for (const t of said) {
      turns.push({ role: 'you', text: t, at });
      const r = mockReply(coffee, turns).reply;
      replies.push(r);
      turns.push({ role: 'coach', text: r, at });
    }
    return { turns, replies };
  };
  it('answers what was said, once per topic, and never repeats itself', () => {
    const { replies } = run();
    expect(replies[0]).toMatch(/interview/i);
    expect(replies[1]).toMatch(/how you think/);
    expect(replies.some((r) => /portfolio|project/i.test(r))).toBe(true);
    expect(new Set(replies).size).toBe(replies.length);
    expect(replies.at(-1)).toMatch(/Good luck/);
  });
  it('ends with concrete next steps for the interview', () => {
    const fb = observe(coffee, run().turns);
    expect(fb.prep?.for).toBe('your interview');
    expect(fb.prep!.steps.length).toBeGreaterThanOrEqual(3);
    expect(fb.prep!.steps.length).toBeLessThanOrEqual(5);
  });
  it('no interview, no prep list', () => {
    expect(
      observe(coffee, convo('Hi, I wanted to learn how you got into design.')).prep,
    ).toBeNull();
  });
});

describe('spoken questions without a question mark', () => {
  it('a covered topic asked again gets an answer, not a topic change', () => {
    const turns: PracticeTurn[] = [
      { role: 'coach', text: coffee.opener, at },
      { role: 'you', text: 'I have an interview on Friday and want questions to ask them', at },
      { role: 'coach', text: 'x', at },
      { role: 'you', text: 'what should I ask them at the end', at },
    ];
    expect(mockReply(coffee, turns).reply).toMatch(/Bring two questions/);
    turns.push(
      { role: 'coach', text: 'x', at },
      { role: 'you', text: 'so what should I ask them', at },
    );
    expect(mockReply(coffee, turns).reply).toMatch(/first three months/);
  });
});
