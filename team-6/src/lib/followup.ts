import { nameParts, wordsRe } from './utils';
import { linkedinHref } from './linkedin';
import type { ActionItem, Chat, FollowUp, Person } from './types';

/*
 * The follow-up as a model.
 *
 * A good follow-up after a career conversation does three things (and little else):
 *   1. thanks them for one specific thing they said, so it is clearly not a template,
 *   2. keeps the promise you made, or says when you will,
 *   3. leaves a light next step.
 * So the user picks *what to say* from their own notes, and *where and how* to say it. Grid writes
 * the sentences. Every line in the draft traces back to a note or a promise; nothing is invented.
 */

export type ChannelId = 'email' | 'linkedin' | 'invite' | 'text';
export type Channel = {
  id: ChannelId;
  label: string;
  /** When to choose it, in a few words. */
  hint: string;
  /** Hard character limit set by the platform, if any. */
  limit: number | null;
  subject: boolean;
  signOff: boolean;
};
export const CHANNELS: Channel[] = [
  {
    id: 'email',
    label: 'Email',
    hint: 'For sharing files or links',
    limit: null,
    subject: true,
    signOff: true,
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    hint: 'If you’re already connected',
    limit: null,
    subject: false,
    signOff: true,
  },
  // LinkedIn caps a connection request note at 300 characters.
  {
    id: 'invite',
    label: 'Invite note',
    hint: 'Connect on LinkedIn, 300 characters',
    limit: 300,
    subject: false,
    signOff: false,
  },
  {
    id: 'text',
    label: 'Text',
    hint: 'If you already text each other',
    limit: null,
    subject: false,
    signOff: false,
  },
];
export const channelOf = (id: ChannelId) => CHANNELS.find((c) => c.id === id)!;

export type ToneId = 'warm' | 'professional' | 'brief';
export const TONES: { id: ToneId; label: string }[] = [
  { id: 'warm', label: 'Warm' },
  { id: 'professional', label: 'Professional' },
  { id: 'brief', label: 'Brief' },
];

export type CloseId = 'update' | 'meet' | 'none';
export const CLOSES: { id: CloseId; label: string }[] = [
  { id: 'update', label: 'I’ll keep you posted' },
  { id: 'meet', label: 'Ask to talk again' },
  { id: 'none', label: 'Just thanks' },
];

export type IngredientKind = 'thanks' | 'promise' | 'offer';
export type Ingredient = {
  id: string;
  kind: IngredientKind;
  /** What the user sees on the chip: their own words, short. */
  label: string;
  /** The sentence Grid writes for it, addressed to the person. */
  line: string;
  /** Where it came from, so the draft can show its sources. */
  source: { type: 'note' | 'action'; id: string; quote: string };
  /** A promise to send something: remind the user to attach it. */
  attach?: string;
  /** The open action this line fulfils, so sending can close it. */
  actionId?: string;
};

export type FollowUpSettings = FollowUp;

