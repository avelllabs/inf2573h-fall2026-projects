/*
 * Capture: turning rough notes into a reviewed record of the conversation.
 * Pure helpers, no AI. They power three things the person can see:
 *   - what Grid will look for while they write (signals),
 *   - where each AI-drafted line came from in their notes (cite),
 *   - the review step, where nothing is saved until they confirm it (toReview / fromReview).
 */
import type { Debrief } from './types';
import { nameParts, wordsRe } from './utils';

export type Line = { i: number; text: string; start: number; end: number };

/** Notes split into sentences and lines, with offsets so the UI can highlight them in place. */
export function lines(notes: string): Line[] {
  const out: Line[] = [];
  const re = /[^.!?\n]+(?:[.!?]+|$)/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(notes))) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim();
    if (text.length > 1)
      out.push({
        i: out.length,
        text,
        start: m.index + lead,
        end: m.index + lead + text.length,
      });
    if (re.lastIndex === m.index) re.lastIndex++;
  }
  return out;
}

const STOP = new Set(
  'the and for with that this from have has had was were are you your our their them they she her his him its about into what when how who why which would could should will just also very really some more most than then there here been being over only like make made get got one two lot lots thing things want wants need needs said says told think thinks know knows can not but all any per next week month time today tomorrow'.split(
    ' ',
  ),
);
const stem = (w: string) => w.replace(/(ies|ing|ed|es|s)$/, '');
function words(s: string) {
  return new Set(
    s
      .toLowerCase()
      .replace(/[’']/g, '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !STOP.has(w))
      .map(stem),
  );
}

/**
 * The note line an AI-drafted item most likely came from, or null when nothing in the notes
 * supports it. A null is shown as "Not found in your notes" so the person checks it.
 */
export function cite(text: string, ls: Line[], name = ''): number | null {
  const want = words(text);
  // A name alone is not evidence: it appears in half the notes about that person.
  for (const n of words(name)) want.delete(n);
  if (!want.size) return null;
  let best: number | null = null;
  let score = 0;
  for (const l of ls) {
    const have = words(l.text);
    let shared = 0;
    for (const w of want) if (have.has(w)) shared++;
    const s = shared / Math.min(want.size, Math.max(have.size, 1));
    if (shared >= Math.min(2, want.size) && s > score) {
      score = s;
      best = l.i;
    }
  }
  return score >= 0.4 ? best : null;
}

export type SignalKind = 'learned' | 'promise' | 'offer' | 'thread';
export const SIGNALS: { id: SignalKind; label: string; empty: string }[] = [
  {
    id: 'learned',
    label: 'What you learned',
    empty: 'Advice, a story, something that surprised you',
  },
  { id: 'promise', label: 'What you promised', empty: 'Anything you said you’d send or do' },
  { id: 'offer', label: 'What they offered', empty: 'An intro, a review, a resource' },
  { id: 'thread', label: 'A thread for next time', empty: 'Something to ask or pick up later' },
];
const PROMISE = /\b(i will|i[’']ll|i agreed|i promised|i need to|i[’']m going to|i should send)\b/i;
const LEARNED =
  /\b(said|says|recommended|recommends|suggested|advised|told me|learned|surprised|mentioned|explained|described|thinks|believes)\b/i;
const THREAD =
  /\b(next time|ask (her|him|them) about|follow up on|check back|circle back|curious about|keep in touch|catch up)\b/i;

/** What Grid can already see in the notes, while they're being written. Deterministic; no AI. */
export function signals(notes: string, name: string) {
  const offer = new RegExp(
    `${wordsRe([...nameParts(name), 'they', 'she', 'he'])}\\s+(will|[’']ll|offered|can intro|could intro|is going to|said (they|she|he)[’']?d)\\b`,
    'iu',
  );
  const found: Record<SignalKind, number[]> = { learned: [], promise: [], offer: [], thread: [] };
  for (const l of lines(notes)) {
    if (PROMISE.test(l.text)) found.promise.push(l.i);
    else if (offer.test(l.text)) found.offer.push(l.i);
    if (THREAD.test(l.text)) found.thread.push(l.i);
    else if (LEARNED.test(l.text) && !PROMISE.test(l.text) && !offer.test(l.text))
      found.learned.push(l.i);
  }
  return found;
}

/** Sentence starters for the writing toolbar. They insert text; they never write for you. */
export function starters(name: string) {
  const first = name.split(' ')[0];
  return [
    { id: 'said', label: `${first} said`, text: `${first} said ` },
    { id: 'surprised', label: 'Surprised me', text: 'What surprised me: ' },
    { id: 'promise', label: 'I’ll…', text: 'I’ll ' },
    { id: 'offer', label: `${first} offered`, text: `${first} offered to ` },
    { id: 'thread', label: 'Next time', text: 'Next time, ask about ' },
  ];
}

/* ---------- Review: the AI draft, held in the browser until the person saves it. ---------- */

export type Origin = 'ai' | 'edited';
export type ReviewText = { key: string; text: string; origin: Origin; keep: boolean };
export type ReviewAction = ReviewText & { owner: 'me' | 'them'; due_hint: string | null };
export type Review = {
  summary: ReviewText;
  takeaways: ReviewText[];
  actions: ReviewAction[];
  thread: ReviewText;
  follow_up_draft: string;
};

export function toReview(d: Debrief): Review {
  const t = (text: string, key: string): ReviewText => ({ key, text, origin: 'ai', keep: true });
  return {
    summary: t(d.summary, 'summary'),
    takeaways: d.takeaways.map((x, i) => t(x, `t${i}`)),
    actions: d.action_items.map((a, i) => ({
      ...t(a.text, `a${i}`),
      owner: a.owner,
      due_hint: a.due_hint,
    })),
    thread: t(d.relationship_note, 'thread'),
    follow_up_draft: d.follow_up_draft,
  };
}

/** Only what the person kept, as they left it. */
export function fromReview(r: Review): Debrief {
  const kept = <T extends ReviewText>(xs: T[]) => xs.filter((x) => x.keep && x.text.trim());
  return {
    summary: r.summary.text.trim() || 'Notes captured.',
    takeaways: kept(r.takeaways).map((x) => x.text.trim()),
    action_items: kept(r.actions).map((a) => ({
      text: a.text.trim(),
      owner: a.owner,
      due_hint: a.due_hint,
    })),
    follow_up_draft: r.follow_up_draft,
    relationship_note: r.thread.keep ? r.thread.text.trim() : '',
  };
}

/** How much of the draft the person changed: shown on the saved record, so provenance stays honest. */
export function touched(r: Review) {
  const all = [r.summary, r.thread, ...r.takeaways, ...r.actions];
  return {
    edited: all.filter((x) => x.origin === 'edited' && x.keep).length,
    removed: all.filter((x) => !x.keep).length,
  };
}
