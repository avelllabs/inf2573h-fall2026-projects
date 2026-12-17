/* Log a moment: one sentence in, a draft out. Only names and words it can see; nothing guessed. */
import { describe, expect, it } from 'vitest';
import { demoWorkspace } from '../src/lib/seed';
import { headline, readMoment } from '../src/lib/moment-read';

const w = demoWorkspace('00000000-0000-4000-7000-000000000001', 'Alex');
const id = (first: string) => w.people.find((p) => p.name.startsWith(first))!.id;
const now = new Date(2026, 10, 26, 15, 0); // Thursday

describe('Reading a moment', () => {
  it('reads an event with people you have and people you just met', () => {
    const r = readMoment(
      'Met Lena and Tom at the Design Systems meetup yesterday, Sam was there too.',
      w.people,
      now,
    );
    expect(r.kind).toBe('event');
    expect(r.people).toEqual([id('Sam')]);
    expect(r.newNames).toEqual(['Lena', 'Tom']);
    expect(r.date).toBe('2026-11-25');
  });

  it('reads an intro and a win', () => {
    expect(readMoment('Introduced Maya and Jordan', w.people, now)).toMatchObject({
      kind: 'intro',
      people: [id('Maya'), id('Jordan')],
      newNames: [],
    });
    expect(readMoment('Nina got promoted to senior analyst!', w.people, now).kind).toBe('win');
  });

  it('dates "on Monday" to the last Monday, and leaves the date empty when unsaid', () => {
    expect(readMoment('Coffee with Priya on Monday', w.people, now).date).toBe('2026-11-23');
    expect(readMoment('Sent Omar the article', w.people, now).date).toBeNull();
  });

  it('never treats places or companies as people', () => {
    const r = readMoment('Lunch at Shopify with Grace', w.people, now);
    expect(r.people).toEqual([id('Grace')]);
    expect(r.newNames).toEqual([]);
  });

  it('spots a conversation, which belongs in Capture', () => {
    expect(readMoment('Coffee with Priya on Monday', w.people, now).chatLike).toBe(true);
    expect(readMoment('Met Lena at the meetup', w.people, now).chatLike).toBe(false);
  });

  it('keeps the headline short', () => {
    expect(headline('Met Lena. She runs research ops.')).toBe('Met Lena');
  });
});