const first = (name: string) => name.split(' ')[0];
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const trimEnd = (s: string) => s.trim().replace(/[.!?]+$/, '');
const sentences = (text: string) =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Swap third-person pronouns for "you", for a sentence about the person, and fix the verb. */
function toYou(s: string) {
  return s
    .replace(/\b(her|his|their)\b/gi, 'your')
    .replace(/\b(she|he|they)\b/gi, 'you')
    .replace(/\b(hers|his|theirs)\b/gi, 'yours')
    .replace(/\byou is\b/g, 'you are')
    .replace(/\byou was\b/g, 'you were')
    .replace(/\byou has\b/g, 'you have')
    .replace(/\byou does\b/g, 'you do')
    .replace(/\byou doesn[’']t\b/g, 'you don’t')
    .replace(
      /\byou (thinks|says|wants|works|likes|believes|knows|feels|needs|loves|hopes|plans|leads|manages|runs)\b/g,
      (_, v: string) => `you ${v.slice(0, -1)}`,
    );
}

/**
 * Things that are theirs to share, not yours to repeat back: pay, health, contact details, family,
 * immigration status. A note that mentions them never becomes a line in the message; the user can
 * still write it themselves.
 */
export const PRIVATE =
  /\$\s?\d|\b\d+\s?k\b|\bsalary|\bcompensation|\bpaid\b|\bmedical|\bhealth|\bsick\b|\billness|\bdiagnos|\btherapy|\bpregnan|\bmaternity|\bpaternity|\bdivorce|\bvisa\b|\bwork permit|\bimmigration|\blaid off|\bfired\b|\bon leave\b|\bleave next|\b\d{3}[-. )]\s?\d{3}[-. ]\d{4}\b|[\w.+-]+@[\w-]+\.\w/i;

const subjectOf = (name: string) =>
  new RegExp(`^(?:${wordsRe([...nameParts(name), 'she', 'he', 'they'])})\\s+`, 'iu');

/**
 * Turn a note about the person into a line addressed to them.
 * "Sam recommended showing the decisions behind a project." → "Your advice to show…" is risky to
 * conjugate, so it keeps their words: "your advice about showing the decisions behind a project".
 */
export function thanksLine(
  sentence: string,
  name: string,
): { label: string; phrase: string } | null {
  const s = trimEnd(sentence);
  const who = subjectOf(name);
  if (!who.test(s)) return null;
  const rest = s.replace(who, '');
  const m =
    /^(recommended|suggested|advised|encouraged me to|told me to)\s+(?:that\s+)?(.+)$/i.exec(rest);
  if (m) return { label: m[2], phrase: `your advice about ${toYou(m[2])}` };
  const d =
    /^(described|explained|shared|walked me through|talked about|told me about)\s+(.+)$/i.exec(
      rest,
    );
  if (d) return { label: d[2], phrase: `hearing ${toYou(d[2])}` };
  const said = /^(said|mentioned|pointed out)\s+(?:that\s+)?(.+)$/i.exec(rest);
  if (said) return { label: said[2], phrase: `your point that ${toYou(said[2])}` };
  return null;
}

/** "Send Sam the two projects" → "As promised, here are the two projects". */
function promiseLine(text: string, name: string): { line: string; attach?: string } {
  const f = first(name);
  // "I'll send …" and "Send …" are the same promise; written to them, "Jordan’s" is "your".
  const t = trimEnd(text).replace(/^i(?:\s+will|[’']ll)\s+(?=(?:send|share|forward|email)\b)/i, '');
  const toThem = (x: string) =>
    x
      .replace(new RegExp(`${wordsRe([f])}[’']s(?![\\p{L}])`, 'gu'), 'your')
      .replace(new RegExp(wordsRe([f]), 'gu'), 'you');
  const send = new RegExp(
    `^(?:send|share|forward|email)\\s+(?:${f}\\s+|them\\s+|her\\s+|him\\s+)?(.+)$`,
    'i',
  ).exec(t);
  if (send) {
    const what = toThem(
      send[1]
        .replace(/\s+(?:next week|this week|tomorrow|today|by \w+day|on \w+day)$/i, '')
        .replace(new RegExp(`\\s+(?:with|to)\\s+${f}$`, 'i'), ''),
    );
    return { line: `As promised, I’m sending over ${what}.`, attach: what };
  }
  const will = /^i(?:\s+will|[’']ll)\s+(.+)$/i.exec(t);
  if (will) return { line: `I’ll ${toThem(will[1])}.` };
  return { line: `I’m on it: ${lower(toThem(t))}.` };
}

/** What the user can choose to say, drawn only from this chat's notes and promises. */
export function ingredients(chat: Chat, person: Person, actions: ActionItem[]): Ingredient[] {
  const out: Ingredient[] = [];
  const d = chat.debrief_json;
  const pool = Array.from(
    new Set([
      ...(d?.takeaways || []),
      ...sentences(d?.summary || ''),
      ...sentences(chat.notes_raw || ''),
    ]),
  );
  const seen = new Set<string>();
  pool.forEach((s, i) => {
    const key = trimEnd(s).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    if (PRIVATE.test(s)) return;
    const offer = new RegExp(
      `^(?:${wordsRe([...nameParts(person.name), 'she', 'he', 'they'])})\\s+offered\\s+to\\s+(.+)$`,
      'iu',
    ).exec(trimEnd(s));
    if (offer) {
      out.push({
        id: `offer-${i}`,
        kind: 'offer',
        label: `Offered to ${offer[1]}`,
        line: `Thank you for offering to ${offer[1]}. I’d love to take you up on that.`,
        source: { type: 'note', id: chat.id, quote: s },
      });
      return;
    }
    const t = thanksLine(s, person.name);
    if (t)
      out.push({
        id: `thanks-${i}`,
        kind: 'thanks',
        label: t.label.charAt(0).toUpperCase() + t.label.slice(1),
        line: t.phrase,
        source: { type: 'note', id: chat.id, quote: s },
      });
  });
  // Your promises: this chat's first, then anything else still open with this person.
  const mine = actions
    .filter((a) => a.person_id === person.id && a.owner === 'me' && !a.done)
    .sort((a, b) => Number(b.chat_id === chat.id) - Number(a.chat_id === chat.id));
  const said = new Set<string>();
  for (const a of mine) {
    const k = trimEnd(a.text).toLowerCase();
    if (said.has(k)) continue;
    said.add(k);
    const p = promiseLine(a.text, person.name);
    out.push({
      id: `promise-${a.id}`,
      kind: 'promise',
      label: trimEnd(a.text.replace(/^i will\s+/i, '')).replace(/^./, (c) => c.toUpperCase()),
      line: p.line,
      attach: p.attach,
      actionId: a.id,
      source: { type: 'action', id: a.id, quote: a.text },
    });
  }
  return out;
}

/** A sensible first pick: the first specific thanks, the most concrete promise, and any offer. */
export function defaults(list: Ingredient[]): string[] {
  const thanks = list.find((x) => x.kind === 'thanks');
  const promise =
    list.find((x) => x.kind === 'promise' && x.attach) || list.find((x) => x.kind === 'promise');
  const offer = list.find((x) => x.kind === 'offer');
  return [thanks, promise, offer].filter(Boolean).map((x) => x!.id);
}

/** "yesterday", "on Tuesday", "last week". From the chat date, for the opening line. */
export function when(iso: string | null, now = Date.now()) {
  if (!iso) return '';
  const t = new Date(iso);
  const days = Math.floor((now - t.getTime()) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `on ${t.toLocaleDateString('en-US', { weekday: 'long' })}`;
  if (days < 14) return 'last week';
  return 'recently';
}

export type Composed = { subject: string; body: string };

/** Write the message from the user's choices. Deterministic, so the user can trust what changes. */
export function compose(
  opts: {
    channel: ChannelId;
    tone: ToneId;
    close: CloseId;
    include: Ingredient[];
    person: Person;
    me: string;
    chatDate: string | null;
  },
  now = Date.now(),
): Composed {
  const ch = channelOf(opts.channel);
  const f = first(opts.person.name);
  const at = when(opts.chatDate, now);
  const short = opts.tone === 'brief' || opts.channel === 'invite' || opts.channel === 'text';
  const thanks = opts.include.filter((x) => x.kind === 'thanks');
  const promises = opts.include.filter((x) => x.kind === 'promise');
  const offers = opts.include.filter((x) => x.kind === 'offer');

  const hello =
    opts.tone === 'professional' ? `Hi ${f},` : opts.channel === 'text' ? `Hi ${f}!` : `Hi ${f},`;
  const opener =
    opts.tone === 'professional'
      ? `Thank you for your time${at ? ` ${at}` : ''}.`
      : opts.tone === 'brief'
        ? `Thanks for the chat${at ? ` ${at}` : ''}.`
        : `Thank you again for making time to talk${at ? ` ${at}` : ''}.`;

  const specific = thanks.length
    ? opts.tone === 'professional'
      ? `I especially valued ${thanks.map((t) => t.line).join(', and ')}.`
      : opts.tone === 'brief'
        ? `${cap(thanks[0].line)} stuck with me.`
        : `I keep thinking about ${thanks.map((t) => t.line).join(', and ')}.`
    : '';
  const kept = promises.map((p) => p.line).join(' ');
  const offer = offers.length
    ? short
      ? `I’d love your feedback when you have a moment.`
      : offers[0].line
    : '';
  const close =
    opts.close === 'update'
      ? short
        ? 'I’ll keep you posted.'
        : 'I’ll let you know how it goes.'
      : opts.close === 'meet'
        ? short
          ? 'Could we talk again in a few weeks?'
          : 'Would you be open to a short catch-up in a few weeks, once I’ve made some progress?'
        : '';

  const signOff =
    opts.tone === 'professional'
      ? 'Best regards,'
      : opts.tone === 'brief'
        ? 'Thanks,'
        : 'Thanks again,';
  const me = opts.me ? first(opts.me) : '';

  let body: string;
  if (opts.channel === 'invite') {
    // One short paragraph that fits 300 characters: who you are to them, one specific, one line.
    body = fit(
      [
        hello,
        `Thanks for the chat${at ? ` ${at}` : ''}${thanks[0] ? `, especially ${thanks[0].line}` : ''}.`,
        close || 'I’d love to stay in touch.',
      ],
      ch.limit!,
    );
  } else {
    const paras = [
      hello,
      [opener, specific].filter(Boolean).join(' '),
      [kept, offer].filter(Boolean).join(' '),
      close,
      ch.signOff ? `${signOff}${me ? `\n${me}` : ''}` : '',
    ].filter(Boolean);
    body = paras.join('\n\n');
    if (ch.limit && body.length > ch.limit) body = body.slice(0, ch.limit);
  }

  const topic = promises.find((p) => p.attach)?.attach;
  const subject = ch.subject
    ? topic
      ? `${opts.tone === 'brief' ? 'Thanks' : 'Thank you'}, and ${topic.replace(/^my\s+/i, 'my ')}`
      : opts.tone === 'professional'
        ? `Thank you for your time${at ? ` ${at}` : ''}`
        : `Thanks for the chat${at && at !== 'recently' ? ` ${at}` : ''}`
    : '';
  return { subject: cap(subject), body };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Join lines with spaces, dropping the middle ones until it fits the limit. */
function fit(parts: string[], limit: number) {
  const [hello, ...rest] = parts;
  let text = `${hello} ${rest.join(' ')}`;
  while (text.length > limit && rest.length > 1) {
    rest.splice(rest.length - 2, 1);
    text = `${hello} ${rest.join(' ')}`;
  }
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

export type Check = { id: string; ok: boolean; label: string; tip?: string };

/**
 * A few checks a careful friend would make before you hit send. They read the text the user will
 * actually send, edits included, so they stay true after editing.
 */
export function checks(opts: {
  body: string;
  subject: string;
  channel: ChannelId;
  person: Person;
  include: Ingredient[];
}): Check[] {
  const ch = channelOf(opts.channel);
  const f = first(opts.person.name);
  const text = opts.body;
  const out: Check[] = [];
  const thanks = opts.include.filter((x) => x.kind === 'thanks');
  const specific = thanks.some((t) =>
    keyWords(t.label).some((w) => text.toLowerCase().includes(w)),
  );
  out.push({
    id: 'specific',
    ok: specific,
    label: specific ? 'Mentions something specific they said' : 'Add one specific thing they said',
    tip: specific ? undefined : 'A detail from the chat is what makes a thank-you land.',
  });
  // A note *to* Sam should not talk *about* Sam.
  const slip = new RegExp(
    `\\b${f}\\s+(recommended|said|suggested|offered|mentioned|explained|described)\\b`,
    'i',
  ).test(text.split('\n').slice(1).join('\n'));
  out.push({
    id: 'voice',
    ok: !slip,
    label: slip ? `Talks about ${f}, not to ${f}` : `Written to ${f}`,
    tip: slip ? `Change “${f} recommended…” to “you recommended…”.` : undefined,
  });
  const len = text.length;
  if (ch.limit)
    out.push({
      id: 'length',
      ok: len <= ch.limit,
      label: `${len} / ${ch.limit} characters`,
      tip: len > ch.limit ? 'LinkedIn will cut anything past the limit.' : undefined,
    });
  else {
    const words = text.split(/\s+/).filter(Boolean).length;
    out.push({
      id: 'length',
      ok: words <= 150,
      label: `${words} words`,
      tip: words > 150 ? 'Follow-ups under 150 words get read.' : undefined,
    });
  }
  if (ch.subject)
    out.push({
      id: 'subject',
      ok: opts.subject.trim().length > 0,
      label: opts.subject.trim() ? 'Has a subject line' : 'Add a subject line',
    });
  return out;
}

const STOP = new Set([
  'the',
  'a',
  'an',
  'of',
  'to',
  'and',
  'or',
  'in',
  'on',
  'for',
  'with',
  'about',
  'your',
  'my',
  'behind',
  'over',
  'how',
]);
function keyWords(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 4 && !STOP.has(w))
    .slice(0, 4);
}

/** The thing to attach, if a promise in the message is "send them X" and the channel can carry it. */
export function attachments(include: Ingredient[]) {
  return include.filter((x) => x.kind === 'promise' && x.attach).map((x) => x.attach!);
}

/** A link that opens the message where it will be sent. Nothing is sent by Grid. */
/**
 * Where "open" goes. LinkedIn messages and invitation notes open on the person's own profile when
 * the user saved its address (that's where Message and Connect live); otherwise LinkedIn's
 * messaging page, or My Network for an invitation.
 */
export function openHref(channel: ChannelId, c: Composed, profileUrl?: string | null) {
  if (channel === 'email')
    return `mailto:?subject=${encodeURIComponent(c.subject)}&body=${encodeURIComponent(c.body)}`;
  if (channel === 'text') return `sms:?&body=${encodeURIComponent(c.body)}`;
  return linkedinHref(channel === 'invite' ? 'invite' : 'linkedin', profileUrl);
}
