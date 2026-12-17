/*
 * People: who needs you, and what's next with each person. Pure helpers, no AI.
 *
 * V7: one queue. What's next with a person comes from the recommender's queue (recommend.ts), the
 * same ranked list Home takes its top items from, so Home, People, a person's page and the map
 * agree on what is open, how it's worded, its date and its order. Hiding something on Home hides
 * it here too. Only records the queue deliberately leaves out of attention are added after it:
 * a chat more than a week away, an older unsent follow-up, an offer they made, someone you haven't
 * talked to yet. Every item still comes from your own records. Never a guess about the person.
 */
import { calendarDays } from './utils';
import { daysOverdue, lastTogether } from './circle';
import { REC_LABEL, recommend, type QueueItem, type RecKind } from './recommend';
import type { Workspace } from './types';

export type NextKind =
  | 'chat'
  | 'capture'
  | 'follow_up'
  | 'owe'
  | 'offer'
  | 'rhythm'
  | 'new'
  | 'ask'
  | 'reflect'
  | 'intro'
  | 'new_role'
  | 'practice';
export type Next = {
  kind: NextKind;
  /** Short label for a list row or chip. */
  label: string;
  /** The specific item, in your words where possible. */
  detail: string;
  /** Where acting on it happens. */
  href: string;
  cta: string;
  /** Present for promises, so they can be ticked off in place. */
  actionId?: string;
  /** Higher comes first. Queue items lead, in queue order; context records follow. */
  weight: number;
  /** The queue item it is, so acting on it here counts on Home too. */
  key?: string;
  /** Also on Home right now. */
  onHome?: boolean;
};

