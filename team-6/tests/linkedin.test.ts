import { describe, expect, it } from 'vitest';
import { currentRole, exportChanges, latestMove, readProfile, sharedGround } from '@/lib/linkedin';
import type { BackgroundFact, Person, ProfessionalItem } from '@/lib/types';

const PASTE = `Sam Kim
Sam Kim
Senior Product Designer at Fable Studio | Design systems
Toronto, Ontario, Canada
https://www.linkedin.com/in/sam-kim-design/
500+ connections
About
I help teams ship calmer products.
Experience
Senior Product Designer
Senior Product Designer
Fable Studio · Full-time
Mar 2022 - Present · 2 yrs 9 mos
Toronto, Ontario
Product Designer
Shopify
Jun 2019 - Feb 2022 · 2 yrs 9 mos
Business Analyst
Deloitte
2016 - 2019 · 3 yrs
Education
University of Toronto
Bachelor of Commerce, Management
2012 - 2016
Skills
Design Systems
User Research
Show all 24 skills`;

const at = '2026-11-26T00:00:00.000Z';
const kept = (r: ReturnType<typeof readProfile>): BackgroundFact[] =>
  r.facts.map((f, i) => ({ ...f, id: String(i), added_at: at }));

describe('readProfile', () => {
  const r = readProfile(PASTE);
  it('lifts the headline, link, roles, school and skills that are there', () => {
    expect(r.url).toBe('https://www.linkedin.com/in/sam-kim-design/');
    expect(r.facts.find((f) => f.kind === 'headline')?.text).toMatch(
      /^Senior Product Designer at Fable/,
    );
    expect(r.facts.filter((f) => f.kind === 'role')).toEqual([
      expect.objectContaining({
        text: 'Senior Product Designer',
        org: 'Fable Studio',
        years: '2022–present',
      }),
      expect.objectContaining({ text: 'Product Designer', org: 'Shopify', years: '2019–2022' }),
      expect.objectContaining({ text: 'Business Analyst', org: 'Deloitte', years: '2016–2019' }),
    ]);
    expect(r.facts.find((f) => f.kind === 'education')).toMatchObject({
      org: 'University of Toronto',
      text: 'Bachelor of Commerce, Management',
      years: '2012–2016',
    });
    expect(r.facts.filter((f) => f.kind === 'skill').map((f) => f.text)).toEqual([
      'Design Systems',
      'User Research',
    ]);
    expect(r.facts.every((f) => f.source === 'pasted-profile')).toBe(true);
  });
  it('invents nothing from text that is not a profile', () => {
    expect(readProfile('').facts).toEqual([]);
    expect(readProfile('Experience\nlots of it').facts.filter((f) => f.kind === 'role')).toEqual(
      [],
    );
  });
  it('finds the latest move', () => {
    expect(latestMove(kept(r))).toMatchObject({
      from: { text: 'Product Designer', org: 'Shopify' },
      to: { text: 'Senior Product Designer', org: 'Fable Studio' },
    });
  });
});

describe('sharedGround', () => {
  const mine: ProfessionalItem[] = [
    {
      id: '1',
      field: 'education',
      value: 'BCom, University of Toronto (2018–2022)',
      source: 'linkedin-export',
      sourceDetail: 'Education.csv',
      importedAt: at,
    },
    {
      id: '2',
      field: 'position',
      value: 'Analyst at Deloitte (2022–present)',
      source: 'linkedin-export',
      sourceDetail: 'Positions.csv',
      importedAt: at,
    },
    {
      id: '3',
      field: 'skill',
      value: 'user research',
      source: 'linkedin-export',
      sourceDetail: 'Skills.csv',
      importedAt: at,
    },
  ];
  it('only reports exact overlaps', () => {
    const g = sharedGround(mine, kept(readProfile(PASTE)));
    expect(g.map((x) => x.detail).sort()).toEqual([
      'You both list User Research',
      'You both studied at University of Toronto',
      'You’ve both worked at Deloitte',
    ]);
    expect(sharedGround([], kept(readProfile(PASTE)))).toEqual([]);
  });
});

