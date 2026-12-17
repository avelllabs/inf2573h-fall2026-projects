/**
 * Catching speech-recognition slips before they're sent: "park designer" when you said "product
 * designer". Grid knows your goal, interests, resume and the people you meet, so a phrase that
 * sounds like one of those but isn't is probably a mishearing. This only ever *suggests*; the
 * learner accepts or keeps what they said.
 */

export type HearingChange = { from: string; to: string };
export type HearingFix = { text: string; changes: HearingChange[] };

/** Career words people say in practice that recognisers often get wrong. */
export const CAREER_TERMS = [
  'product design',
  'product designer',
  'product manager',
  'product management',
  'UX design',
  'UX designer',
  'UX research',
  'UX researcher',
  'UI design',
  'user research',
  'user experience',
  'interaction design',
  'service design',
  'design systems',
  'data science',
  'data scientist',
  'data analyst',
  'data analytics',
  'machine learning',
  'software engineer',
  'software engineering',
  'front end',
  'back end',
  'full stack',
  'information science',
  'informatics',
  'portfolio',
  'case study',
  'capstone',
  'internship',
  'co-op',
  'networking',
  'informational interview',
  'recruiter',
  'stakeholders',
  'usability testing',
  'prototype',
  'wireframes',
  'Figma',
  'accessibility',
];

const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+(?:['-][a-z0-9]+)*/g) || [];

/** A rough sound-alike key: keep the first letter, fold similar sounds, drop vowels and repeats. */
function soundKey(w: string): string {
  const s = w
    .toLowerCase()
    .replace(/ph/g, 'f')
    .replace(/ck|q|c(?![eiy])/g, 'k')
    .replace(/c/g, 's')
    .replace(/z/g, 's')
    .replace(/x/g, 'ks')
    .replace(/dg|j/g, 'g')
    .replace(/v/g, 'f')
    .replace(/[td](?=$)/g, 't');
  const head = s[0] || '';
  const body = s
    .slice(1)
    .replace(/[aeiouyhw]/g, '')
    .replace(/(.)\1+/g, '$1');
  return head + body;
}

function lev(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
}

/** Is `a` each letter of `b` in order (allowing gaps)? */
function within(a: string, b: string) {
  let i = 0;
  for (const ch of b) if (ch === a[i]) i++;
  return i === a.length;
}

const sameWord = (a: string, b: string) =>
  a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a)));

/** Could the recogniser have heard `heard` when `meant` was said? Never true for equal words. */
function soundsLike(heard: string, meant: string): boolean {
  if (heard === meant || heard[0] !== meant[0]) return false;
  if (Math.min(heard.length, meant.length) < 3) return false;
  const a = soundKey(heard);
  const b = soundKey(meant);
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length >= 2 && within(short, long) && long.length - short.length <= 3) return true;
  return lev(heard, meant) <= Math.max(1, Math.floor(meant.length / 4));
}

/** A single word is only a slip when it's spelled almost the same ("Shopfy" for "Shopify"). */
function nearMiss(heard: string, meant: string): boolean {
  if (heard === meant || heard[0] !== meant[0] || meant.length < 4) return false;
  return lev(heard, meant) <= Math.max(1, Math.floor(meant.length / 4));
}

/** Phrases worth protecting, from what Grid knows about this learner and this practice. */
export function hearingVocab(parts: (string | null | undefined)[]): string[] {
  const out = new Set<string>(CAREER_TERMS);
  for (const p of parts) {
    if (!p) continue;
    // Keep short phrases whole (names, roles, skills); split longer text into its proper nouns.
    if (p.split(/\s+/).length <= 4) {
      out.add(p.trim());
      continue;
    }
    for (const m of p.match(/\b[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+){0,2}\b/g) || []) out.add(m);
  }
  return [...out].filter((v) => v.length >= 3 && v.length <= 40);
}

