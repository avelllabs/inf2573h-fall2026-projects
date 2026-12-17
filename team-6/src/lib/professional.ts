import { analyseResume } from './resume';
import type { ProfessionalItem } from './types';

/**
 * Professional context from LinkedIn, without pretending to an API we do not have.
 *
 * What is technically available (checked Nov 2026):
 *  - "Sign In with LinkedIn using OpenID Connect" (self-serve) returns name, photo, email and locale only.
 *  - Headline, positions, education, skills and certifications are behind partner-only APIs.
 *  - Every member can download their own data (Settings → Data privacy → Get a copy of your data).
 *    Profile, positions, education, skills and certifications arrive within minutes; connections
 *    within about 48 hours. That export is what this module reads, in the browser, file by file.
 *
 * LinkedIn does not document the export's column names, so files are recognised by their header
 * row, not their file name, and anything unrecognised is reported rather than guessed.
 */

export type Draft = Omit<ProfessionalItem, 'id' | 'importedAt'>;
export type Connection = {
  name: string;
  company: string;
  position: string;
  connectedOn: string;
  sourceDetail: string;
};
export type ParseResult = { items: Draft[]; connections: Connection[]; unrecognised: string[] };

/** RFC-4180-ish CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

type Kind = 'profile' | 'positions' | 'education' | 'skills' | 'certifications' | 'connections';
const SIGNATURES: [Kind, string[]][] = [
  ['connections', ['first name', 'last name', 'connected on']],
  ['positions', ['company name', 'title']],
  ['education', ['school name']],
  ['certifications', ['name', 'authority']],
  ['profile', ['first name', 'last name', 'headline']],
  ['skills', ['name']],
];
/** Finds the header row (exports can start with notes) and what kind of file it is. */
function recognise(rows: string[][]): { kind: Kind; header: string[]; body: string[][] } | null {
  for (let i = 0; i < Math.min(rows.length, 6); i++) {
    const header = rows[i].map((h) => h.toLowerCase());
    for (const [kind, needs] of SIGNATURES)
      if (needs.every((n) => header.includes(n)) && (kind !== 'skills' || header.length <= 2))
        return { kind, header, body: rows.slice(i + 1) };
  }
  return null;
}
const years = (a?: string, b?: string) => {
  const y = (s?: string) => s?.match(/\d{4}/)?.[0];
  const from = y(a),
    to = y(b);
  return from ? ` (${from}–${to || 'present'})` : '';
};

export function fromExport(files: { name: string; text: string }[]): ParseResult {
  const out: ParseResult = { items: [], connections: [], unrecognised: [] };
  for (const f of files) {
    const hit = recognise(parseCsv(f.text));
    if (!hit) {
      out.unrecognised.push(f.name);
      continue;
    }
    const col = (row: string[], name: string) => row[hit.header.indexOf(name)] || '';
    const add = (field: Draft['field'], value: string) =>
      value.trim() &&
      out.items.push({
        field,
        value: value.trim(),
        source: 'linkedin-export',
        sourceDetail: f.name,
      });
    for (const r of hit.body) {
      if (hit.kind === 'profile') add('headline', col(r, 'headline'));
      if (hit.kind === 'positions')
        add(
          'position',
          `${col(r, 'title')}${col(r, 'company name') ? ` at ${col(r, 'company name')}` : ''}${years(col(r, 'started on'), col(r, 'finished on'))}`,
        );
      if (hit.kind === 'education')
        add(
          'education',
          `${[col(r, 'degree name'), col(r, 'school name')].filter(Boolean).join(', ')}${years(col(r, 'start date'), col(r, 'end date'))}`,
        );
      if (hit.kind === 'skills') add('skill', col(r, 'name'));
      if (hit.kind === 'certifications')
        add('certification', [col(r, 'name'), col(r, 'authority')].filter(Boolean).join(' · '));
      if (hit.kind === 'connections') {
        const name = `${col(r, 'first name')} ${col(r, 'last name')}`.trim();
        if (name)
          out.connections.push({
            name,
            company: col(r, 'company'),
            position: col(r, 'position'),
            connectedOn: col(r, 'connected on'),
            sourceDetail: f.name,
          });
      }
    }
  }
  return out;
}

/** Text the user pasted from their own profile page. The same plain-text reader as resume import. */
export function fromPasted(text: string): ParseResult {
  const r = analyseResume(text);
  const items: Draft[] = [];
  const add = (field: Draft['field'], value: string) =>
    value.trim() &&
    items.push({
      field,
      value: value.trim(),
      source: 'pasted',
      sourceDetail: 'Pasted profile text',
    });
  add('headline', r.headline);
  if (r.role) add('position', `${r.role}${r.company ? ` at ${r.company}` : ''}`);
  r.skills.forEach((s) => add('skill', s));
  return { items, connections: [], unrecognised: [] };
}

/** Adds what the user chose, skipping anything already there. Nothing else is changed. */
export function merge(
  existing: ProfessionalItem[],
  chosen: Draft[],
  now = new Date().toISOString(),
): ProfessionalItem[] {
  const seen = new Set(existing.map((i) => `${i.field}:${i.value.toLowerCase()}`));
  const added = chosen
    .filter(
      (d) =>
        !seen.has(`${d.field}:${d.value.toLowerCase()}`) &&
        seen.add(`${d.field}:${d.value.toLowerCase()}`),
    )
    .map((d) => ({ ...d, id: crypto.randomUUID(), importedAt: now }));
  return [...existing, ...added];
}

export const SOURCE_LABEL: Record<ProfessionalItem['source'], string> = {
  'linkedin-signin': 'Sign in with LinkedIn',
  'linkedin-export': 'LinkedIn data export',
  pasted: 'Pasted from your profile',
  manual: 'Added by you',
};
export const FIELD_LABEL: Record<ProfessionalItem['field'], string> = {
  headline: 'Headline',
  position: 'Experience',
  education: 'Education',
  skill: 'Skills',
  certification: 'Licenses and certifications',
};
