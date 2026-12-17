import { describe, expect, it } from 'vitest';
import { demoWorkspace, emptyWorkspace } from '../src/lib/seed';
import { composeGrounded, detectIntent, retrieve, suggestedPrompts } from '../src/lib/ai/retrieval';
import { gridInsights, isDismissed } from '../src/lib/insights';
import { learningProgress, opportunitiesFor, recommendSkills } from '../src/lib/learning';
import {
  mockFeedback,
  mockReply,
  scenarioById,
  scenarioForChat,
  SCENARIOS,
} from '../src/lib/practice';
import type { PracticeSession, Workspace } from '../src/lib/types';
import { daysOverdue, reconnects } from '../src/lib/circle';

const ID = '00000000-0000-4000-7000-000000000001';
const now = new Date('2026-10-19T12:00:00Z').getTime();
const base = () => demoWorkspace(ID, 'Alex');
const withSession = (w: Workspace): Workspace => ({
  ...w,
  practice_sessions: [
    {
      id: 'aaaaaaaa-0000-4000-8000-000000000001',
      user_id: ID,
      scenario_id: 'start-coffee-chat',
      turns: [
        { role: 'coach', text: 'Hi', at: '2026-10-18T10:00:00Z' },
        {
          role: 'you',
          text: 'Thanks for making time. I wanted to ask how you chose your first product role?',
          at: '2026-10-18T10:01:00Z',
        },
      ],
      feedback: {
        summary: 'Short session.',
        strengths: ['You asked a question.'],
        improve: ['State your purpose in one sentence.'],
        next: ['Try again'],
      },
      status: 'completed',
      created_at: '2026-10-18T10:00:00Z',
      completed_at: '2026-10-18T10:05:00Z',
    } satisfies PracticeSession,
  ],
});

describe('Ask Grid intent routing', () => {
  const w = base();
  it.each([
    ['How did my last practice session go?', 'practice_review'],
    ['What should I improve before my next coffee chat?', 'improve_before_chat'],
    ["Who haven't I connected with recently?", 'drifting'],
    ['What did I discuss with Jordan last time?', 'last_conversation'],
    ['What skills should I learn as a product designer?', 'skills'],
    ['Find workshops relevant to my career goals.', 'opportunities'],
    ['Help me prepare for my meeting tomorrow.', 'prepare'],
    ['Who in my network has experience with AI?', 'who_knows'],
    ['What have I learned from my recent conversations?', 'learned'],
    ['What should I focus on this week?', 'focus'],
  ])('%s → %s', (q, intent) => {
    expect(detectIntent(q, w).intent).toBe(intent);
  });
  it('finds people by first name and uses scope when no name is given', () => {
    expect(detectIntent('What did I discuss with Jordan last time?', w).people[0]?.name).toBe(
      'Jordan Lee',
    );
    const sam = w.people.find((p) => p.name === 'Sam Kim')!;
    expect(detectIntent('Summarise my notes', w, { type: 'person', id: sam.id }).intent).toBe(
      'summarize_notes',
    );
  });
});

describe('Ask Grid grounding', () => {
  it('never invents a practice session', () => {
    // A workspace with no practice at all (the sample data now ships with practice sessions).
    const w = { ...base(), practice_sessions: [] };
    const r = retrieve(
      w,
      'How did my last practice round go?',
      'practice_review',
      [],
      undefined,
      now,
    );
    expect(r.records).toHaveLength(0);
    expect(r.facts[0]).toMatch(/No completed practice sessions/);
    const a = composeGrounded(w, 'How did my last practice round go?', 'practice_review', r, now);
    expect(a.empty).toBe(true);
    expect(a.title).toBe('No practice sessions yet');
  });
  it('reviews the latest session from its own feedback, with a source link', () => {
    const w = withSession(base());
    const r = retrieve(
      w,
      'How did my last practice round go?',
      'practice_review',
      [],
      undefined,
      now,
    );
    expect(r.records[0]).toMatchObject({
      type: 'practice',
      href: expect.stringContaining('/app/learn?session='),
    });
    const a = composeGrounded(w, 'q', 'practice_review', r, now);
    expect(a.title).toContain('Starting a coffee chat');
    expect(a.sections.map((s) => s.heading)).toEqual([
      'What went well',
      'Areas to improve',
      'Recommended next steps',
    ]);
    expect(r.actions[0]).toMatchObject({ label: 'Practice again', primary: true });
  });
  it('answers "last conversation" from the debrief and links the chat', () => {
    const w = base();
    const { intent, people } = detectIntent('What did I discuss with Jordan last time?', w);
    const r = retrieve(w, 'q', intent, people, undefined, now);
    const chat = w.chats.find((c) => c.person_id === people[0].id && c.status === 'debriefed')!;
    expect(r.records.some((x) => x.type === 'chat' && x.id === chat.id)).toBe(true);
    const a = composeGrounded(w, 'q', intent, r, now);
    expect(a.summary).toBe(chat.debrief_json!.summary);
  });
  it('lists drifting people from recorded interactions only', () => {
    // The sample data is dated relative to today, so this uses today, not the fixed date above.
    const today = Date.now();
    const w = base();
    const r = retrieve(w, 'q', 'drifting', [], undefined, today);
    // Exactly the people past the rhythm you set, most overdue first: the same list Home uses.
    expect(r.records.map((x) => x.title)).toEqual(
      reconnects(w, 6, today).map((x) => x.person.name),
    );
    expect(r.records.length).toBeGreaterThan(0);
    for (const fact of r.facts) expect(fact).toMatch(/past their \d+-day rhythm/);
    // Nobody within their rhythm is listed.
    for (const p of w.people)
      if (daysOverdue(p, w, today) <= 0)
        expect(r.records.map((x) => x.title)).not.toContain(p.name);
  });
  it('says plainly that opportunities are not live listings', () => {
    const w = base();
    const r = retrieve(w, 'workshops', 'opportunities', [], undefined, now);
    expect(r.facts.at(-1)).toMatch(/no live events source/);
    expect(composeGrounded(w, 'workshops', 'opportunities', r, now).title).toMatch(
      /not live listings/,
    );
  });
  it('returns an honest empty answer for unmatched searches', () => {
    const w = base();
    const r = retrieve(w, 'zebra quantum', 'search', [], undefined, now);
    expect(r.records).toHaveLength(0);
    expect(composeGrounded(w, 'zebra quantum', 'search', r, now).title).toMatch(/Nothing matched/);
  });
  it('tailors suggested prompts to scope', () => {
    const w = base();
    const sam = w.people.find((p) => p.name === 'Sam Kim')!;
    expect(suggestedPrompts(w, { type: 'person', id: sam.id })[0]).toContain('Sam');
    expect(suggestedPrompts(withSession(w), undefined, now)).toContain(
      'How did my last practice session go?',
    );
  });
});