describe('exportChanges', () => {
  const p = (name: string, role: string, company: string) =>
    ({ id: name, user_id: 'u', name, role, company, met: '', notes: '', created_at: at }) as Person;
  it('flags role or company changes for people already in Grid', () => {
    const changes = exportChanges(
      [
        {
          name: 'Maya Patel',
          company: 'Shopify',
          position: 'Senior Designer',
          connectedOn: '03 Mar 2023',
          sourceDetail: 'Connections.csv',
        },
        {
          name: 'Leo Martins',
          company: 'Wealthsimple',
          position: 'Engineer',
          connectedOn: '',
          sourceDetail: 'Connections.csv',
        },
        {
          name: 'Stranger Person',
          company: 'X',
          position: 'Y',
          connectedOn: '',
          sourceDetail: 'Connections.csv',
        },
      ],
      [p('Maya Patel', 'Designer', 'Fable'), p('Leo Martins', 'Engineer', 'Wealthsimple Inc.')],
    );
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ now: { company: 'Shopify', role: 'Senior Designer' } });
  });
});

describe('readProfile: names, PDFs and tricky entries', () => {
  it('reads the name from a web paste', () => {
    expect(readProfile(PASTE).name).toBe('Sam Kim');
  });
  it('reads a profile PDF, where the company sits above the title', () => {
    const PDF = `Contact
www.linkedin.com/in/priya-shah-ux (LinkedIn)
Top Skills
User Research
Service Design
Priya Shah
UX Researcher at Wealthsimple
Toronto, Ontario, Canada
Summary
I study how people make money decisions.
Experience
Wealthsimple
UX Researcher
March 2023 - Present (1 year 9 months)
Toronto, Ontario, Canada
Research Assistant
September 2021 - February 2023 (1 year 6 months)
Deloitte
Analyst
2019 - 2021 (2 years)
Education
University of Waterloo
Bachelor of Science, Psychology · (2015 - 2019)
Page 1 of 2`;
    const r = readProfile(PDF);
    expect(r.name).toBe('Priya Shah');
    expect(r.url).toBe('https://www.linkedin.com/in/priya-shah-ux/');
    expect(r.facts.find((f) => f.kind === 'headline')?.text).toBe('UX Researcher at Wealthsimple');
    expect(r.facts.filter((f) => f.kind === 'role')).toEqual([
      expect.objectContaining({
        text: 'UX Researcher',
        org: 'Wealthsimple',
        years: '2023–present',
      }),
      expect.objectContaining({
        text: 'Research Assistant',
        org: 'Wealthsimple',
        years: '2021–2023',
      }),
      expect.objectContaining({ text: 'Analyst', org: 'Deloitte', years: '2019–2021' }),
    ]);
    expect(r.facts.find((f) => f.kind === 'education')).toMatchObject({
      org: 'University of Waterloo',
      text: 'Bachelor of Science, Psychology',
      years: '2015–2019',
    });
    expect(r.facts.filter((f) => f.kind === 'skill').map((f) => f.text)).toEqual([
      'User Research',
      'Service Design',
    ]);
  });
  it('keeps a title with a comma, and skips place lines between roles', () => {
    const r = readProfile(`Lena Park
Designer
Experience
Product Designer, Growth
Shopify
Jan 2022 - Present
Toronto, ON
Junior Designer
Jun 2020 - Dec 2021`);
    expect(r.facts.filter((f) => f.kind === 'role').map((f) => [f.text, f.org])).toEqual([
      ['Product Designer, Growth', 'Shopify'],
      ['Junior Designer', 'Shopify'],
    ]);
  });
  it('fills role and company from the current role, or the headline', () => {
    expect(currentRole(readProfile(PASTE).facts)).toEqual({
      role: 'Senior Product Designer',
      company: 'Fable Studio',
    });
    expect(currentRole([{ kind: 'headline', text: 'Engineer at Stripe | Payments' }])).toEqual({
      role: 'Engineer',
      company: 'Stripe',
    });
  });
});