/** "I will share my draft." -> "Share my draft". */
export const asTask = (t: string) => {
  const s = t
    .trim()
    .replace(/[.!]+$/, '')
    .replace(/^(i will|i[’']ll|i need to|i should|i agreed to|i promised to)\s+/i, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const KIND: Record<RecKind, NextKind> = {
  prep: 'chat',
  capture: 'capture',
  event_capture: 'capture',
  reflect: 'reflect',
  commitment: 'owe',
  follow_up: 'follow_up',
  practice: 'practice',
  intro: 'intro',
  reconnect: 'rhythm',
  skill: 'practice',
  ask: 'ask',
  new_role: 'new_role',
};
const chatLabel = (iso: string, now: number) => {
  const d = calendarDays(iso, now);
  return d <= 0 ? 'Chat today' : d === 1 ? 'Chat tomorrow' : `Chat in ${d} days`;
};

/** A queue item, worded for a person's row or page. `i` is its place in the whole queue. */
function fromQueue(q: QueueItem, w: Workspace, now: number, i: number): Next {
  const kind = KIND[q.kind];
  const action = q.evidence.find((e) => e.source === 'action');
  const chatId = q.evidence.find((e) => e.source === 'chat')?.id;
  const chat = chatId ? w.chats.find((c) => c.id === chatId) : undefined;
  return {
    kind,
    label:
      kind === 'chat' && chat?.scheduled_at ? chatLabel(chat.scheduled_at, now) : REC_LABEL[q.kind],
    detail:
      kind === 'owe' && action
        ? asTask(action.quote)
        : kind === 'chat' && chat
          ? chat.goal
          : q.title,
    href: q.action.href,
    cta: kind === 'owe' ? 'Mark done' : q.action.label,
    actionId: kind === 'owe' ? action?.id : undefined,
    weight: 1000 - i,
    key: q.key,
    onHome: q.onHome,
  };
}

/** Records about a person that the queue may leave out of attention, keyed like its items. */
function records(w: Workspace, personId: string, now: number): (Next & { key?: string })[] {
  const out: (Next & { key?: string })[] = [];
  const person = w.people.find((p) => p.id === personId);
  if (!person) return out;
  const first = person.name.split(' ')[0];
  const chats = w.chats.filter((c) => c.person_id === personId);
  for (const c of chats) {
    if (c.status !== 'prepped' || !c.scheduled_at) continue;
    const t = new Date(c.scheduled_at).getTime();
    if (t > now - 2 * 3600000)
      out.push({
        kind: 'chat',
        label: chatLabel(c.scheduled_at, now),
        detail: c.goal,
        href: `/app/chats/${c.id}?tab=prep`,
        cta: 'Open your plan',
        weight: 100 - Math.min(calendarDays(c.scheduled_at, now), 30),
        key: `prep:${c.id}`,
      });
    else
      out.push({
        kind: 'capture',
        label: 'Notes to add',
        detail: `Your chat about “${c.goal.replace(/[.!?]+$/, '')}”`,
        href: `/app/chats/${c.id}?tab=reflect`,
        cta: 'Add notes',
        weight: 90,
        key: `capture:${c.id}`,
      });
  }
  const unsent = chats.find((c) => c.status === 'debriefed' && !c.follow_up_sent);
  if (unsent)
    out.push({
      kind: 'follow_up',
      label: 'Follow-up not sent',
      detail: `Thank ${first} for your chat`,
      href: `/app/chats/${unsent.id}?tab=follow-up`,
      cta: 'Write your follow-up',
      weight: 80,
      key: `follow_up:${unsent.id}`,
    });
  for (const a of w.action_items.filter((a) => a.person_id === personId && !a.done)) {
    if (a.owner === 'me')
      out.push({
        kind: 'owe',
        label: 'You said you’d',
        detail: asTask(a.text),
        href: `/app/people/${personId}`,
        cta: 'Mark done',
        actionId: a.id,
        weight: 60,
        key: `commitment:${a.id}`,
      });
    else
      out.push({
        kind: 'offer',
        label: `${first} offered`,
        detail: a.text
          .replace(new RegExp(`^${first}\\s+(offered to|will)\\s+`, 'i'), '')
          .replace(/^./, (c) => c.toUpperCase()),
        href: `/app/chats/new?person=${personId}`,
        cta: 'Take them up on it',
        weight: 40,
      });
  }
  const overdue = daysOverdue(person, w, now);
  if (overdue > 0)
    out.push({
      kind: 'rhythm',
      label: 'Due for a check-in',
      detail: `${overdue} day${overdue === 1 ? '' : 's'} past the check-in rhythm you set`,
      href: `/app/chats/new?person=${personId}`,
      cta: 'Plan a check-in',
      weight: 30,
      key: `reconnect:${personId}:`,
    });
  if (!lastTogether(personId, w, now) && !chats.length)
    out.push({
      kind: 'new',
      label: 'No chat yet',
      detail: person.met ? `You met: ${person.met}` : 'No conversation recorded yet',
      href: `/app/chats/new?person=${personId}`,
      cta: 'Plan a first chat',
      weight: 10,
    });
  return out;
}

/**
 * What's next with every person, from one run of the queue. Use this for lists; `nextFor` is the
 * same thing for one person.
 */
export function nextForAll(w: Workspace, now = Date.now()): Map<string, Next[]> {
  const { queue, trace } = recommend(w, { now });
  const considered = trace.map((t) => t.candidate.key);
  const map = new Map<string, Next[]>();
  for (const p of w.people) {
    // About the relationship only: practice and skills belong to Learn, even when a session was
    // linked to this person's chat (the chat's own item already offers the rehearsal).
    const mine = queue.filter(
      (q) => q.personIds.includes(p.id) && q.kind !== 'practice' && q.kind !== 'skill',
    );
    // Weight is the item's place in the whole queue, so People sorts in Home's order.
    const fromQ = mine.map((q) => fromQueue(q, w, now, queue.indexOf(q)));
    const covered = mine.map((q) => q.key);
    // A record the queue considered and held back (hidden, done, a duplicate) stays out. One it
    // never considered (outside its time window) is still open, so it follows the queue's items.
    const rest = records(w, p.id, now).filter(
      (n) =>
        !n.key ||
        (!covered.some((k) => k.startsWith(n.key!)) &&
          !considered.some((k) => k.startsWith(n.key!))),
    );
    map.set(p.id, [...fromQ, ...rest.sort((a, b) => b.weight - a.weight)]);
  }
  return map;
}
export const nextFor = (w: Workspace, personId: string, now = Date.now()): Next[] =>
  nextForAll(w, now).get(personId) || [];

/** "Needs you": the kinds that ask something of you now. Offers, ideas and new people can wait. */
const URGENT: NextKind[] = ['chat', 'capture', 'follow_up', 'owe', 'rhythm', 'ask'];
export function needsYou(w: Workspace, now = Date.now(), all = nextForAll(w, now)) {
  return w.people
    .map((p) => ({ person: p, next: (all.get(p.id) || []).filter((n) => URGENT.includes(n.kind)) }))
    .filter((x) => x.next.length)
    .sort((a, b) => b.next[0].weight - a.next[0].weight);
}

export type PeopleFilter = 'all' | 'needs' | 'upcoming' | 'new';
export function filterOf(
  w: Workspace,
  personId: string,
  now = Date.now(),
  n: Next[] = nextFor(w, personId, now),
): PeopleFilter[] {
  const out: PeopleFilter[] = ['all'];
  if (n.some((x) => URGENT.includes(x.kind))) out.push('needs');
  if (n.some((x) => x.kind === 'chat')) out.push('upcoming');
  if (n.some((x) => x.kind === 'new')) out.push('new');
  return out;
}

/** Search everything you wrote about them, so "portfolio feedback" finds who can help. */
export function matches(p: Workspace['people'][number], q: string) {
  const query = q.trim().toLowerCase();
  if (!query) return true;
  return [
    p.name,
    p.role,
    p.company,
    p.met,
    p.notes,
    p.looking_for,
    p.can_help_with,
    ...(p.interests || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(query);
}

/* ---------- Paste what you know ---------- */

export type ContactDraft = {
  name: string;
  role: string;
  company: string;
  met: string;
  looking_for: string;
  can_help_with: string;
};
const EMPTY: ContactDraft = {
  name: '',
  role: '',
  company: '',
  met: '',
  looking_for: '',
  can_help_with: '',
};

/**
 * The sample AI's reading of pasted text: a LinkedIn headline, an email signature, or notes.
 * Takes only what is written; anything it can't find stays empty for you to fill.
 */
export function parseContact(text: string): ContactDraft {
  const d = { ...EMPTY };
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return d;
  // Any script: "José Núñez", "Siobhán O’Neill", "Nguyễn Thị Lan".
  const nameLine = lines.find((l) =>
    /^\p{Lu}[\p{L}\p{M}'’-]+(\s+\p{Lu}[\p{L}\p{M}'’-]+){1,2}$/u.test(l),
  );
  if (nameLine) d.name = nameLine;
  const rest = lines.filter((l) => l !== nameLine).join('\n');
  const at = /^(.+?)\s+(?:at|@)\s+([A-Z][\w&.’' -]+?)(?:[.,|·\n]|$)/m.exec(rest);
  const sep = /^([^|·,\n]{3,60})\s*[|·,]\s*([A-Z][^|·,\n]{1,60})$/m.exec(rest);
  if (at) {
    d.role = at[1].replace(/^(i'?m|i am|she'?s|he'?s|they'?re)\s+(an?\s+)?/i, '').trim();
    d.company = at[2].trim();
  } else if (sep) {
    d.role = sep[1].trim();
    d.company = sep[2].trim();
  }
  const met = /\b(?:met|meet)\s+(?:at|through|via|during)\s+([^.\n]+)/i.exec(rest);
  if (met) d.met = met[1].trim().replace(/^./, (c) => c.toUpperCase());
  const intro = /\b(?:intro(?:duced)?\s+(?:by|from)|via)\s+([A-Z][^.\n]+)/.exec(rest);
  if (!d.met && intro) d.met = `Introduced by ${intro[1].trim()}`;
  const looking = /\blooking for\s+([^.\n]+)/i.exec(rest);
  if (looking) d.looking_for = looking[1].trim().replace(/^./, (c) => c.toUpperCase());
  const help =
    /\b(?:can help with|happy to help with|offered to help with|knows a lot about)\s+([^.\n]+)/i.exec(
      rest,
    );
  if (help) d.can_help_with = help[1].trim().replace(/^./, (c) => c.toUpperCase());
  return d;
}
