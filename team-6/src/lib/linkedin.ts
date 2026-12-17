/*
 * LinkedIn context for one conversation, on the user's terms.
 *
 * Grid never looks anyone up: no API, no scraping, no enrichment service. LinkedIn's self-serve
 * APIs return only the signed-in member's own name, photo and email; everything about other people
 * is partner-only or behind its User Agreement. So the only way another person's background reaches
 * Grid is the user copying what they can already see on that person's public profile and pasting
 * it here. This module reads that paste deterministically (it only lifts lines that are there),
 * the user ticks what to keep, and every kept fact carries its source and date.
 *
 * Three uses, all grounded:
 *  - readProfile: their headline, roles, schools and skills from pasted profile text.
 *  - sharedGround: what you and they have in common, from your own LinkedIn export and their paste.
 *  - exportChanges: people already in Grid whose role or company changed in a newer export.
 */
import type { BackgroundFact, Person, ProfessionalItem } from './types';
import type { Connection } from './professional';

export type Read = {
  /** Their name, when the paste starts with it (web) or the PDF shows it above their headline. */
  name: string | null;
  facts: Omit<BackgroundFact, 'id' | 'added_at'>[];
  url: string | null;
};

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const DATE_RANGE = new RegExp(
  `^(?:${MONTH}\\s+)?(\\d{4})\\s*[-–—]\\s*(?:(?:${MONTH}\\s+)?(\\d{4})|(present|now))`,
  'i',
);
const SECTIONS =
  /^(about|summary|contact|experience|education|skills|top skills|licen[cs]es (?:&|and) certifications|certifications|volunteering|volunteer experience|activity|interests|recommendations|projects|languages|honors (?:&|and) awards|honors-awards|publications|courses|featured)$/i;
const NOISE =
  /^(show all|see more|…see more|endorse|endorsed by|\d+ endorsements?|\d+ followers|\d+ connections?|\d+\+ connections|contact info|message|connect|follow|more|open to|page \d+ of \d+|·)/i;
const SCHOOL = /(universit|college|school|institut|academy|polytechni|école|faculty of)/i;
const DEGREE =
  /(bachelor|master|diploma|certificate|associate|doctor|ph\.?d|mba|b\.?a\b|b\.?sc|m\.?sc|b\.?eng|b\.?com|honou?rs)/i;
