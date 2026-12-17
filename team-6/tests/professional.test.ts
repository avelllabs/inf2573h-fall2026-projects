import { describe, expect, it } from 'vitest';
import { fromExport, fromPasted, merge, parseCsv } from '../src/lib/professional';
import { recommend } from '../src/lib/recommend';
import { build } from '../evals/build';

// Shaped like LinkedIn's member export. Column names are not documented by LinkedIn, so the parser
// recognises files by header and these fixtures cover the variations we have seen.
const SKILLS = 'Name\nFigma\nUser Research\n"Workshop facilitation, remote"\n';
const POSITIONS =
  'Company Name,Title,Description,Location,Started On,Finished On\nShopify,UX Research Intern,"Ran 12 interviews, synthesised findings",Toronto,May 2025,Aug 2025\n';
const EDUCATION =
  'School Name,Start Date,End Date,Notes,Degree Name,Activities\nUniversity of Toronto,2022,2026,,Bachelor of Information,\n';
const CERTS =
  'Name,Url,Authority,Started On,Finished On,License Number\nGoogle UX Design,,Coursera,Jan 2025,,\n';
const PROFILE =
  'First Name,Last Name,Maiden Name,Address,Birth Date,Headline,Summary\nMaya,Park,,,,"UX research student, Information @ UofT",Curious about how teams learn.\n';
const CONNECTIONS =
  'Notes:\n"When exporting your connection data, you may notice that some of the email addresses are missing."\n\nFirst Name,Last Name,URL,Email Address,Company,Position,Connected On\nPriya,Shah,https://x,,Shopify,UX Researcher,12 Oct 2026\n';

describe('LinkedIn export import', () => {
  it('parses quoted CSV with commas inside fields', () => {
    expect(parseCsv(SKILLS)).toEqual([
      ['Name'],
      ['Figma'],
      ['User Research'],
      ['Workshop facilitation, remote'],
    ]);
  });
  it('recognises each file by its header, not its name, and keeps where each item came from', () => {
    const r = fromExport([
      { name: 'a.csv', text: SKILLS },
      { name: 'b.csv', text: POSITIONS },
      { name: 'c.csv', text: EDUCATION },
      { name: 'd.csv', text: CERTS },
      { name: 'e.csv', text: PROFILE },
      { name: 'Connections.csv', text: CONNECTIONS },
    ]);
    expect(r.items.filter((i) => i.field === 'skill').map((i) => i.value)).toEqual([
      'Figma',
      'User Research',
      'Workshop facilitation, remote',
    ]);
    expect(r.items.find((i) => i.field === 'position')?.value).toBe(
      'UX Research Intern at Shopify (2025–2025)',
    );
    expect(r.items.find((i) => i.field === 'education')?.value).toBe(
      'Bachelor of Information, University of Toronto (2022–2026)',
    );
    expect(r.items.find((i) => i.field === 'certification')?.value).toBe(
      'Google UX Design · Coursera',
    );
    expect(r.items.find((i) => i.field === 'headline')?.value).toBe(
      'UX research student, Information @ UofT',
    );
    expect(
      r.items.every((i) => i.source === 'linkedin-export' && i.sourceDetail.endsWith('.csv')),
    ).toBe(true);
    expect(r.connections).toEqual([
      {
        name: 'Priya Shah',
        company: 'Shopify',
        position: 'UX Researcher',
        connectedOn: '12 Oct 2026',
        sourceDetail: 'Connections.csv',
      },
    ]);
  });
  it('reports files it does not recognise instead of guessing', () => {
    expect(
      fromExport([{ name: 'Messages.csv', text: 'FROM,TO,DATE,CONTENT\na,b,c,d\n' }]).unrecognised,
    ).toEqual(['Messages.csv']);
  });
  it('pasted profile text becomes items marked as pasted', () => {
    const r = fromPasted(
      'Maya Park\nUX Research Intern at Shopify\nSkills: Figma, user interviews, SQL',
    );
    expect(r.items.length).toBeGreaterThan(0);
    expect(r.items.every((i) => i.source === 'pasted')).toBe(true);
  });
  it('adds only what was chosen, once', () => {
    const first = merge(
      [],
      [{ field: 'skill', value: 'Figma', source: 'linkedin-export', sourceDetail: 'Skills.csv' }],
    );
    const again = merge(first, [
      { field: 'skill', value: 'figma', source: 'pasted', sourceDetail: 'Pasted profile text' },
    ]);
    expect(again).toHaveLength(1);
  });
});

describe('imported context is never read as a gap or a relationship', () => {
  const NOW = Date.parse('2026-11-20T15:00:00-05:00');
  const profile = {
    name: 'Maya',
    stage: 'Student',
    goals: ['Land a role'],
    goal: 'Land a UX research internship',
    interests: ['Research'],
    focus: ['user-research'],
  };
  it('having or lacking LinkedIn skills does not change recommendations', () => {
    const base = build(
      {
        profile,
        people: [{ key: 'p', name: 'Priya Shah', role: 'UX researcher', company: 'Shopify' }],
        chats: [{ key: 'c1', person: 'p', goal: 'Portfolio review', inDays: 2 }],
      },
      NOW,
    );
    const withSkills = structuredClone(base.w);
    withSkills.profile.professional = [
      {
        id: 'x',
        field: 'skill',
        value: 'Figma',
        source: 'linkedin-export',
        sourceDetail: 'Skills.csv',
        importedAt: new Date(NOW).toISOString(),
      },
    ];
    const a = recommend(base.w, { now: NOW }).shown.map((r) => `${r.key}|${r.why}`);
    const b = recommend(withSkills, { now: NOW }).shown.map((r) => `${r.key}|${r.why}`);
    expect(b).toEqual(a);
    expect(b.join(' ')).not.toMatch(/skill gap|missing|lack/i);
  });
  it('a person added from LinkedIn connections gets no relationship signal', () => {
    const { w } = build(
      {
        profile,
        people: [
          {
            key: 'p',
            name: 'Priya Shah',
            role: 'UX Researcher',
            company: 'Shopify',
            met: 'Connected on LinkedIn',
            rhythm_days: null,
            addedDaysAgo: 30,
          },
        ],
      },
      NOW,
    );
    const r = recommend(w, { now: NOW });
    expect(
      r.trace.some((t) => t.candidate.kind === 'reconnect' || t.candidate.kind === 'intro'),
    ).toBe(false);
  });
});
