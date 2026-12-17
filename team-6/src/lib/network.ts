/*
 * The People Map as a radial chart, centred on you. Every visual property maps to a recorded fact:
 *
 *   ring     when you were last together (this month, 1–3 months, longer ago, no chat yet).
 *            Labelled on the chart. It is time, not closeness.
 *   wedge    a circle: people your records connect to each other (an intro you made, an event
 *            you were all at, a note that you met one through another). Named on the rim.
 *   chord    one recorded link, with its evidence. Grid's intro ideas are drawn differently
 *            (violet, dashed) because they are suggestions, not records.
 *   dot      something open with that person.
 *
 * Why: jobs tend to come through weaker, less-recent ties, and people who bridge separate circles
 * hear about more. A map that shows circles, who links them, and who you haven't seen in a while
 * makes both visible. It never encodes closeness, importance or strength: Grid has no evidence.
 */
import { introIdeas } from './circle';
import { links, whenColumn, type Link } from './people-map';
import type { Person, Workspace } from './types';

export const VIEW = { w: 1000, h: 760, cx: 500, cy: 380, r: [158, 226, 280, 326], inner: 78 };
/** Kept clear at the top of the chart, so ring labels never sit under a face. */
const TOP_GAP = 0.6;
export const RINGS = [
  { label: 'This month', hint: 'Last together in the past month' },
  { label: '1–3 months', hint: 'Last together 1 to 3 months ago' },
  { label: 'Longer ago', hint: 'More than 3 months since you were together' },
  { label: 'No chat yet', hint: 'Added, nothing recorded together yet' },
];
const ringOf = (col: string) =>
  col === 'week' || col === 'month' ? 0 : col === 'quarter' ? 1 : col === 'older' ? 2 : 3;

export type Circle = {
  id: string;
  name: string;
  hint: string;
  members: string[];
  solo?: boolean;
  /** Why these people are grouped: they share a company, an event, or a person who links them. */
  basis: 'company' | 'event' | 'person' | 'none';
};
const first = (n: string) => n.split(' ')[0];

/**
 * Communities over recorded links (greedy modularity: merge the two groups whose joining most
 * raises modularity, until no merge helps). Unlike "anyone connected", this still finds separate
 * circles when a chain of links runs through everyone. People with no link share one wedge.
 */
export function communities(ids: string[], edges: [string, string][]) {
  const m = edges.length;
  const of = new Map(ids.map((i) => [i, i]));
  if (!m) return ids.map((i) => [i]);
  const deg = new Map<string, number>();
  for (const [a, b] of edges) for (const x of [a, b]) deg.set(x, (deg.get(x) || 0) + 1);
  for (;;) {
    const between = new Map<string, number>();
    for (const [a, b] of edges) {
      const ca = of.get(a)!;
      const cb = of.get(b)!;
      if (ca === cb) continue;
      const k = ca < cb ? `${ca}|${cb}` : `${cb}|${ca}`;
      between.set(k, (between.get(k) || 0) + 1);
    }
    const share = new Map<string, number>();
    for (const i of ids) {
      const c = of.get(i)!;
      share.set(c, (share.get(c) || 0) + (deg.get(i) || 0) / (2 * m));
    }
    let best: [string, string, number] | null = null;
    for (const k of [...between.keys()].sort()) {
      const [x, y] = k.split('|');
      const dq = 2 * (between.get(k)! / (2 * m) - share.get(x)! * share.get(y)!);
      if (!best || dq > best[2] + 1e-9) best = [x, y, dq];
    }
    if (!best || best[2] <= 0) break;
    for (const i of ids) if (of.get(i) === best[1]) of.set(i, best[0]);
  }
  const groups = new Map<string, string[]>();
  for (const i of ids) groups.set(of.get(i)!, [...(groups.get(of.get(i)!) || []), i]);
  return [...groups.values()];
}

export function circlesOf(w: Workspace, all: Link[]): Circle[] {
  const ids = w.people.map((p) => p.id);
  const groups = communities(
    ids,
    all.filter((l) => ids.includes(l.a) && ids.includes(l.b)).map((l) => [l.a, l.b]),
  );
  const person = (id: string) => w.people.find((p) => p.id === id)!;
  const out: Circle[] = [];
  const solo: string[] = [];
  for (const members of groups) {
    if (members.length < 2) {
      solo.push(...members);
      continue;
    }
    out.push({ id: [...members].sort()[0], members, ...nameOf(w, members, all, person) });
  }
  out.sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name));
  if (solo.length)
    out.push({
      id: 'solo',
      name: 'On their own',
      hint: 'No recorded link to anyone else on your map yet',
      members: solo,
      solo: true,
      basis: 'none',
    });
  return out;
}