describe('Grid Insights', () => {
  it('ranks upcoming conversations and unsent follow-ups near the top, with evidence', () => {
    const list = gridInsights(base(), now);
    expect(list.length).toBeGreaterThan(3);
    expect(list[0].kind).toBe('conversation');
    for (const i of list) {
      expect(i.why.length).toBeGreaterThan(5);
      expect(i.action.href).toMatch(/^\/app/);
    }
  });
  it('respects dismissals and snoozes', () => {
    const w = base();
    const first = gridInsights(w, now)[0];
    const dismissed: Workspace = {
      ...w,
      profile: { ...w.profile, dismissed: { [first.id]: 'never' } },
    };
    expect(gridInsights(dismissed, now).some((i) => i.id === first.id)).toBe(false);
    const snoozed: Workspace = {
      ...w,
      profile: { ...w.profile, dismissed: { [first.id]: new Date(now + 86400000).toISOString() } },
    };
    expect(isDismissed(snoozed, first.id, now)).toBe(true);
    expect(isDismissed(snoozed, first.id, now + 2 * 86400000)).toBe(false);
  });
  it('shows setup guidance instead of fabricated insights for an empty workspace', () => {
    const list = gridInsights(emptyWorkspace(ID), now);
    expect(list.every((i) => i.kind === 'setup')).toBe(true);
    expect(list[0].action.href).toBe('/app/connect?add=1');
  });
  it('builds on the latest practice feedback', () => {
    const list = gridInsights(withSession(base()), now);
    const p = list.find((i) => i.kind === 'practice')!;
    expect(p.body).toContain('State your purpose in one sentence.');
    expect(p.action.href).toBe('/app/learn?practice=start-coffee-chat');
  });
});

describe('Learning', () => {
  it('explains every recommendation with the tags that caused it', () => {
    const recs = recommendSkills(base().profile, 4);
    expect(recs[0].matched.length).toBeGreaterThan(0);
    expect(recs[0].why).toMatch(/^Suggested because you chose/);
  });
  it('opportunities are explicitly not live', () => {
    const o = opportunitiesFor(base().profile);
    expect(o.live).toBe(false);
    expect(o.items.length).toBeGreaterThan(0);
  });
  it('progress counts practice and reflection, not streaks', () => {
    const p = learningProgress(withSession(base()));
    expect(p.sessions).toHaveLength(1);
    expect(p.skills).toEqual([{ skill: 'Opening a conversation', n: 1 }]);
    expect(p.reflections).toBeGreaterThan(0);
  });
});

describe('Practice coach (mock)', () => {
  const s = scenarioById('thoughtful-questions')!;
  // Practice redesign (22 Nov): the partner no longer coaches mid-conversation (the old nudge was
  // often wrong and turned practice into a test), and the debrief quotes moments instead of lists.
  it('follows the script and never coaches mid-conversation', () => {
    const r = mockReply(s, [
      { role: 'coach', text: s.opener, at: 'x' },
      { role: 'you', text: 'Interesting. I agree with that.', at: 'x' },
    ]);
    expect(r.reply).toBe(s.script[0]);
    expect(r.hint).toBeNull();
  });
  it('the debrief only describes what the learner said, quoting it', () => {
    const turns = [
      { role: 'coach' as const, text: s.opener, at: 'x' },
      {
        role: 'you' as const,
        text: 'Why does a messy problem tell you more than a resume? When did that last change your mind?',
        at: 'x',
      },
    ];
    const fb = mockFeedback(s, turns);
    for (const m of fb.moments || [])
      expect(turns[m.turn].text).toContain(m.quote.replace(/…$/, ''));
    expect(fb.strengths).toEqual([]);
  });
  it('builds a rehearsal scenario for a specific chat', () => {
    const w = base();
    const sc = scenarioForChat(w.people[0], 'Learn how you prepare');
    expect(sc.id).toBe(`chat:${w.people[0].id}`);
    expect(sc.rubric[0]).toContain('Learn how you prepare');
    expect(SCENARIOS.length).toBe(7);
  });
});
