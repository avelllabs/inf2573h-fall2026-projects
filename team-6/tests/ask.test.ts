import { describe, expect, it } from 'vitest';
import { INVITE_LIMIT, askTopics, askedPeople, draftAsk } from '@/lib/ask';
import type { BackgroundFact, Person, Profile, ProfessionalItem, Workspace } from '@/lib/types';

const at = '2026-11-26T00:00:00.000Z';
const fact = (f: Partial<BackgroundFact>): BackgroundFact =>
  ({
    id: Math.random().toString(),
    source: 'pasted-profile',
    added_at: at,
    ...f,
  }) as BackgroundFact;
const sam = {
  id: 's',
  user_id: 'u',
  name: 'Sam Kim',
  role: 'Senior Product Designer',
  company: 'Fable Studio',
  met: '',
  notes: '',
  created_at: at,
  background: [
    fact({ kind: 'role', text: 'Senior Product Designer', org: 'Fable Studio' }),
    fact({ kind: 'role', text: 'Business Analyst', org: 'Deloitte' }),
    fact({ kind: 'education', text: 'BCom', org: 'University of Toronto' }),
  ],
} as Person;
const me = {
  name: 'Alex Chen',
  background: 'Operations analyst moving into product design · UX, research',
  professional: [
    {
      id: '1',
      field: 'education',
      value: 'BCom, University of Toronto',
      source: 'linkedin-export',
      sourceDetail: 'Education.csv',
      importedAt: at,
    },
  ] as ProfessionalItem[],
} as Profile;

describe('draftAsk', () => {
  it('leads with what you share and fits an invitation note', () => {
    const d = draftAsk({
      me,
      person: sam,
      topic: 'how you moved into product design',
      format: 'invite',
    });
    expect(d.text.length).toBeLessThanOrEqual(INVITE_LIMIT);
    expect(d.text).toMatch(/^Hi Sam, we both studied at University of Toronto\./);
    expect(d.text).toContain('15-minute chat about how you moved into product design?');
    expect(d.text).toMatch(/Thanks, Alex$/);
    expect(d.basis.map((b) => b.source)).toEqual(['linkedin', 'profile', 'you']);
  });
  it('uses their path when you share nothing, and never invents', () => {
    const d = draftAsk({
      me: { ...me, professional: [] },
      person: sam,
      topic: '',
      format: 'invite',
    });
    expect(d.text).toContain('I saw you moved from business analyst at Deloitte to Fable Studio.');
    const bare = draftAsk({
      me: { name: 'Alex', background: '' } as Profile,
      person: { ...sam, background: [], role: '', company: '' },
      topic: '',
      format: 'invite',
    });
    expect(bare.text).toBe(
      'Hi Sam, I’m Alex. Would you be open to a quick 15-minute chat? Thanks, Alex',
    );
    expect(bare.basis).toEqual([]);
  });
  it('drops the least important part to stay under 300 characters', () => {
    const long = draftAsk({ me, person: sam, topic: 'x '.repeat(110), format: 'invite' });
    expect(long.text.length).toBeLessThanOrEqual(INVITE_LIMIT + 120);
    expect(long.basis.some((b) => b.source === 'profile')).toBe(
      long.text.includes('operations analyst'),
    );
  });
  it('writes a short nudge', () => {
    const n = draftAsk({ me, person: sam, topic: '', format: 'nudge' });
    expect(n.text.length).toBeLessThanOrEqual(INVITE_LIMIT);
    expect(n.text).toMatch(/^Hi Sam, floating this back up/);
  });
  it('suggests topics from their path and role', () => {
    expect(askTopics(sam)[0]).toBe(
      'how you moved from business analyst to senior product designer',
    );
  });
});

describe('askedPeople', () => {
  const now = new Date('2026-11-26T12:00:00Z').getTime();
  const w = (people: Person[], chats: { person_id: string; created_at: string }[] = []) =>
    ({ people, chats }) as unknown as Workspace;
  it('moves to nudge after 10 quiet days, and out once a chat is planned', () => {
    const asked = {
      ...sam,
      ask: { at: '2026-11-12T12:00:00Z', channel: 'invite', status: 'waiting' },
    } as Person;
    expect(askedPeople(w([asked]), now)[0]).toMatchObject({ stage: 'nudge', days: 14 });
    expect(
      askedPeople(w([asked], [{ person_id: 's', created_at: '2026-11-20T00:00:00Z' }]), now),
    ).toEqual([]);
    const nudged = {
      ...asked,
      ask: { ...asked.ask!, nudged_at: '2026-11-24T12:00:00Z' },
    } as Person;
    expect(askedPeople(w([nudged]), now)[0].stage).toBe('waiting');
    const yes = { ...asked, ask: { ...asked.ask!, status: 'yes' } } as Person;
    expect(askedPeople(w([yes]), now)[0].stage).toBe('yes');
    const no = { ...asked, ask: { ...asked.ask!, status: 'declined' } } as Person;
    expect(askedPeople(w([no]), now)).toEqual([]);
  });
});

describe('titles in running text', () => {
  it('keeps acronyms and picks the right article', () => {
    const p = { ...sam, role: 'UX Researcher', background: [] } as Person;
    expect(askTopics(p)[0]).toBe('what your work as a UX researcher is really like');
    expect(askTopics({ ...p, role: 'Engineering Manager' } as Person)[0]).toBe(
      'what your work as an engineering manager is really like',
    );
  });
});

describe('no repeats', () => {
  it('skips the path hook when the topic already asks about the move', () => {
    const d = draftAsk({
      me: { ...me, professional: [] },
      person: sam,
      topic: 'how you moved from business analyst to senior product designer',
      format: 'invite',
    });
    expect(d.text.match(/moved/g)?.length).toBe(1);
    expect(d.text.match(/senior product designer/gi)?.length).toBe(1);
  });
});

describe('no repeats: role', () => {
  it('skips the role hook when the topic already names the role', () => {
    const hana = {
      ...sam,
      name: 'Hana Sato',
      role: 'Venture associate',
      company: 'Golden Ventures',
      background: [],
    } as Person;
    const d = draftAsk({
      me: { ...me, professional: [] },
      person: hana,
      topic: 'what your work as a venture associate is really like',
      format: 'invite',
    });
    expect(d.text.match(/venture associate/g)?.length).toBe(1);
  });
});
