import { nextFor } from './people';
import { lastTogether } from './circle';
import type { Person, Workspace } from './types';

/*
 * The People Map as a model. Every visual property maps to a recorded fact, and nothing else:
 *
 *   column   when you last talked (time lens) or how you met (origin lens). Facts from your records.
 *   order    within a column, most recent first. Not importance.
 *   line     only between two people GRID has a record linking: an introduction you made, an event
 *            you were both at, or a note you wrote saying you met one through the other. Each line
 *            carries its evidence. Shared interests are NOT lines: tags you typed don't connect people.
 *   dot      something open with that person: a planned chat, a thank-you to send, a promise.
 *
 * Nothing encodes closeness, importance, strength or similarity, because GRID has no evidence for them.
 */

const DAY = 86400000;
export type Lens = 'when' | 'how';
export type Column = { id: string; label: string; hint: string };

export const WHEN_COLUMNS: Column[] = [
  { id: 'week', label: 'This week', hint: 'Talked in the last 7 days' },
  { id: 'month', label: 'This month', hint: '8 to 31 days ago' },
  { id: 'quarter', label: '1–3 months', hint: '1 to 3 months ago' },
  { id: 'older', label: 'Longer ago', hint: 'More than 3 months ago' },
  { id: 'none', label: 'Not yet', hint: 'Added, nothing recorded together yet' },
];
export const HOW_COLUMNS: Column[] = [
  { id: 'intro', label: 'Introduced', hint: 'You introduced them to someone, or were introduced' },
  { id: 'event', label: 'Together', hint: 'At an event, or in a moment you recorded with others' },
  {
    id: 'through',
    label: 'Through someone',
    hint: 'Your note says you met through another person',
  },
  { id: 'direct', label: 'Directly', hint: 'Everyone else you added' },
];

export type LinkKind = 'intro' | 'event' | 'through';
export type Link = {
  a: string;
  b: string;
  kind: LinkKind;
  /** Short, for the line itself. */
  label: string;
  /** Where GRID got it from, in words. */
  evidence: string;
  date: string | null;
};

const first = (n: string) => n.split(' ')[0];
const fmt = (iso: string) =>
  new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(iso),
  );

export function whenColumn(w: Workspace, personId: string, now = Date.now()) {
  const last = lastTogether(personId, w, now);
  if (!last) return { column: 'none', last: null };
  const d = (now - new Date(last).getTime()) / DAY;
  return { column: d <= 7 ? 'week' : d <= 31 ? 'month' : d <= 92 ? 'quarter' : 'older', last };
}

/** Recorded links only. One per pair, keeping the most direct kind (intro > event > through). */
export function links(w: Workspace): Link[] {
  const out = new Map<string, Link>();
  const rank: Record<LinkKind, number> = { intro: 3, event: 2, through: 1 };
  const add = (l: Link) => {
    if (l.a === l.b) return;
    const k = l.a < l.b ? `${l.a}|${l.b}` : `${l.b}|${l.a}`;
    const had = out.get(k);
    if (!had || rank[l.kind] > rank[had.kind]) out.set(k, l);
  };
  for (const m of w.moments || []) {
    if (m.person_ids.length < 2 || m.intro_status === 'idea') continue;
    const ids = m.person_ids;
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++)
        add(
          m.kind === 'intro'
            ? {
                a: ids[i],
                b: ids[j],
                kind: 'intro',
                label: 'You introduced them',
                evidence: `Your introduction, ${fmt(m.happened_at)}${m.intro_status === 'connected' ? '. They connected.' : ''}`,
                date: m.happened_at,
              }
            : {
                a: ids[i],
                b: ids[j],
                kind: 'event',
                // Only an event is "both there"; a shared note or win only says they were mentioned together.
                label: m.kind === 'event' ? 'Both there' : 'In the same note',
                evidence: `${m.kind === 'event' ? 'Event' : 'Your note'} “${m.title}”, ${fmt(m.happened_at)}`,
                date: m.happened_at,
              },
        );
  }
  // "Met through X" only when your own note names them.
  for (const p of w.people) {
    if (!p.met) continue;
    for (const q of w.people) {
      if (q.id === p.id) continue;
      const re = new RegExp(`\\b${first(q.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (re.test(p.met))
        add({
          a: p.id,
          b: q.id,
          kind: 'through',
          label: 'Met through',
          evidence: `Your note on ${first(p.name)}: “${p.met}”`,
          date: null,
        });
    }
  }
  return [...out.values()];
}

export function howColumn(personId: string, all: Link[]) {
  const mine = all.filter((l) => l.a === personId || l.b === personId);
  return mine.some((l) => l.kind === 'intro')
    ? 'intro'
    : mine.some((l) => l.kind === 'event')
      ? 'event'
      : mine.some((l) => l.kind === 'through')
        ? 'through'
        : 'direct';
}

export type Open = { label: string; href: string };
/** Things worth returning to with this person: the shared queue, read through `nextFor`. */
export function openWith(w: Workspace, personId: string, now = Date.now()): Open[] {
  return (
    nextFor(w, personId, now)
      // The dot counts real open things: chats, notes, follow-ups, promises and offers.
      .filter((n) => ['chat', 'capture', 'follow_up', 'owe', 'offer'].includes(n.kind))
      .map((n) => ({ label: `${n.label}: ${n.detail}`, href: n.href }))
  );
}

export function conversations(w: Workspace, personId: string) {
  return w.chats.filter((c) => c.person_id === personId && c.status === 'debriefed').length;
}

export type Cell = { person: Person; column: string; last: string | null; open: number };
export function cells(w: Workspace, lens: Lens, now = Date.now()): Cell[] {
  const all = links(w);
  return w.people
    .map((p) => {
      const when = whenColumn(w, p.id, now);
      return {
        person: p,
        column: lens === 'when' ? when.column : howColumn(p.id, all),
        last: when.last,
        open: openWith(w, p.id, now).length,
      };
    })
    .sort(
      (x, y) =>
        (y.last || '').localeCompare(x.last || '') || x.person.name.localeCompare(y.person.name),
    );
}
