/* Hints when stuck: one distilled, grounded prompt; a frame with blanks; never a finished answer. */
import { describe, expect, it } from 'vitest';
import { demoWorkspace, emptyWorkspace } from '../src/lib/seed';
import { hintFor } from '../src/lib/practice-help';
import { scenarioById } from '../src/lib/practice';
import type { PracticeSession } from '../src/lib/types';

const ID = '00000000-0000-4000-7000-000000000001';
const coffee = scenarioById('start-coffee-chat')!;
const questions = scenarioById('thoughtful-questions')!;
const now = new Date().toISOString();
const opener = [{ role: 'coach' as const, text: coffee.opener, at: now }];
const kept = (text: string): PracticeSession => ({
  id: crypto.randomUUID(),
  user_id: ID,
  scenario_id: 'start-coffee-chat',
  turns: [...opener, { role: 'you', text, at: now }],
  feedback: null,
  status: 'completed',
  created_at: now,
  completed_at: now,
});

describe('hints when stuck', () => {
  it('distils earlier practice into one question, with what it was based on', () => {
    const w = demoWorkspace(ID, 'Alex');
    w.practice_sessions = [
      kept(
        'Hi Sam, I am moving from operations into product design and wanted to hear how you did it.',
      ),
    ];
    const h = hintFor(w, coffee, opener, null);
    expect(h.prompt?.text).toMatch(/Your move from operations into product design/);
    expect(h.prompt?.text).toMatch(/\?$/);
    expect(h.prompt?.basis).toMatch(/From what you said in practice/);
  });
  it('falls back to the profile, phrased as a question, not a raw field', () => {
    const w = demoWorkspace(ID, 'Alex');
    w.practice_sessions = [];
    const h = hintFor(w, coffee, opener, null);
    expect(h.prompt?.text).toBe(
      'You’re switching fields toward design and product. What made you want to?',
    );
    expect(h.prompt?.text).not.toContain('·');
    expect(h.prompt?.basis).toBe('From your profile');
  });
  it('mid-conversation, the prompt comes from what the partner just said', () => {
    const w = demoWorkspace(ID, 'Alex');
    const turns = [
      ...opener,
      { role: 'you' as const, text: 'Hi.', at: now },
      {
        role: 'coach' as const,
        text: 'Honestly, the biggest shift was learning to say no to good ideas. Does that resonate?',
        at: now,
      },
    ];
    const h = hintFor(w, questions, turns, null);
    expect(h.prompt?.text).toMatch(/said “Honestly, the biggest shift was learning to say no to/);
    expect(h.prompt?.basis).toMatch(/From what .* just said/);
  });
  it('a new user gets a cue, a shape and a frame, and no invented background', () => {
    const h = hintFor(emptyWorkspace(ID), coffee, opener, null);
    expect(h.prompt).toBeNull();
    expect(h.cue.length).toBeGreaterThan(0);
    expect(h.shape).toContain('→');
  });
  it('the example is a frame with blanks, never a finished answer', () => {
    for (const id of [
      'start-coffee-chat',
      'thoughtful-questions',
      'follow-up-after-meeting',
      'reach-out-to-mentor',
    ]) {
      const h = hintFor(demoWorkspace(ID, 'Alex'), scenarioById(id)!, opener, null);
      expect(h.frame).toMatch(/___/);
    }
  });
  it('rehearsing a real chat starts from the learner’s own plan for it', () => {
    const w = demoWorkspace(ID, 'Alex');
    const chat = w.chats.find((c) => c.status === 'prepped' && c.goal)!;
    const h = hintFor(w, coffee, opener, null, chat.id);
    expect(h.prompt?.basis).toBe('From your plan for this chat');
  });
});
