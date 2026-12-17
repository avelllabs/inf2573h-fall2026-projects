/* Capture: Grid shows what it spotted, links each drafted line to the notes, and saves only what was kept. */
import { describe, expect, it } from 'vitest';
import { cite, fromReview, lines, signals, starters, toReview, touched } from '../src/lib/capture';

const notes = `Jordan said PMs pick problems by asking what breaks if they wait a quarter.
What surprised me: they kill half their roadmap every planning cycle.
I’ll send Jordan my revised problem statement next week.
Jordan offered to intro me to a designer on the Linear team.
Next time, ask about how they write specs.`;

describe('Capture', () => {
  it('splits notes into lines with offsets that match the text', () => {
    const ls = lines(notes);
    expect(ls.length).toBe(5);
    for (const l of ls) expect(notes.slice(l.start, l.end)).toBe(l.text);
  });

  it('spots what Grid will look for, without AI', () => {
    const s = signals(notes, 'Jordan Lee');
    expect(s.learned).toEqual([0, 1]);
    expect(s.promise).toEqual([2]);
    expect(s.offer).toEqual([3]);
    expect(s.thread).toEqual([4]);
    expect(signals('', 'Jordan').promise).toEqual([]);
  });

  it('links a drafted line to the note it came from, or says it is not there', () => {
    const ls = lines(notes);
    expect(cite('Send Jordan the revised problem statement', ls)).toBe(2);
    expect(cite('PMs ask what breaks if they wait a quarter', ls)).toBe(0);
    expect(cite('Jordan will hire you next month', ls, 'Jordan Lee')).toBeNull();
  });

  it('saves only what was kept, as edited', () => {
    const r = toReview({
      summary: 'A chat about prioritising.',
      takeaways: ['A', 'B'],
      action_items: [
        { text: 'Send the statement', owner: 'me', due_hint: 'next week' },
        { text: 'Intro to a designer', owner: 'them', due_hint: null },
      ],
      follow_up_draft: 'Hi',
      relationship_note: 'Specs',
    });
    r.takeaways[1].keep = false;
    r.actions[0] = { ...r.actions[0], text: 'Send the revised statement', origin: 'edited' };
    const d = fromReview(r);
    expect(d.takeaways).toEqual(['A']);
    expect(d.action_items[0]).toEqual({
      text: 'Send the revised statement',
      owner: 'me',
      due_hint: 'next week',
    });
    expect(d.action_items[1].owner).toBe('them');
    expect(touched(r)).toEqual({ edited: 1, removed: 1 });
  });

  it('offers starters that insert text, addressed by first name', () => {
    expect(starters('Jordan Lee').map((s) => s.label)).toContain('Jordan said');
  });
});