/**
 * Suggest corrections for phrases that sound like something in `vocab` but aren't it. A multi-word
 * phrase needs at least one word heard right ("designer") and the rest to sound alike ("park" for
 * "product"); a single word must be a near miss. Returns null when nothing looks misheard.
 */
export function suggestFix(heard: string, vocab: string[]): HearingFix | null {
  const tokens = heard.split(/(\s+)/);
  const wordIdx = tokens.map((t, i) => (/\S/.test(t) ? i : -1)).filter((i) => i >= 0);
  const plain = wordIdx.map((i) => words(tokens[i])[0] || '');
  const said = ` ${words(heard).join(' ')} `;
  const phrases = vocab
    .map((v) => ({ v, w: words(v) }))
    .filter((x) => x.w.length > 0 && x.w.length <= 3);
  // Every place a vocab phrase could have been misheard, scored so exact words win over stems
  // ("designer" stays "designer") and longer phrases win over single words.
  const found: { s: number; n: number; v: string; score: number }[] = [];
  for (const { v, w } of phrases) {
    if (said.includes(` ${w.join(' ')} `)) continue; // already said right
    for (let s = 0; s + w.length <= plain.length; s++) {
      const win = plain.slice(s, s + w.length);
      let exact = 0;
      let stem = 0;
      let alike = 0;
      for (let k = 0; k < w.length; k++) {
        if (win[k] === w[k]) exact++;
        else if (sameWord(win[k], w[k])) stem++;
        else if (w.length === 1 ? nearMiss(win[k], w[k]) : soundsLike(win[k], w[k])) alike++;
      }
      const ok =
        alike > 0 &&
        exact + stem + alike === w.length &&
        (w.length === 1 ? win[0].length >= 4 : exact + stem >= 1);
      if (ok) found.push({ s, n: w.length, v, score: exact * 3 + stem + w.length * 2 });
    }
  }
  found.sort((a, b) => b.score - a.score);
  const used = new Set<number>();
  const changes: HearingChange[] = [];
  for (const f of found) {
    if (Array.from({ length: f.n }, (_, k) => f.s + k).some((i) => used.has(i))) continue;
    const from = wordIdx
      .slice(f.s, f.s + f.n)
      .map((i) => tokens[i])
      .join(' ')
      .replace(/[.,!?;:]+$/, '');
    changes.push({ from, to: f.v });
    for (let k = 0; k < f.n; k++) used.add(f.s + k);
  }
  if (!changes.length) return null;
  return { text: applyFix(heard, changes), changes };
}

/** Apply accepted changes to the heard text, keeping the rest exactly as it was. */
export function applyFix(heard: string, changes: HearingChange[]): string {
  let out = heard;
  for (const c of changes) {
    const at = out.toLowerCase().indexOf(c.from.toLowerCase());
    if (at < 0) continue;
    out = out.slice(0, at) + c.to + out.slice(at + c.from.length);
  }
  return out;
}

/** Keep only AI-suggested changes that are real: the misheard words are in the text and differ. */
export function validChanges(heard: string, changes: HearingChange[]): HearingChange[] {
  const low = heard.toLowerCase();
  return changes
    .filter(
      (c) =>
        c.from.trim() &&
        c.to.trim() &&
        c.from.trim().toLowerCase() !== c.to.trim().toLowerCase() &&
        low.includes(c.from.trim().toLowerCase()),
    )
    .slice(0, 3);
}

/**
 * How long a pause ends your turn. Mid-thought endings ("and", "so", "the", "um", a trailing comma)
 * get longer, so finishing a sentence never gets cut off.
 */
export function pauseFor(interim: string): number {
  const last = (words(interim).slice(-1)[0] || '').toLowerCase();
  const trailing =
    /,\s*$/.test(interim) ||
    /^(and|or|but|so|because|the|a|an|to|of|in|on|for|with|my|i|um|uh|like|which|that|then|also|is|was|as|at|about)$/.test(
      last,
    );
  return trailing ? 4200 : 2800;
}
