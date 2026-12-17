/* The Learn landing page model: what "now", "continue" and "history" show is grounded in what the
   learner did or chose, a newcomer gets a different page, and an empty "now" is allowed. */
import { describe, expect, it } from 'vitest';
import { demoWorkspace, emptyWorkspace } from '../src/lib/seed';
import { learnModel } from '../src/lib/learn';
import type { Chat, Person, PracticeSession, Workspace } from '../src/lib/types';

const ID = '00000000-0000-4000-7000-000000000001';
const now = Date.now();
const iso = (days: number) => new Date(now + days * 86400000).toISOString();
const session = (over: Partial<PracticeSession>): PracticeSession => ({
  id: crypto.randomUUID(),
  user_id: ID,
  scenario_id: 'start-coffee-chat',
  turns: [
    { role: 'coach', text: 'Hi', at: iso(-1) },
    { role: 'you', text: 'Thanks for making time.', at: iso(-1) },
  ],
  feedback: null,
  status: 'completed',
  created_at: iso(-1),
  completed_at: iso(-1),
  ...over,
});
const fresh = (): Workspace => emptyWorkspace(ID);
const person: Person = {
  ...(demoWorkspace(ID).people[0] as Person),
  id: 'p-grace',
  name: 'Grace Chen',
};
const chat = (days: number): Chat => ({
  ...(demoWorkspace(ID).chats[0] as Chat),
  id: 'c-grace',
  person_id: 'p-grace',
  status: 'prepped',
  goal: 'Ask how new designers build judgement',
  scheduled_at: iso(days),
});

describe('Learn landing model', () => {
  it('1. new user: newcomer page, nothing invented in "now", no history', () => {
    const m = learnModel(fresh(), now);
    expect(m.newcomer).toBe(true);
    expect(m.now).toEqual([]);
    expect(m.last).toBeNull();
    expect(m.history).toEqual([]);
  });

  it('2. returning user: last kept session, history by month, practised areas as counts', () => {
    const w = fresh();
    w.practice_sessions = [
      session({ completed_at: iso(-10), created_at: iso(-10), scenario_id: 'introduce-yourself' }),
      session({ completed_at: iso(-2), created_at: iso(-2) }),
    ];
    const m = learnModel(w, now);
    expect(m.newcomer).toBe(false);
    expect(m.last?.completed_at).toBe(iso(-2));
    expect(m.history.flatMap((h) => h.sessions)).toHaveLength(2);
    expect(m.areas.every((a) => Number.isInteger(a.n))).toBe(true);
    expect(m.done['start-coffee-chat'].n).toBe(1);
  });

  it('3. unfinished session comes first, with a resume link; an opened-and-left room does not', () => {
    const w = fresh();
    const open = session({ status: 'active', completed_at: null });
    const empty = session({
      status: 'active',
      completed_at: null,
      scenario_id: 'awkward-pause',
      turns: [{ role: 'coach', text: 'Hi', at: iso(0) }],
    });
    w.practice_sessions = [open, empty];
    const m = learnModel(w, now);
    expect(m.now[0]).toMatchObject({ kind: 'resume', turns: 1 });
    expect(m.now[0].href).toContain('practice=start-coffee-chat');
    expect(m.now.filter((x) => x.kind === 'resume')).toHaveLength(1);
    expect(m.done['start-coffee-chat'].active).toBe(true);
  });

  it('4. a kept "try next time" surfaces with where it came from, and goes when hidden', () => {
    const w = fresh();
    const kept = session({
      feedback: {
        summary: '',
        strengths: [],
        improve: [],
        next: [],
        self: { feeling: 'okay', keep: ['Stop apologising before I start'], note: '' },
      },
    });
    w.practice_sessions = [kept];
    const m = learnModel(w, now);
    const note = m.now.find((x) => x.kind === 'note');
    expect(note).toMatchObject({ kind: 'note', note: { text: 'Stop apologising before I start' } });
    expect(note && note.kind === 'note' && note.scenario?.id).toBe('start-coffee-chat');
    w.profile.dismissed = { 'intention:stop-apologising-before-i-start': 'never' };
    expect(learnModel(w, now).now.find((x) => x.kind === 'note')).toBeUndefined();
  });

  it('5. upcoming conversation within two weeks, carrying only notes tied to that person', () => {
    const w = fresh();
    w.people = [person];
    w.chats = [chat(5)];
    w.practice_sessions = [
      session({
        person_id: 'p-grace',
        scenario_id: 'chat:p-grace',
        feedback: {
          summary: '',
          strengths: [],
          improve: [],
          next: [],
          self: { feeling: null, keep: ['Ask about her first critique'], note: '' },
        },
      }),
      session({
        feedback: {
          summary: '',
          strengths: [],
          improve: [],
          next: [],
          self: { feeling: null, keep: ['Pause before answering'], note: '' },
        },
      }),
    ];
    const m = learnModel(w, now);
    const up = m.now.find((x) => x.kind === 'upcoming');
    expect(up && up.kind === 'upcoming' && up.notes.map((n) => n.text)).toEqual([
      'Ask about her first critique',
    ]);
    // The unrelated note is not attached to Grace; it stands on its own.
    expect(m.now.some((x) => x.kind === 'note' && x.note.text === 'Pause before answering')).toBe(
      true,
    );
    // Too far away, or already past: not "now".
    w.chats = [chat(20)];
    expect(learnModel(w, now).now.some((x) => x.kind === 'upcoming')).toBe(false);
    w.chats = [chat(-1)];
    expect(learnModel(w, now).now.some((x) => x.kind === 'upcoming')).toBe(false);
  });

  it('6. nothing worth surfacing: "now" is empty rather than filled with a generic pick', () => {
    const w = fresh();
    w.practice_sessions = [session({})];
    const m = learnModel(w, now);
    expect(m.newcomer).toBe(false);
    expect(m.now).toEqual([]);
    expect(m.revisit).toBeNull();
  });

  it('a revisit is offered only when the learner said a session felt rough', () => {
    const w = fresh();
    const rough = session({
      completed_at: iso(-6),
      created_at: iso(-6),
      scenario_id: 'awkward-pause',
      feedback: {
        summary: '',
        strengths: [],
        improve: [],
        next: [],
        self: { feeling: 'rough', keep: [], note: '' },
      },
    });
    w.practice_sessions = [rough, session({})];
    expect(learnModel(w, now).revisit?.session.id).toBe(rough.id);
    rough.feedback!.self!.feeling = 'good';
    expect(learnModel(w, now).revisit).toBeNull();
  });

  it('a learning goal the user picked is offered, pointing at a practice for it', () => {
    const w = demoWorkspace(ID, 'Alex');
    const goals = learnModel(w, now).now.filter((x) => x.kind === 'goal');
    for (const g of goals) expect(g.kind === 'goal' && g.href).toContain('practice=');
    expect(goals.length).toBe(
      (w.profile.learning?.goals || []).filter((id) => goals.some((g) => g.key === `goal:${id}`))
        .length,
    );
  });
});