/** A circle's name, from the records that made it: a shared company, an event, or its hub. */
function nameOf(w: Workspace, members: string[], all: Link[], person: (id: string) => Person) {
  const set = new Set(members);
  const companies = new Map<string, number>();
  for (const id of members) {
    const c = person(id).company.trim();
    if (c) companies.set(c, (companies.get(c) || 0) + 1);
  }
  const events = (w.moments || []).filter(
    (m) => m.kind === 'event' && m.person_ids.filter((id) => set.has(id)).length >= 2,
  );
  const degree = new Map<string, number>();
  for (const l of all)
    if (set.has(l.a) && set.has(l.b))
      for (const id of [l.a, l.b]) degree.set(id, (degree.get(id) || 0) + 1);
  const hub = [...degree.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || members[0];
  const topCompany = [...companies.entries()].sort((a, b) => b[1] - a[1])[0];
  if (topCompany && topCompany[1] >= Math.max(2, Math.ceil(members.length / 2)))
    return {
      name: topCompany[0],
      hint: `${topCompany[1]} of them work at ${topCompany[0]}`,
      basis: 'company' as const,
    };
  const titled = events
    .map((e) => e.title.replace(/\s+with\s+.+$/i, ''))
    .find((t) => t.split(/\s+/).length >= 2);
  if (titled) {
    const t = titled;
    return {
      name: t.length > 30 ? `${t.slice(0, 30).replace(/\s+\S*$/, '')}…` : t,
      hint: `You logged them together at “${events.find((e) => e.title.startsWith(t))?.title || t}”`,
      basis: 'event' as const,
    };
  }
  return {
    name: `Around ${first(person(hub).name)}`,
    hint: `${first(person(hub).name)} links the most people here`,
    basis: 'person' as const,
  };
}

export type Node = {
  person: Person;
  x: number;
  y: number;
  ring: number;
  circle: string;
  last: string | null;
  /** How many people on your map this person has a recorded link with. */
  degree: number;
  /** Other circles this person has a recorded link into: they bridge them. */
  bridges: string[];
};
/** `label` is the angle for the circle's name: the widest gap between its people, so it never sits on a face. */
export type Wedge = Circle & { start: number; end: number; mid: number; label: number };

export function layout(w: Workspace, now = Date.now()) {
  const all = links(w);
  const circles = circlesOf(w, all);
  const total = Math.max(1, w.people.length);
  const GAP = circles.length > 1 ? 0.07 : 0;
  const avail = Math.PI * 2 - TOP_GAP - GAP * Math.max(0, circles.length - 1);
  // A wedge's angle follows its size, with a floor so a pair is never squeezed to a sliver.
  const raw = circles.map((c) => Math.max(c.members.length / total, 0.11));
  const sum = raw.reduce((a, b) => a + b, 0);
  let at = -Math.PI / 2 + TOP_GAP / 2;
  const wedges: Wedge[] = circles.map((c, i) => {
    const span = (raw[i] / sum) * avail;
    const wdg = { ...c, start: at, end: at + span, mid: at + span / 2, label: at + span / 2 };
    at += span + GAP;
    return wdg;
  });
  const degree = new Map<string, number>();
  for (const l of all) for (const id of [l.a, l.b]) degree.set(id, (degree.get(id) || 0) + 1);
  const circleOf = new Map<string, string>();
  for (const c of circles) for (const id of c.members) circleOf.set(id, c.id);
  const bridgesOf = (id: string) => [
    ...new Set(
      all
        .filter((l) => l.a === id || l.b === id)
        .map((l) => circleOf.get(l.a === id ? l.b : l.a)!)
        .filter((c) => c && c !== circleOf.get(id) && c !== 'solo'),
    ),
  ];
  // Only rings that have someone on them are drawn, spread across the space, so a network where
  // everyone is recent isn't squeezed into the middle. Each ring keeps its label.
  const used = [...new Set(w.people.map((p) => ringOf(whenColumn(w, p.id, now).column)))].sort();
  const [R0, R1] = [188, 318];
  const radius = new Map(
    used.map((ring, i) => [
      ring,
      used.length === 1 ? 250 : R0 + ((R1 - R0) * i) / (used.length - 1),
    ]),
  );
  const rings = used.map((ring) => ({ ring, r: radius.get(ring)! }));
  const nodes: Node[] = [];
  for (const wdg of wedges) {
    const byRing = new Map<number, Person[]>();
    for (const id of wdg.members) {
      const p = w.people.find((x) => x.id === id)!;
      const ring = ringOf(whenColumn(w, id, now).column);
      byRing.set(ring, [...(byRing.get(ring) || []), p]);
    }
    // Everyone in a circle gets their own angle, interleaving rings (inner, outer, inner…), so
    // no face sits straight behind another and every name stays readable.
    const rings = [...byRing.keys()].sort();
    const queues = rings.map((r) =>
      byRing
        .get(r)!
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => ({ p, ring: r })),
    );
    const order: { p: Person; ring: number }[] = [];
    while (queues.some((q) => q.length))
      for (const q of queues) if (q.length) order.push(q.shift()!);
    const span = wdg.end - wdg.start;
    const angles = order.map((_, i) => wdg.start + span * ((i + 0.5) / order.length));
    // The circle's name sits just outside the outer ring, so only outer-ring names can collide
    // with it: put it in the widest gap between them (the slice's edges count as gaps too).
    const outerRing = Math.max(...used);
    const rim = [wdg.start, ...angles.filter((_, i) => order[i].ring === outerRing), wdg.end];
    if (rim.length > 2) {
      let best = 0;
      for (let i = 1; i < rim.length; i++)
        if (rim[i] - rim[i - 1] > best) {
          best = rim[i] - rim[i - 1];
          wdg.label = (rim[i] + rim[i - 1]) / 2;
        }
    }
    order.forEach(({ p, ring }, i) => {
      const a = angles[i];
      const r = radius.get(ring)!;
      nodes.push({
        person: p,
        x: VIEW.cx + r * Math.cos(a),
        y: VIEW.cy + r * Math.sin(a),
        ring,
        circle: wdg.id,
        last: whenColumn(w, p.id, now).last,
        degree: degree.get(p.id) || 0,
        bridges: bridgesOf(p.id),
      });
    });
  }
  const ideas = introIdeas(w, 6).map((i) => ({ a: i.a.id, b: i.b.id, reason: i.reason }));
  return { nodes, wedges, links: all, ideas, rings };
}

