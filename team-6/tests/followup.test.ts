/* The follow-up is written from the user's own notes and promises, addressed to the person. */
import { describe, expect, it } from 'vitest';
import { demoWorkspace } from '../src/lib/seed';
import {
  checks,
  compose,
  defaults,
  ingredients,
  openHref,
  thanksLine,
  when,
} from '../src/lib/followup';

const ID = '00000000-0000-4000-7000-000000000001';
const now = Date.now();
const w = demoWorkspace(ID, 'Alex');
const chat = w.chats.find((c) => c.id === '00000000-0000-4000-9000-000000000001')!;
const sam = w.people.find((p) => p.id === chat.person_id)!;
const list = ingredients(chat, sam, w.action_items);
const pick = (ids: string[]) => list.filter((x) => ids.includes(x.id));

describe('Follow-up', () => {
  it('turns a note about them into a line to them', () => {
    expect(
      thanksLine('Sam recommended showing the decisions behind a portfolio project.', 'Sam Kim'),
    ).toEqual({
      label: 'showing the decisions behind a portfolio project',
      phrase: 'your advice about showing the decisions behind a portfolio project',
    });
    expect(
      thanksLine('Maya described how her team reviews junior portfolios.', 'Maya Patel')?.phrase,
    ).toBe('hearing how your team reviews junior portfolios');
    expect(thanksLine('I will share my draft.', 'Sam Kim')).toBeNull();
  });

  it('offers only what the notes and promises contain', () => {
    const kinds = list.map((x) => x.kind);
    expect(kinds).toContain('thanks');
    expect(kinds).toContain('promise');
    expect(kinds).toContain('offer');
    for (const x of list) expect(x.source.quote.length).toBeGreaterThan(0);
    const send = list.find((x) => x.actionId === '00000000-0000-4000-a000-000000000004');
    expect(send?.line).toBe(
      'As promised, I’m sending over the two portfolio projects I’m choosing between.',
    );
    expect(send?.attach).toBe('the two portfolio projects I’m choosing between');
  });

  it('never writes about the person in the third person', () => {
    for (const tone of ['warm', 'professional', 'brief'] as const) {
      const c = compose(
        {
          channel: 'email',
          tone,
          close: 'update',
          include: pick(defaults(list)),
          person: sam,
          me: 'Alex',
          chatDate: chat.scheduled_at,
        },
        now,
      );
      expect(c.body.startsWith('Hi Sam')).toBe(true);
      expect(c.body).not.toMatch(/Sam (recommended|offered|said)/);
      expect(c.body).toMatch(/your advice about showing the decisions/i);
      expect(c.subject.length).toBeGreaterThan(0);
      const cs = checks({
        body: c.body,
        subject: c.subject,
        channel: 'email',
        person: sam,
        include: pick(defaults(list)),
      });
      expect(cs.every((x) => x.ok)).toBe(true);
    }
  });

  it('fits a LinkedIn invite note in 300 characters, with no subject', () => {
    const c = compose(
      {
        channel: 'invite',
        tone: 'warm',
        close: 'meet',
        include: list,
        person: sam,
        me: 'Alex',
        chatDate: chat.scheduled_at,
      },
      now,
    );
    expect(c.body.length).toBeLessThanOrEqual(300);
    expect(c.subject).toBe('');
  });

  it('checks the text the user will send, edits included', () => {
    const cs = checks({
      body: 'Hi Sam,\n\nSam recommended a thing. Thanks.',
      subject: '',
      channel: 'email',
      person: sam,
      include: pick(defaults(list)),
    });
    expect(cs.find((x) => x.id === 'voice')?.ok).toBe(false);
    expect(cs.find((x) => x.id === 'specific')?.ok).toBe(false);
    expect(cs.find((x) => x.id === 'subject')?.ok).toBe(false);
  });

  it('says when, in words', () => {
    expect(when(new Date(now - 86400000 - 1000).toISOString(), now)).toBe('yesterday');
    expect(when(new Date(now - 10 * 86400000).toISOString(), now)).toBe('last week');
    expect(when(null, now)).toBe('');
  });

  it('reads “I’ll send …” and “Jordan’s” as a promise written to them', () => {
    const jordan = { ...sam, name: 'Jordan Lee' };
    const [p] = ingredients(chat, jordan, [
      {
        ...w.action_items[0],
        person_id: jordan.id,
        owner: 'me',
        done: false,
        text: 'I’ll send Jordan my revised problem statement next week.',
      },
    ]).filter((x) => x.kind === 'promise');
    expect(p.line).toBe('As promised, I’m sending over my revised problem statement.');
    const [q] = ingredients(chat, jordan, [
      {
        ...w.action_items[0],
        person_id: jordan.id,
        owner: 'me',
        done: false,
        text: 'Read Jordan’s prioritisation doc',
      },
    ]).filter((x) => x.kind === 'promise');
    expect(q.line).toBe('I’m on it: read your prioritisation doc.');
  });

  it('opens the message where it will be sent; Grid sends nothing', () => {
    expect(openHref('email', { subject: 'Hi', body: 'A b' })).toBe('mailto:?subject=Hi&body=A%20b');
    expect(openHref('linkedin', { subject: '', body: 'x' })).toContain('linkedin.com/messaging');
  });
});

describe('openHref with a saved profile', () => {
  it('opens their profile for LinkedIn messages and invitation notes', () => {
    const url = 'https://www.linkedin.com/in/sam-kim-design/';
    expect(openHref('linkedin', { subject: '', body: 'x' }, url)).toBe(url);
    expect(openHref('invite', { subject: '', body: 'x' }, url)).toBe(url);
    expect(openHref('invite', { subject: '', body: 'x' })).toContain('linkedin.com/mynetwork');
  });
});
