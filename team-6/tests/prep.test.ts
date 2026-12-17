/* Prepare: the plan is sized to the time you have, and Grid's alternatives never repeat yours. */
import { describe, expect, it } from 'vitest';
import { allAI, nextAngle, originOf, timePlan, topicOf, whenLabel } from '../src/lib/prep';

describe('Prepare', () => {
  it('splits the conversation into open, ask and close that add up to the time you have', () => {
    for (const d of [15, 30, 45, 60]) {
      const p = timePlan(d, 3);
      expect(p.open + p.ask + p.close).toBe(d);
      expect(p.marks).toEqual([0, p.open, p.open + p.ask, d]);
    }
    expect(timePlan(30, 2).room).toBe(4);
  });

  it('reads the topic out of the goal', () => {
    expect(topicOf('Ask Grace how new designers build judgement', 'Grace Chen')).toBe(
      'how new designers build judgement',
    );
    expect(topicOf('Understand how PMs choose which problems to work on.')).toBe(
      'how PMs choose which problems to work on',
    );
  });

  it('offers another angle that is not already in the plan or already skipped', () => {
    const goal = 'Ask Grace how new designers build judgement';
    const a = nextAngle(goal, 'Grace Chen', 'Design director', [])!;
    const b = nextAngle(goal, 'Grace Chen', 'Design director', [a.text])!;
    const c = nextAngle(goal, 'Grace Chen', 'Design director', [a.text], [b.text])!;
    expect(new Set([a.text, b.text, c.text]).size).toBe(3);
    expect(a.why.length).toBeGreaterThan(0);
  });

  it('keeps provenance aligned with the questions', () => {
    const prep = {
      objective: 'x',
      why_this_person: 'y',
      opener: 'o',
      questions: [
        { text: 'a', why: '' },
        { text: 'b', why: '' },
      ],
      topics_to_avoid: [],
      close_with_ask: 'c',
      callbacks_to_last_chat: [],
    };
    expect(originOf(prep, null)).toEqual(allAI(prep));
    expect(
      originOf(prep, { opener: 'edited', close: 'ai', questions: ['yours'] }).questions,
    ).toEqual(['yours', 'ai']);
  });

  it('says when, in words', () => {
    const now = new Date('2026-11-25T12:00:00Z').getTime();
    expect(whenLabel(new Date(now + 2 * 86400000).toISOString(), now).label).toBe('In 2 days');
    expect(whenLabel(new Date(now - 5 * 86400000).toISOString(), now).past).toBe(true);
    expect(whenLabel(null, now).label).toBe('No date yet');
  });
});
