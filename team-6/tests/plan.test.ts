/* Plan a chat: ideas read right for any person, and what you owe them comes first. */
import { describe, expect, it } from 'vitest';
import { demoWorkspace } from '../src/lib/seed';
import { datePresets, goalCheck, goalIdeas, personContext, sameName } from '../src/lib/plan';

const w = demoWorkspace('00000000-0000-4000-7000-000000000001', 'Alex');
const sam = w.people.find((p) => p.name === 'Sam Kim')!;

describe('Plan a chat', () => {
  it('reads correctly with and without a name, and with a list-shaped career goal', () => {
    const named = goalIdeas('coffee', {
      name: 'Sam Kim',
      role: 'Senior product designer',
      careerGoal: 'Switch careers, Find mentors',
    });
    expect(named).toContain('Learn how Sam became a senior product designer');
    expect(named).toContain('Get one piece of advice on how to switch careers');
    const anon = goalIdeas('coffee', {});
    for (const g of anon) expect(g).not.toMatch(/\bthem got\b|\bundefined\b|\(\)/);
    expect(goalIdeas('informational', { role: 'Engineer' })[0]).toMatch(/as an engineer$/);
    expect(goalIdeas('coffee', { name: 'Lena', role: 'UX researcher' })[0]).toBe(
      'Learn how Lena became a UX researcher',
    );
  });

  it('puts a promise you still owe first, without the deadline', () => {
    const ideas = goalIdeas('check_in', {
      name: 'Sam Kim',
      owed: 'I will share my portfolio draft next week',
    });
    expect(ideas[0]).toBe('Share my portfolio draft and get Sam’s take');
  });

  it('shows only your own records about the person', () => {
    const ctx = personContext(w, sam.id);
    expect(ctx.chats).toBeGreaterThan(0);
    expect(ctx.owed.every((a) => a.owner === 'me' && !a.done && a.person_id === sam.id)).toBe(true);
  });

  it('catches a person you already have while you type', () => {
    expect(sameName(w, ' sam kim ')?.id).toBe(sam.id);
    expect(sameName(w, 'Sa')).toBeNull();
  });

  it('nudges a vague goal and accepts a specific one', () => {
    expect(goalCheck('networking').state).toBe('vague');
    expect(goalCheck('Learn how PMs choose which problems to work on').state).toBe('ok');
    expect(goalCheck('').state).toBe('empty');
  });

  it('offers quick dates as local datetime values', () => {
    const p = datePresets(new Date(2026, 10, 25, 9, 0));
    expect(p.map((x) => x.id)).toEqual(['today', 'tomorrow', 'week']);
    expect(p[1].value).toBe('2026-11-26T10:00');
    expect(datePresets(new Date(2026, 10, 25, 18, 0)).map((x) => x.id)).toEqual([
      'tomorrow',
      'week',
    ]);
  });
});
