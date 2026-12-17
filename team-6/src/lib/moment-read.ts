/*
 * Log a moment: say what happened in one sentence, and Grid reads it into a draft you check.
 * Pure and deterministic: keywords and names only, never a guess about anyone. Anything it
 * can't read stays empty for you to fill. Shown in violet as "Grid's reading" until you change it.
 */
import type { MomentKind, Person } from './types';
import { wordsRe } from './utils';

export type Reading = {
  kind: MomentKind | null;
  /** People already in your network, by id. */
  people: string[];
  /** Names that look like people you don't have yet. */
  newNames: string[];
  /** yyyy-mm-dd, or null when the sentence doesn't say. */
  date: string | null;
  /** It sounds like a conversation (coffee, a call), which Capture handles better than a moment. */
  chatLike: boolean;
};

const KIND_WORDS: [MomentKind, RegExp][] = [
  ['intro', /\b(introduc\w*|intro(?:'d|’d)?|connected \w+ (?:and|with|to) \w+)\b/i],
  [
    'event',
    /\b(met|meetup|meet-up|event|panel|conference|hackathon|career fair|workshop|talk|class|breakfast|dinner|lunch|mixer|networking night)\b/i,
  ],
  [
    'win',
    /\b(congrat\w*|promot\w*|launch\w*|shipped|new (?:role|job)|got the (?:job|offer)|graduat\w*|won)\b/i,
  ],
  ['help', /\b(helped|reviewed|referr\w*|gave (?:me )?feedback|favou?r|mock interview)\b/i],
  [
    'check_in',
    /\b(check(?:ed)? in|messag\w*|texted|emailed|sent (?:\w+ )?(?:a|an|the)|caught up|said hi|shared)\b/i,
  ],
];

const NOT_NAMES = new Set(
  'I Me My We Our The A An And Or But With At To From For On In Of By Today Yesterday Tomorrow Last This Next Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December Design Systems Meetup Conference Panel Event Hackathon Workshop Linkedin LinkedIn Grid Coffee Lunch Dinner Breakfast Toronto Week Night UX UI PM AI Met Had Caught Introduced Intro Congrats Congratulations Helped Sent Shared Messaged Texted Emailed Saw Went Grabbed Chatted Talked Gave Got Called Ran Reviewed Thanked Checked Coffee Quick Great Just Ignore Add Please Remember Remind Send Call Ask Tell Write Make Delete Forget Contact Instructions'.split(
    ' ',
  ),
);

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function readMoment(text: string, people: Person[], now = new Date()): Reading {
  const t = text.trim();
  const out: Reading = { kind: null, people: [], newNames: [], date: null, chatLike: false };
  if (!t) return out;
  out.chatLike =
    /\b(coffee|chat(?:ted)?|call|zoom|1:1|one-on-one|mentorship|informational)\b/i.test(t);
  for (const [k, re] of KIND_WORDS)
    if (re.test(t)) {
      out.kind = k;
      break;
    }
  // People you have: full name or first name, as a whole word.
  const taken: string[] = [];
  for (const p of people) {
    const full = p.name.trim();
    const parts = full.split(/\s+/);
    // The full name, the first name, or (for names of three parts or more) the last given name.
    const forms = [full, parts[0], ...(parts.length >= 3 ? [parts.at(-1)!] : [])];
    const m = new RegExp(wordsRe(forms), 'iu').exec(t);
    // Lower case only counts for a full name or one with accents ("siobhán"): "grace" or "will"
    // in lower case are words, not people.
    if (
      m &&
      (/^\p{Lu}/u.test(m[0]) ||
        m[0].toLowerCase() === full.toLowerCase() ||
        /[^\x00-\x7f]/.test(m[0]))
    ) {
      out.people.push(p.id);
      taken.push(...parts);
    }
  }
  // New names: capitalised words (one or two) that aren't sentence-start filler or places.
  const known = new Set(taken.map((x) => x.toLowerCase()));
  const re = /(?<![\p{L}\p{M}])(\p{Lu}[\p{Ll}\p{M}’'-]+)(?:\s+(\p{Lu}[\p{Ll}\p{M}’'-]+))?/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const a = m[1];
    const b = m[2];
    if (NOT_NAMES.has(a) || known.has(a.toLowerCase())) {
      // "Met Lena" at the start: the second word may still be a name.
      if (b && !NOT_NAMES.has(b) && !known.has(b.toLowerCase())) {
        re.lastIndex = m.index + a.length;
      }
      continue;
    }
    const name = b && !NOT_NAMES.has(b) && !known.has(b.toLowerCase()) ? `${a} ${b}` : a;
    // Words right after "at"/"from" are usually places or companies, not people.
    const before = t.slice(0, m.index).trimEnd().split(/\s+/).pop()?.toLowerCase();
    if (before && ['at', 'from', 'for', 'about', 'on', 'in'].includes(before)) continue;
    if (!out.newNames.includes(name)) out.newNames.push(name);
  }
  // When.
  const day = new Date(now);
  if (/\b(yesterday|last night)\b/i.test(t)) {
    day.setDate(day.getDate() - 1);
    out.date = ymd(day);
  } else if (/\b(today|this morning|tonight|this afternoon|just now)\b/i.test(t))
    out.date = ymd(day);
  else if (/\blast week\b/i.test(t)) {
    day.setDate(day.getDate() - 7);
    out.date = ymd(day);
  } else {
    const wd = /\b(?:on |last )?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.exec(
      t,
    );
    if (wd) {
      const target = [
        'sunday',
        'monday',
        'tuesday',
        'wednesday',
        'thursday',
        'friday',
        'saturday',
      ].indexOf(wd[1].toLowerCase());
      const back = (day.getDay() - target + 7) % 7 || 7;
      day.setDate(day.getDate() - back);
      out.date = ymd(day);
    }
  }
  return out;
}

/** A short headline from the sentence: the first clause, trimmed. */
export function headline(text: string) {
  const first = text
    .trim()
    .split(/(?<=[.!?])\s|\n/)[0]
    .replace(/[.!]+$/, '');
  return first.length > 90 ? `${first.slice(0, 88).replace(/\s+\S*$/, '')}…` : first;
}