/** Web profile links, and the bare "www.linkedin.com/in/… (LinkedIn)" line in a profile PDF. */
const URL_RE = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([^\s/?#()]+)\/?/i;
/** Lines between entries that are neither a title nor a company: places, work modes, durations. */
const META =
  /^(remote|hybrid|on-site|full-time|part-time|contract|internship|\d+ yrs?(?: \d+ mos?)?|\d+ mos?|[A-Z][\p{L} .'’-]+, (?:[A-Z]{2}|[A-Z][\p{L} .'’-]+, [A-Z][\p{L} .'’-]+|Canada|United States|United Kingdom|India|Australia|Germany|France|Singapore|South Korea|Japan|China|Ireland|Netherlands)(?: \([^)]*\))?|.+ area)$/u;
const YEARS = /(\d{4})\s*[-–—]\s*(\d{4}|present)/i;

const clean = (s: string) =>
  s
    .replace(
      /\s+·\s+(full-time|part-time|contract|internship|freelance|self-employed|seasonal|co-op|apprenticeship)\b.*$/i,
      '',
    )
    .replace(/\s*·?\s*\(?\d{4}\s*[-–—]\s*(?:\d{4}|present)\)?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
const span = (m: RegExpExecArray) => `${m[1]}–${m[3] ? 'present' : m[2]}`;
const nameLike = (l: string) => /^[A-Z][\p{L}'’.-]+(?: [A-Z][\p{L}'’.-]+){1,3}$/u.test(l);

/**
 * Reads text the user copied from someone's public LinkedIn profile, or the text of a profile
 * PDF (More → Save to PDF). Lifts only what is there. The two differ in one way that matters: the
 * web page puts the title above the company, the PDF puts the company above the title.
 */
export function readProfile(text: string): Read {
  const slug = text.match(URL_RE)?.[1];
  const url = slug ? `https://www.linkedin.com/in/${slug}/` : null;
  const pdf = /(^|\n)\s*(top skills|contact)\s*(\n|$)|\(linkedin\)|page \d+ of \d+/i.test(text);
  const lines: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    // LinkedIn repeats many lines for screen readers when copied; keep one of each run.
    if (!l || URL_RE.test(l) || l === lines[lines.length - 1]) continue;
    lines.push(l);
  }
  const facts: Read['facts'] = [];
  const add = (f: Omit<Read['facts'][number], 'source'>) => {
    const key = `${f.kind}:${f.text.toLowerCase()}:${(f.org || '').toLowerCase()}`;
    if (
      !facts.some((x) => `${x.kind}:${x.text.toLowerCase()}:${(x.org || '').toLowerCase()}` === key)
    )
      facts.push({ ...f, source: 'pasted-profile' });
  };

  const starts = lines.map((l, i) => (SECTIONS.test(l) ? i : -1)).filter((i) => i >= 0);
  const block = (name: RegExp) => {
    const at = lines.findIndex((l) => name.test(l) && SECTIONS.test(l));
    if (at < 0) return [];
    const end = starts.find((i) => i > at) ?? lines.length;
    return lines.slice(at + 1, end).filter((l) => !NOISE.test(l));
  };

  // Name and headline. Web: the first lines. PDF: name, headline, location sit just above
  // Summary or Experience, after the sidebar (Contact, Top Skills…).
  let name: string | null = null;
  let headline = '';
  if (pdf) {
    const main = lines.findIndex((l) => /^(summary|experience)$/i.test(l));
    const before = lines.slice(0, main < 0 ? lines.length : main);
    const loc = before.length - 1;
    const at = before[loc] && META.test(before[loc]) ? loc - 2 : loc - 1;
    if (at >= 0 && nameLike(before[at])) {
      name = before[at];
      headline = before[at + 1] && !META.test(before[at + 1]) ? before[at + 1] : '';
    }
  } else {
    const top = lines.slice(0, starts[0] ?? Math.min(lines.length, 3));
    if (top.length > 1 && nameLike(top[0])) {
      name = top[0];
      headline = top[1];
    } else if (!starts.length && /\s(at|@)\s|[|·]/.test(top[0] || ''))
      // A lone line counts only if it reads like a headline ("Designer at Figma"), not chatter.
      headline = top[0];
  }
  if (headline && headline.length > 3 && headline.length <= 200 && !DATE_RANGE.test(headline))
    add({ kind: 'headline', text: clean(headline) });

  // Experience: every date range closes an entry; the title and company sit just above it.
  const exp = block(/^experience$/i);
  let company = '';
  exp.forEach((l, i) => {
    const m = DATE_RANGE.exec(l);
    if (!m) return;
    let j = i - 1;
    const above: string[] = [];
    while (j >= 0 && above.length < 2 && !DATE_RANGE.test(exp[j])) {
      if (!META.test(exp[j])) above.unshift(exp[j]);
      j--;
    }
    // One company with several roles lists the company once, then title + dates per role.
    let title = '';
    let org = company;
    if (above.length === 2) {
      [title, org] = pdf ? [above[1], above[0]] : [above[0], above[1]];
      company = clean(org);
    } else title = above[0] || '';
    title = clean(title);
    if (title && title.length <= 120)
      add({ kind: 'role', text: title, org: clean(org) || undefined, years: span(m) });
  });

  // Education: a school line, maybe a degree line, maybe years.
  const edu = block(/^education$/i);
  edu.forEach((l, i) => {
    if (!SCHOOL.test(l) || DEGREE.test(l)) return;
    const next = edu[i + 1] || '';
    const degree = DEGREE.test(next) && !SCHOOL.test(next) ? clean(next) : '';
    const y = edu
      .slice(i + 1, i + 4)
      .map((x) => x.match(YEARS))
      .find(Boolean);
    add({
      kind: 'education',
      text: degree || 'Studied',
      org: clean(l),
      years: y ? `${y[1]}–${y[2].toLowerCase()}` : undefined,
    });
  });

  // Skills: short lines only, at most eight.
  // In a PDF the sidebar's Top Skills runs straight into their name, so stop there.
  const rawSkills = block(/^(skills|top skills)$/i);
  const cut = name ? rawSkills.indexOf(name) : -1;
  const skills = (cut >= 0 ? rawSkills.slice(0, cut) : rawSkills).filter(
    (l) => l.length <= 40 && !/\d/.test(l) && !DATE_RANGE.test(l) && !/ at /i.test(l),
  );
  skills.slice(0, 8).forEach((s) => add({ kind: 'skill', text: clean(s) }));

  return { name, facts, url };
}

/** Role and company to fill a person's fields: their current role, else their headline. */
export function currentRole(facts: Pick<BackgroundFact, 'kind' | 'text' | 'org'>[]) {
  const role = facts.find((f) => f.kind === 'role');
  if (role) return { role: role.text, company: role.org || '' };
  const h = facts.find((f) => f.kind === 'headline')?.text || '';
  const m = h.split(/\s*[|·]\s*/)[0].match(/^(.+?)\s+(?:at|@)\s+(.+)$/i);
  return m ? { role: m[1], company: m[2] } : { role: '', company: '' };
}

/** A job title in running text: lowercase words, but keep acronyms (UX, PM, VP) as written. */
export function lowerTitle(t: string) {
  return t
    .split(' ')
    .map((w) => (/^[A-Z0-9&/+-]{2,}$/.test(w) ? w : w.toLowerCase()))
    .join(' ');
}
/** "a" or "an" before a title, by sound for the common cases (a UX…, an engineer, a user…). */
export function article(t: string) {
  const w = t.trim().split(' ')[0] || '';
  if (/^[A-Z]{2,}$/.test(w)) return /^[AEFHILMNORSX]/.test(w) ? 'an' : 'a';
  return /^(?:[aeio]|u(?!ni|s|x))/i.test(w) ? 'an' : 'a';
}

/** Their path, newest first: roles in the order they were pasted (LinkedIn lists newest first). */
export function rolesOf(facts: BackgroundFact[] = []) {
  return facts.filter((f) => f.kind === 'role');
}

/** The most recent move between two different roles, if their paste shows one. */
export function latestMove(facts: BackgroundFact[] = []) {
  const [now, before] = rolesOf(facts);
  if (!now || !before) return null;
  if (now.text.toLowerCase() === before.text.toLowerCase() && now.org === before.org) return null;
  return { from: before, to: now };
}

export type Common = { kind: 'school' | 'company' | 'skill'; label: string; detail: string };
const norm = (s = '') =>
  s
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const sameOrg = (a = '', b = '') => {
  const x = norm(a);
  const y = norm(b);
  return x.length > 2 && y.length > 2 && (x === y || x.includes(y) || y.includes(x));
};

/**
 * What you and they share, from your own imported LinkedIn details and their pasted profile.
 * Only exact overlaps on schools, companies and skills. Nothing is inferred about them.
 */
export function sharedGround(
  mine: ProfessionalItem[] = [],
  theirs: BackgroundFact[] = [],
): Common[] {
  const out: Common[] = [];
  const schools = mine.filter((i) => i.field === 'education').map((i) => i.value);
  const jobs = mine
    .filter((i) => i.field === 'position')
    .map((i) => i.value.match(/ at (.+?)(?: \(|$)/)?.[1] || '');
  for (const f of theirs) {
    if (f.kind === 'education' && f.org) {
      const hit = schools.find(
        (s) =>
          sameOrg(s.split(',').pop()?.replace(/\(.*$/, ''), f.org) || norm(s).includes(norm(f.org)),
      );
      if (hit && !out.some((o) => o.kind === 'school' && sameOrg(o.label, f.org)))
        out.push({ kind: 'school', label: f.org, detail: `You both studied at ${f.org}` });
    }
    if (f.kind === 'role' && f.org) {
      const hit = jobs.find((j) => sameOrg(j, f.org));
      if (hit && !out.some((o) => o.kind === 'company' && sameOrg(o.label, f.org)))
        out.push({ kind: 'company', label: f.org, detail: `You’ve both worked at ${f.org}` });
    }
  }
  const mySkills = new Set(mine.filter((i) => i.field === 'skill').map((i) => norm(i.value)));
  theirs
    .filter((f) => f.kind === 'skill' && mySkills.has(norm(f.text)))
    .slice(0, 3)
    .forEach((f) => out.push({ kind: 'skill', label: f.text, detail: `You both list ${f.text}` }));
  return out;
}

export type Change = {
  person: Person;
  was: { role: string; company: string };
  now: { role: string; company: string };
  connectedOn: string;
};
/**
 * People already in Grid whose role or company differs in the connections file the user just
 * uploaded. Matched by full name only; anything ambiguous (two people with one name) is skipped.
 */
export function exportChanges(connections: Connection[], people: Person[]): Change[] {
  const byName = new Map<string, Connection[]>();
  for (const c of connections) {
    const k = norm(c.name);
    byName.set(k, [...(byName.get(k) || []), c]);
  }
  const out: Change[] = [];
  for (const p of people) {
    const hits = byName.get(norm(p.name)) || [];
    if (hits.length !== 1) continue;
    const c = hits[0];
    if (!c.company && !c.position) continue;
    const companyChanged = !!c.company && !!p.company && !sameOrg(c.company, p.company);
    const [r1, r2] = [norm(p.role), norm(c.position)];
    const roleChanged = !!r1 && !!r2 && !r1.includes(r2) && !r2.includes(r1);
    if (companyChanged || roleChanged)
      out.push({
        person: p,
        was: { role: p.role, company: p.company },
        now: { role: c.position || p.role, company: c.company || p.company },
        connectedOn: c.connectedOn,
      });
  }
  return out;
}

export const BACKGROUND_SOURCE: Record<BackgroundFact['source'], string> = {
  'pasted-profile': 'From their profile, as you pasted it',
  'linkedin-export': 'From your LinkedIn export',
  manual: 'Added by you',
};

/** Opens their profile when the user added one; otherwise LinkedIn's own messaging page. */
export function linkedinHref(kind: 'linkedin' | 'invite', url?: string | null) {
  if (url) return url;
  return kind === 'invite'
    ? 'https://www.linkedin.com/mynetwork/'
    : 'https://www.linkedin.com/messaging/';
}
