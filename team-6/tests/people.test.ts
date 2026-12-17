/* People: "next" comes only from your records, time-bound things lead, and pasting never invents. */
import { describe, expect, it } from 'vitest';
import { demoWorkspace } from '../src/lib/seed';
import { asTask, matches, needsYou, nextFor, parseContact } from '../src/lib/people';

const w = demoWorkspace('00000000-0000-4000-7000-000000000001', 'Alex');
const sam = w.people.find((p) => p.name === 'Sam Kim')!;
const grace = w.people.find((p) => p.name === 'Grace Chen')!;
const now = Date.now();

describe('People', () => {
  it('lists what you owe in your own words, as a task', () => {
    expect(asTask('I will share my portfolio draft next week.')).toBe(
      'Share my portfolio draft next week',
    );
    const owe = nextFor(w, sam.id, now).filter((n) => n.kind === 'owe');
    expect(owe.length).toBeGreaterThan(0);
    expect(owe.every((n) => n.actionId)).toBe(true);
  });

  it('puts a planned chat ahead of everything else', () => {
    const n = nextFor(w, grace.id, now);
    expect(n[0].kind).toBe('chat');
    // The same next step Home gives for this chat: plan it, rehearse it, or open the plan.
    expect(n[0].href).toMatch(/\/app\/chats\/.+\?tab=(prep|practice)$/);
  });

  it('only flags people who need something from you, most urgent first', () => {
    const list = needsYou(w, now);
    for (let i = 1; i < list.length; i++)
      expect(list[i - 1].next[0].weight).toBeGreaterThanOrEqual(list[i].next[0].weight);
    for (const x of list)
      expect(x.next.every((n) => !['offer', 'new'].includes(n.kind))).toBe(true);
  });

  it('finds people by what they can help with, not just their name', () => {
    expect(matches(sam, 'portfolio feedback')).toBe(true);
    expect(matches(sam, 'quantum')).toBe(false);
  });

  it('fills only what pasted text states', () => {
    const d = parseContact(
      'Lena Park\nUX Researcher at Wealthsimple\nMet at the Design Systems meetup. Can help with research ops.',
    );
    expect(d).toMatchObject({
      name: 'Lena Park',
      role: 'UX Researcher',
      company: 'Wealthsimple',
      can_help_with: 'Research ops',
    });
    expect(d.met).toMatch(/design systems meetup/i);
    expect(d.looking_for).toBe('');
    const sig = parseContact('Omar Haddad | Data Scientist, Wealthsimple');
    expect(sig.looking_for).toBe('');
    expect(parseContact('random words with no structure')).toMatchObject({ name: '', company: '' });
  });
});