/** A chord bowed toward the centre, like lines across a chart. */
export function chord(a: { x: number; y: number }, b: { x: number; y: number }, bow = 0.42) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const cx = mx + (VIEW.cx - mx) * bow;
  const cy = my + (VIEW.cy - my) * bow;
  return `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`;
}

/** An annular sector, for a circle's wedge. */
export function wedgePath(start: number, end: number, r0: number, r1: number) {
  const p = (r: number, a: number) => `${VIEW.cx + r * Math.cos(a)} ${VIEW.cy + r * Math.sin(a)}`;
  const large = end - start > Math.PI ? 1 : 0;
  return [
    `M ${p(r0, start)}`,
    `L ${p(r1, start)}`,
    `A ${r1} ${r1} 0 ${large} 1 ${p(r1, end)}`,
    `L ${p(r0, end)}`,
    `A ${r0} ${r0} 0 ${large} 0 ${p(r0, start)}`,
    'Z',
  ].join(' ');
}

/** Who can help with something, from what you wrote about them. Returns the field that matched. */
export function helpMatch(p: Person, q: string): string | null {
  const query = q.trim().toLowerCase();
  if (query.length < 2) return null;
  const fields: [string, string | undefined][] = [
    ['Can help with', p.can_help_with],
    ['Role', p.role],
    ['Company', p.company],
    ['Into', (p.interests || []).join(', ')],
    ['Looking for', p.looking_for],
    ['Your notes', p.notes],
  ];
  for (const [k, v] of fields) if (v && v.toLowerCase().includes(query)) return `${k}: ${v}`;
  return null;
}

/**
 * Your direction: people in a field you said you're moving toward (Settings → interests).
 * Matches only what you recorded about them: the interests you tagged, their role, their company. "Design" matches "designer"; nothing is inferred beyond the words.
 */
export function fieldMatch(p: Person, field: string): string | null {
  const stem = field
    .trim()
    .toLowerCase()
    .replace(/(ing|er|s)$/, '');
  if (stem.length < 2) return null;
  if ((p.interests || []).some((i) => i.toLowerCase() === field.toLowerCase()))
    return `Into ${field}`;
  // Only what says they're *in* the field. "Looking for designers" doesn't make someone a designer.
  const fields: [string, string | undefined][] = [
    ['Role', p.role],
    ['Company', p.company],
  ];
  for (const [k, v] of fields)
    if (v && new RegExp(`\\b${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(v))
      return `${k}: ${v}`;
  return null;
}
