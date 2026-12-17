'use client';
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import { ArrowUpRight, CalendarClock, ExternalLink, Link2, Plus, X } from 'lucide-react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { Chip, Face, PageHeader, SectionHead, Status, faceTint } from './ui/kit';
import { ORBITS, lastTogether, orbit, since, type Orbit } from '@/lib/circle';
import type { Person, Workspace } from '@/lib/types';
import { cn, EASE_OUT, firstName as first, initials } from '@/lib/utils';
import { photoFor } from '@/lib/photos';

type Node = SimulationNodeDatum & {
  /** Preferred distance from you, in graph units. */
  dist?: number;
  id: string;
  name: string;
  orbit: Orbit | 'me';
  r: number;
  person?: Person;
};
type Edge = SimulationLinkDatum<Node> & {
  kind: 'you' | 'intro' | 'together' | 'met' | 'shared';
  reason: string;
};
const ORDER: Orbit[] = ['recent', 'season', 'drifting', 'new'];
const DIST: Record<Orbit, number> = { recent: 140, season: 230, drifting: 310, new: 340 };
const RADIUS: Record<Orbit, number> = { recent: 38, season: 29, drifting: 23, new: 19 };
/** Idle motion: how hard each person is nudged per tick, and the alpha that keeps the web awake. */
const DRIFT = 0.045;
const IDLE_ALPHA = 0.03;
/** Nobody may rest further from the centre than this; the drift and the charge push against it. */
const BOUND = DIST.new + 12;
/** Radius of the whole web including the outer avatars and their name labels. Everything fits in it. */
const EXTENT = BOUND + RADIUS.new + 34;
/** Pull past the edge and the map follows at a third of the speed, then snaps back on release. */
const rubber = (v: number, limit: number) =>
  Math.abs(v) <= limit ? v : Math.sign(v) * (limit + (Math.abs(v) - limit) * 0.32);
const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));

/** Edges between people: intros you made, moments you shared together, how you met, and shared interests. */
function buildGraph(s: Workspace, now: number) {
  const nodes: Node[] = [
    { id: 'me', name: s.profile.name || 'You', orbit: 'me', r: 36, fx: 0, fy: 0 },
  ];
  s.people.forEach((p) => {
    const o = orbit(p.id, s, now);
    // Closeness is continuous: the fewer days since you were last together, the bigger and nearer.
    const last = lastTogether(p.id, s, now);
    const days = last ? (now - new Date(last).getTime()) / 86400000 : 120;
    const t = Math.min(1, Math.max(0, days / 90));
    const r = Math.round(RADIUS.recent - (RADIUS.recent - RADIUS.new) * Math.sqrt(t));
    const dist = Math.round(DIST.recent + (DIST.new - DIST.recent) * Math.sqrt(t));
    nodes.push({ id: p.id, name: p.name, orbit: o, r, dist, person: p });
  });
  const edges: Edge[] = s.people.map((p) => ({
    source: 'me',
    target: p.id,
    kind: 'you',
    reason: '',
  }));
  const at = new Map<string, number>();
  const add = (a: string, b: string, kind: Edge['kind'], reason: string) => {
    if (a === b) return;
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    const i = at.get(k);
    if (i === undefined) {
      at.set(k, edges.length);
      edges.push({ source: a, target: b, kind, reason });
    } else if (edges[i].kind === 'shared' && kind !== 'shared')
      edges[i] = { source: a, target: b, kind, reason };
  };
  (s.moments || []).forEach((m) => {
    if (m.person_ids.length < 2) return;
    const [a, b] = m.person_ids;
    if (m.kind === 'intro')
      add(
        a,
        b,
        'intro',
        m.intro_status === 'connected'
          ? 'You introduced them. They connected.'
          : 'You introduced them.',
      );
    else add(a, b, 'together', `Together at “${m.title}”`);
  });
  const mention = s.people.map(
    (q) => new RegExp(`\\b${first(q.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'),
  );
  s.people.forEach((p) => {
    if (!p.met) return;
    s.people.forEach((q, j) => {
      if (p.id !== q.id && mention[j].test(p.met))
        add(p.id, q.id, 'met', `You met ${first(p.name)} through ${first(q.name)}.`);
    });
  });
  s.people.forEach((p, i) => {
    s.people.slice(i + 1).forEach((q) => {
      const shared = (p.interests || []).filter((x) => (q.interests || []).includes(x));
      if (shared.length)
        add(p.id, q.id, 'shared', `Both into ${shared.slice(0, 2).join(' and ')}.`);
    });
  });
  return { nodes, edges };
}

export function CircleMap({ embedded = false }: { embedded?: boolean }) {
  const { state } = useWorkspace();
  const reduce = useReducedMotion();
  const [now] = useState(() => Date.now());
  const [highlight, setHighlight] = useState('');
  const [selected, setSelected] = useState('');
  const hovered = useHoverPreview();
  const panelRef = useRef<HTMLElement>(null);
  // On small screens the details panel sits below the map, so bring it into view when a person is chosen.
  const select = (id: string) => {
    setSelected(id);
    if (id && typeof window !== 'undefined' && window.innerWidth < 1024)
      requestAnimationFrame(() =>
        panelRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }),
      );
  };
  const graph = useMemo(() => buildGraph(state, now), [state, now]);
  // buildGraph never resolves edge endpoints, so source/target are still ids here.
  const neighbours = useMemo(() => {
    const m = new Map<string, { id: string; reason: string; kind: Edge['kind'] }[]>();
    graph.edges.forEach((e) => {
      if (e.kind === 'you') return;
      const a = e.source as string,
        b = e.target as string;
      m.set(a, [...(m.get(a) || []), { id: b, reason: e.reason, kind: e.kind }]);
      m.set(b, [...(m.get(b) || []), { id: a, reason: e.reason, kind: e.kind }]);
    });
    return m;
  }, [graph]);
  const orbitOf = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n.orbit as Orbit])), [graph]);
  const everyone = useMemo(
    () =>
      [...state.people]
        .map((p) => ({ p, o: orbitOf.get(p.id) || 'new', last: lastTogether(p.id, state, now) }))
        .sort((a, b) => ORDER.indexOf(a.o) - ORDER.indexOf(b.o)),
    [state, now, orbitOf],
  );
  // Resting on a person previews them in the panel; selecting keeps them there.
  const person = state.people.find((p) => p.id === (hovered.id || selected));
  const counts = useMemo(
    () => ORDER.map((o) => ({ o, n: graph.nodes.filter((n) => n.orbit === o).length })),
    [graph],
  );
  const allInterests = useMemo(
    () => Array.from(new Set(state.people.flatMap((p) => p.interests || []))).sort(),
    [state.people],
  );
  return (
    <>
      {!embedded && (
        <PageHeader
          title="Network Map"
          description="Your network as a map. People closer to the centre are ones you have been in touch with recently. Lines show introductions you made and shared interests."
        >
          <Button asChild>
            <Link href="/app/connect?add=1">
              <Plus size={15} aria-hidden="true" /> Add someone
            </Link>
          </Button>
        </PageHeader>
      )}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-3">
          <Graph
            graph={graph}
            neighbours={neighbours}
            highlight={highlight}
            selected={selected}
            onSelect={select}
            onHover={hovered.set}
            reduce={!!reduce}
            me={state.profile.name || 'You'}
          />
        </div>
        {/* On large screens the panel is pinned to the map's height and scrolls inside itself. */}
        <aside ref={panelRef} className="scroll-mt-20 lg:relative lg:min-h-0" aria-live="polite">
          <div className="lg:absolute lg:inset-0">
            <AnimatePresence mode="wait" initial={false}>
              {person ? (
                <motion.div
                  key={person.id}
                  initial={reduce ? false : { opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={
                    reduce ? { opacity: 0 } : { opacity: 0, x: 16, transition: { duration: 0.15 } }
                  }
                  transition={{ duration: 0.35, ease: EASE_OUT }}
                  className="lg:h-full"
                >
                  <PersonPanel
                    person={person}
                    state={state}
                    now={now}
                    neighbours={neighbours.get(person.id) || []}
                    onSelect={select}
                    onClose={() => setSelected('')}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="you"
                  initial={reduce ? false : { opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={
                    reduce ? { opacity: 0 } : { opacity: 0, x: 16, transition: { duration: 0.15 } }
                  }
                  transition={{ duration: 0.35, ease: EASE_OUT }}
                  className="card no-scrollbar p-5 lg:h-full lg:overflow-y-auto"
                >
                  <div className="flex items-center gap-3">
                    <Face name={state.profile.name || 'You'} size={44} />
                    <div>
                      <h2 className="font-sans text-title font-bold tracking-normal">
                        {state.profile.name || 'You'}
                      </h2>
                      <p className="text-ui text-muted">
                        {state.people.length} people ·{' '}
                        {graph.edges.filter((e) => e.kind !== 'you').length} connections between
                        them
                      </p>
                    </div>
                  </div>
                  <p className="mt-4 text-ui text-muted">
                    Select a person to see how you are connected, their interests, and any open
                    follow-ups.
                  </p>
                  <ul className="mt-4 flex flex-col gap-2.5">
                    {ORDER.map((o) => (
                      <li
                        key={o}
                        className={`orbit-${o} grid grid-cols-[12px_1fr_auto] items-center gap-x-2.5 text-ui`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ background: 'var(--o)' }}
                          aria-hidden="true"
                        />
                        <span>
                          <strong>{ORBITS[o].label}</strong>{' '}
                          <span className="text-muted">· {ORBITS[o].blurb}</span>
                        </span>
                        <strong>{counts.find((c) => c.o === o)?.n}</strong>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-5 border-t border-line pt-4">
                    <p className="mb-2 text-small font-semibold">Highlight an interest</p>
                    <div
                      className="flex flex-wrap gap-1.5"
                      role="group"
                      aria-label="Highlight by interest"
                    >
                      {allInterests.map((i) => (
                        <Chip
                          key={i}
                          label={i}
                          size="sm"
                          pressed={highlight === i}
                          onToggle={() => setHighlight(highlight === i ? '' : i)}
                        />
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </aside>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-small text-muted">
        {counts.map(({ o, n }) => (
          <span key={o} className={`orbit-${o} inline-flex items-center gap-1.5`}>
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: 'var(--o)' }}
              aria-hidden="true"
            />
            <strong className="text-fg">{n}</strong> {ORBITS[o].label.toLowerCase()}
          </span>
        ))}
        <span className="ml-auto hidden md:inline">
          Drag to look around · Hover or select a person for details
        </span>
      </div>
      <section className="mt-10">
        <SectionHead title="Everyone" aside={`${state.people.length} people`} />
        <ul className="flex flex-col gap-2">
          {everyone.map(({ p, o, last }) => {
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(p.id);
                    requestAnimationFrame(() =>
                      panelRef.current?.scrollIntoView({
                        behavior: reduce ? 'auto' : 'smooth',
                        block: 'start',
                      }),
                    );
                  }}
                  aria-pressed={selected === p.id}
                  className={cn(
                    `orbit-${o} card interactive grid w-full items-center gap-3 p-3.5 text-left sm:grid-cols-[minmax(200px,1.3fr)_1.5fr_150px]`,
                    selected === p.id && 'ring-2 ring-accent',
                  )}
                >
                  <span className="flex items-center gap-3">
                    <Face name={p.name} size={34} />
                    <span>
                      <strong className="block text-ui">{p.name}</strong>
                      <small className="text-small text-muted">
                        {p.role}
                        {p.company ? ` · ${p.company}` : ''}
                      </small>
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    {(p.interests || []).slice(0, 3).map((t) => (
                      <Chip key={t} label={t} size="sm" />
                    ))}
                  </span>
                  <span className="flex items-center gap-2 text-small text-muted">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ background: 'var(--o)' }}
                      aria-hidden="true"
                    />{' '}
                    {since(last, now)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

function PersonPanel({
  person: p,
  state,
  now,
  neighbours,
  onSelect,
  onClose,
}: {
  person: Person;
  state: Workspace;
  now: number;
  neighbours: { id: string; reason: string; kind: Edge['kind'] }[];
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const o = orbit(p.id, state, now);
  const memory = state.person_memory.find((m) => m.person_id === p.id);
  const open = state.action_items.filter((a) => a.person_id === p.id && !a.done);
  const [showAll, setShowAll] = useState(false);
  const next = state.chats.find(
    (c) =>
      c.person_id === p.id &&
      c.status !== 'debriefed' &&
      c.scheduled_at &&
      new Date(c.scheduled_at).getTime() > now,
  );
  return (
    <div className={`orbit-${o} card no-scrollbar flex flex-col p-5 lg:h-full lg:overflow-y-auto`}>
      <div className="flex items-start gap-3">
        <Face name={p.name} size={48} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-sans text-title font-bold tracking-normal">{p.name}</h2>
          <p className="text-ui text-muted">
            {p.role}
            {p.company ? ` · ${p.company}` : ''}
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Close details" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </Button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-small">
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold"
          style={{ background: 'var(--ob)', color: 'var(--o)' }}
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{ background: 'var(--o)' }}
            aria-hidden="true"
          />{' '}
          {ORBITS[o].label}
        </span>
        <span className="text-muted">
          Last together {since(lastTogether(p.id, state, now), now).toLowerCase()}
        </span>
      </div>
      {next && (
        <p className="mt-3 flex items-center gap-2 rounded-field bg-accent-soft px-3 py-2 text-ui font-medium text-accent">
          <CalendarClock size={15} aria-hidden="true" /> Chat{' '}
          {since(next.scheduled_at!, now).toLowerCase()} · {next.goal}
        </p>
      )}
      <dl className="mt-4 grid gap-3 text-ui">
        {p.met && (
          <div>
            <dt className="eyebrow">How you met</dt>
            <dd>{p.met}</dd>
          </div>
        )}
        {p.looking_for && (
          <div>
            <dt className="eyebrow">Looking for</dt>
            <dd>{p.looking_for}</dd>
          </div>
        )}
        {p.can_help_with && (
          <div>
            <dt className="eyebrow">Can help with</dt>
            <dd>{p.can_help_with}</dd>
          </div>
        )}
        {(p.interests || []).length > 0 && (
          <div>
            <dt className="eyebrow mb-1.5">Into</dt>
            <dd className="flex flex-wrap gap-1.5">
              {(p.interests || []).map((t) => (
                <Chip key={t} label={t} size="sm" />
              ))}
            </dd>
          </div>
        )}
        {memory?.summary && (
          <div>
            <dt className="eyebrow">Last time</dt>
            <dd className="text-muted">{memory.summary}</dd>
          </div>
        )}
        {open.length > 0 && (
          <div>
            <dt className="eyebrow">Open between you</dt>
            <dd>
              <ul className="mt-1 flex flex-col gap-1">
                {open.map((a) => (
                  <li key={a.id} className="flex items-start gap-2">
                    <Status tone="warn">{a.owner === 'me' ? 'You' : first(p.name)}</Status>{' '}
                    <span>{a.text}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>
      {neighbours.length > 0 && (
        <div className="mt-4 border-t border-line pt-4">
          <p className="eyebrow mb-2 flex items-center gap-1.5">
            <Link2 size={13} aria-hidden="true" /> Connected to
          </p>
          <ul className="flex flex-col gap-1">
            {(showAll ? neighbours : neighbours.slice(0, 3)).map((n) => {
              const q = state.people.find((x) => x.id === n.id);
              if (!q) return null;
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(q.id)}
                    className="pressable flex w-full items-center gap-2.5 rounded-field px-2 py-1.5 text-left hover:bg-surface"
                  >
                    <Face name={q.name} size={28} />
                    <span className="min-w-0">
                      <span className="block text-ui font-semibold">{q.name}</span>
                      <span className="block truncate text-small text-muted">{n.reason}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {neighbours.length > 3 && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="mt-1 px-2 text-small font-semibold text-accent transition-colors hover:text-accent-strong"
            >
              {showAll ? 'Show fewer' : `See all ${neighbours.length}`}
            </button>
          )}
        </div>
      )}
      <div className="mt-auto flex flex-wrap justify-end gap-2 pt-5">
        <Button variant="secondary" asChild>
          <Link href={`/app/chats/new?mode=prep&person=${p.id}`}>Plan a chat</Link>
        </Button>
        <Button asChild>
          <Link href={`/app/people/${p.id}`}>
            Open profile <ExternalLink size={14} aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </div>
  );
}

function Graph({
  graph,
  neighbours,
  highlight,
  selected,
  onSelect,
  onHover,
  reduce,
  me,
  fill = false,
}: {
  graph: { nodes: Node[]; edges: Edge[] };
  neighbours: Map<string, { id: string }[]>;
  highlight: string;
  selected: string;
  onSelect: (id: string) => void;
  /** Pointer or focus rests on a person ('' when it leaves). */
  onHover?: (id: string) => void;
  reduce: boolean;
  me: string;
  /** Take the height of the container instead of choosing one from the width (compact cards). */
  fill?: boolean;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 560 });
  const [frame, setFrame] = useState<{ nodes: Node[]; edges: Edge[] }>({ nodes: [], edges: [] });
  const [panning, setPanning] = useState(false);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [animateView, setAnimateView] = useState(true);
  // While true the view keeps itself framed tightly around wherever the people actually are. Panning
  // or picking a person hands control to you; selecting yourself or the background hands it back.
  const autoFit = useRef(true);
  const fitTarget = useRef<{ k: number; x: number; y: number } | null>(null);
  const sizeRef = useRef({ w: 800, h: 560 });
  const sim = useRef<ReturnType<typeof forceSimulation<Node, Edge>> | null>(null);
  const nodes = useRef<Node[]>([]);
  const edges = useRef<Edge[]>([]);
  const drag = useRef<{
    node?: Node;
    sx: number;
    sy: number;
    vx: number;
    vy: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.max(240, e.contentRect.width),
        h = fill ? Math.max(120, e.contentRect.height) : Math.max(480, Math.min(780, w * 0.95));
      setSize({ w, h });
      sizeRef.current = { w, h };
      fitTarget.current = null;
      // Fit the whole web on first layout so nothing starts off-screen on small viewports. A compact
      // card fits the width instead and lets you pan up and down to the outer orbits.
      setView((v) =>
        v.x === 0 && v.y === 0
          ? {
              ...v,
              // Fit the whole web, labels included, inside the frame in both directions.
              k: Math.min(1.1, Math.min(w, h) / (2 * EXTENT)),
            }
          : v,
      );
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fill]);
  // How far the view may rest from centre. Past this the drag turns stretchy and springs back.
  const limit = {
    x: Math.max(48, EXTENT * view.k - size.w / 2 + 24),
    y: Math.max(48, EXTENT * view.k - size.h / 2 + 24),
  };
  useEffect(() => {
    // Keep positions of nodes that survive a data change so the web does not jump.
    const prev = new Map(nodes.current.map((n) => [n.id, n]));
    nodes.current = graph.nodes.map((n) => {
      const p = prev.get(n.id);
      if (p) return { ...n, x: p.x, y: p.y, vx: 0, vy: 0 };
      const a = Math.random() * Math.PI * 2;
      const d = n.orbit === 'me' ? 0 : (n.dist ?? DIST[n.orbit]);
      return { ...n, x: Math.cos(a) * d, y: Math.sin(a) * d };
    });
    edges.current = graph.edges.map((e) => ({ ...e }));
    sim.current?.stop();
    const ns = nodes.current,
      es = edges.current;
    const s = forceSimulation<Node, Edge>(ns)
      .force(
        'link',
        forceLink<Node, Edge>(edges.current)
          .id((d) => d.id)
          .distance((e) => {
            const t = e.target as Node;
            if (e.kind === 'you') return t.dist ?? DIST[t.orbit as Orbit];
            return e.kind === 'shared' ? 210 : 165;
          })
          .strength((e) => (e.kind === 'you' ? 0.55 : e.kind === 'shared' ? 0.06 : 0.25)),
      )
      .force('charge', forceManyBody().strength(-560))
      .force('center', forceCenter(0, 0).strength(0.04))
      .force(
        'collide',
        forceCollide<Node>()
          .radius((d) => d.r + 30)
          .strength(0.9),
      )
      .alphaDecay(reduce ? 0.12 : 0.03);
    // Once settled the web keeps breathing: each person sways a few pixels on their own slow cycle.
    // The simulation is held at a low alpha so this never stops (unless motion is reduced).
    if (!reduce) {
      const t0 = performance.now();
      const phase = new Map(ns.map((n) => [n.id, Math.random() * Math.PI * 2]));
      s.force('drift', () => {
        const t = (performance.now() - t0) / 1000;
        ns.forEach((n) => {
          if (n.orbit === 'me' || n.fx != null) return;
          const p = phase.get(n.id) || 0;
          n.vx = (n.vx || 0) + Math.cos(t * 0.5 + p) * DRIFT;
          n.vy = (n.vy || 0) + Math.sin(t * 0.37 + p * 1.3) * DRIFT;
        });
      });
      s.alphaTarget(IDLE_ALPHA);
    }
    // Several ticks can land between paints; publish at most one frame per animation frame.
    let raf = 0;
    s.on('tick', () => {
      // Keep every person inside the outer orbit so the fitted view never clips anyone.
      ns.forEach((n) => {
        if (n.orbit === 'me' || n.x == null || n.y == null) return;
        const d = Math.hypot(n.x, n.y);
        if (d > BOUND) {
          n.x = (n.x / d) * BOUND;
          n.y = (n.y / d) * BOUND;
        }
      });
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setFrame({ nodes: ns.slice(), edges: es.slice() });
        if (!autoFit.current) return;
        // Frame the people as they are now, with room for the largest avatar and a name under it.
        let x0 = Infinity,
          y0 = Infinity,
          x1 = -Infinity,
          y1 = -Infinity;
        ns.forEach((n) => {
          if (n.x == null || n.y == null) return;
          x0 = Math.min(x0, n.x - n.r - 30);
          x1 = Math.max(x1, n.x + n.r + 30);
          y0 = Math.min(y0, n.y - n.r - 8);
          y1 = Math.max(y1, n.y + n.r + 40);
        });
        if (!Number.isFinite(x0)) return;
        const { w, h } = sizeRef.current;
        const k = Math.min(1.4, Math.max(0.3, Math.min(w / (x1 - x0), h / (y1 - y0)) * 0.96));
        const tx = -((x0 + x1) / 2) * k,
          ty = -((y0 + y1) / 2) * k;
        // Only re-frame when the picture has really changed. Small sways from the idle drift stay
        // well inside this band, so the view holds still instead of breathing with the nodes.
        const cur = fitTarget.current;
        const moved =
          !cur ||
          Math.abs(k - cur.k) / cur.k > 0.08 ||
          Math.hypot(tx - cur.x, ty - cur.y) > Math.max(24, 0.06 * Math.min(w, h));
        if (!moved) return;
        fitTarget.current = { k, x: tx, y: ty };
        setAnimateView(true);
        setView({ k, x: tx, y: ty });
      });
    });
    sim.current = s;
    return () => {
      s.stop();
      cancelAnimationFrame(raf);
    };
  }, [graph, reduce]);

  const toGraph = (clientX: number, clientY: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    return {
      x: (clientX - r.left - r.width / 2 - view.x) / view.k,
      y: (clientY - r.top - r.height / 2 - view.y) / view.k,
    };
  };
  function down(e: RPointerEvent, node?: Node) {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { node, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
    if (node && node.id !== 'me') {
      sim.current?.alphaTarget(0.25).restart();
    }
    if (!node) setPanning(true);
    setAnimateView(false);
  }
  function move(e: RPointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx,
      dy = e.clientY - d.sy;
    if (Math.hypot(dx, dy) > 3) {
      d.moved = true;
      if (!d.node) autoFit.current = false;
    }
    if (d.node) {
      if (d.node.id === 'me') return;
      const p = toGraph(e.clientX, e.clientY);
      d.node.fx = p.x;
      d.node.fy = p.y;
    } else
      setView((v) => ({
        ...v,
        x: rubber(d.vx + dx, limit.x),
        y: rubber(d.vy + dy, limit.y),
      }));
  }
  function up(e: RPointerEvent) {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setPanning(false);
    if (!d.node) {
      // Let go past the edge and the map springs back into place.
      setAnimateView(true);
      setView((v) => ({ ...v, x: clamp(v.x, limit.x), y: clamp(v.y, limit.y) }));
    }
    if (d.node) {
      sim.current?.alphaTarget(reduce ? 0 : IDLE_ALPHA);
      if (d.node.id !== 'me') {
        d.node.fx = null;
        d.node.fy = null;
      }
      if (!d.moved) choose(d.node);
    } else if (!d.moved && e.target === svgRef.current) {
      onSelect('');
      autoFit.current = true;
      fitTarget.current = null;
    }
  }
  function choose(n: Node) {
    if (n.id === 'me') {
      onSelect('');
      autoFit.current = true;
      fitTarget.current = null;
      setAnimateView(true);
      return;
    }
    onSelect(n.id);
    autoFit.current = false;
    setAnimateView(true);
    setView((v) => ({
      ...v,
      x: clamp(-(n.x || 0) * v.k * 0.6, limit.x),
      y: clamp(-(n.y || 0) * v.k * 0.6, limit.y),
    }));
  }
  const dim = useMemo(() => {
    const near = new Set((neighbours.get(selected) || []).map((n) => n.id));
    const set = new Set<string>();
    graph.nodes.forEach((n) => {
      if (n.orbit === 'me') return;
      if (highlight && !(n.person?.interests || []).includes(highlight)) set.add(n.id);
      else if (selected && n.id !== selected && !near.has(n.id)) set.add(n.id);
    });
    return set;
  }, [graph, neighbours, highlight, selected]);
  const dimmed = (n: Node) => dim.has(n.id);
  // Names are drawn in graph units and then scaled with the view, so divide by the zoom to keep
  // them around 14px on screen however far out the web is fitted.
  const labelSize = Math.min(22, Math.max(11, 12 / view.k));

  return (
    <div ref={wrap} className={cn('relative overflow-hidden rounded-card', fill && 'h-full')}>
      <svg
        ref={svgRef}
        width={size.w}
        height={size.h}
        viewBox={`${-size.w / 2} ${-size.h / 2} ${size.w} ${size.h}`}
        role="group"
        aria-label={`Network of ${graph.nodes.length - 1} people around ${me}. Use Tab to move between people and Enter to open details.`}
        className="block touch-none select-none"
        style={{ cursor: panning ? 'grabbing' : 'grab' }}
        onPointerDown={(e) => down(e)}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <defs>
          {graph.nodes.map((n) => (
            <clipPath key={n.id} id={`clip-${n.id}`}>
              <circle r={n.r} />
            </clipPath>
          ))}
          <radialGradient id="me-fill" cx="35%" cy="30%" r="80%">
            <stop offset="0%" stopColor="var(--accent-strong)" />
            <stop offset="100%" stopColor="var(--brand)" />
          </radialGradient>
        </defs>
        <motion.g
          animate={{ x: view.x, y: view.y, scale: view.k }}
          transition={
            animateView && !reduce
              ? { type: 'spring', stiffness: 260, damping: 28 }
              : { duration: 0 }
          }
          style={{ transformOrigin: '0 0' }}
        >
          <g aria-hidden="true">
            {frame.edges.map((e, i) => {
              const a = e.source as Node,
                b = e.target as Node;
              if (a.x == null || b.x == null) return null;
              const active = selected && (a.id === selected || b.id === selected);
              const faded = (selected && !active) || (highlight && (dimmed(a) || dimmed(b)));
              const stroke =
                e.kind === 'you'
                  ? 'var(--accent)'
                  : e.kind === 'shared'
                    ? 'var(--line-strong)'
                    : 'var(--accent)';
              return (
                <line
                  key={i}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={active ? 'var(--accent)' : stroke}
                  strokeWidth={
                    active ? 2.5 : e.kind === 'you' ? 1.25 : e.kind === 'shared' ? 1 : 1.75
                  }
                  strokeLinecap="round"
                  strokeDasharray={e.kind === 'shared' ? '1 6' : undefined}
                  strokeOpacity={
                    faded ? 0.08 : e.kind === 'shared' ? 0.45 : e.kind === 'you' ? 0.18 : 0.45
                  }
                  className="transition-[stroke-opacity,stroke-width] duration-300"
                />
              );
            })}
          </g>
          {frame.nodes.map((n) => {
            if (n.x == null || n.y == null) return null;
            const isMe = n.orbit === 'me';
            const sel = n.id === selected;
            const dim = dimmed(n);
            return (
              <g
                key={n.id}
                transform={`translate(${n.x} ${n.y})`}
                className={cn(
                  isMe ? '' : `tint-${faceTint(n.name)} orbit-${n.orbit}`,
                  'cursor-pointer outline-none transition-opacity duration-300 focus-visible:[&>circle:first-of-type]:stroke-fg',
                )}
                style={{ opacity: dim ? 0.22 : 1 }}
                role="button"
                tabIndex={0}
                aria-label={
                  isMe
                    ? `${n.name} (you). Recentre the web.`
                    : `${n.name}, ${n.person?.role}. ${ORBITS[n.orbit as Orbit].label}. Open details.`
                }
                aria-pressed={isMe ? undefined : sel}
                onPointerDown={(e) => down(e, n)}
                onPointerEnter={() => !isMe && onHover?.(n.id)}
                onPointerLeave={() => !isMe && onHover?.('')}
                onFocus={() => !isMe && onHover?.(n.id)}
                onBlur={() => !isMe && onHover?.('')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    choose(n);
                  }
                }}
              >
                <circle r={n.r + 8} fill="transparent" />
                <motion.g
                  initial={false}
                  animate={{ scale: sel ? 1.15 : 1 }}
                  whileHover={reduce ? undefined : { scale: 1.1 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 22 }}
                >
                  <circle r={n.r} fill={isMe ? 'url(#me-fill)' : 'var(--tb)'} />
                  {sel && <circle r={n.r + 2} fill="none" stroke="var(--accent)" strokeWidth={3} />}
                </motion.g>
                {!isMe && photoFor(n.name) ? (
                  <image
                    href={photoFor(n.name)!}
                    x={-n.r}
                    y={-n.r}
                    width={n.r * 2}
                    height={n.r * 2}
                    clipPath={`url(#clip-${n.id})`}
                    preserveAspectRatio="xMidYMid slice"
                    className="pointer-events-none"
                  />
                ) : (
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={Math.round(n.r * 0.68)}
                    fontWeight={500}
                    fill={isMe ? 'var(--brand-fg)' : 'var(--t)'}
                    className="pointer-events-none font-sans"
                  >
                    {initials(n.name)}
                  </text>
                )}
                <text
                  y={n.r + labelSize * 1.15}
                  textAnchor="middle"
                  fontSize={labelSize}
                  fontWeight={400}
                  fill="var(--muted)"
                  className="pointer-events-none font-sans"
                >
                  {isMe ? 'You' : first(n.name)}
                </text>
              </g>
            );
          })}
        </motion.g>
      </svg>
    </div>
  );
}

/**
 * Hover state with a short grace period, so moving from a person to the popover that describes them
 * does not close it on the way.
 */
function useHoverPreview() {
  const [id, setId] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const set = (next: string) => {
    if (timer.current) clearTimeout(timer.current);
    if (next) setId(next);
    else timer.current = setTimeout(() => setId(''), 160);
  };
  const hold = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return { id, set, hold };
}

/**
 * Compact, interactive network map for Home. Hover a person for a preview in the corner; select
 * them to open their profile.
 */
export function NetworkMap({
  height = 380,
  compact = false,
}: {
  height?: number | string;
  compact?: boolean;
}) {
  const { state } = useWorkspace();
  const reduce = useReducedMotion();
  const router = useRouter();
  const [now] = useState(() => Date.now());
  const [highlight] = useState('');
  const hovered = useHoverPreview();
  const graph = useMemo(() => buildGraph(state, now), [state, now]);
  const neighbours = useMemo(() => {
    const m = new Map<string, { id: string; reason: string; kind: Edge['kind'] }[]>();
    graph.edges.forEach((e) => {
      if (e.kind === 'you') return;
      const a = e.source as string,
        b = e.target as string;
      m.set(a, [...(m.get(a) || []), { id: b, reason: e.reason, kind: e.kind }]);
      m.set(b, [...(m.get(b) || []), { id: a, reason: e.reason, kind: e.kind }]);
    });
    return m;
  }, [graph]);
  const person = state.people.find((p) => p.id === hovered.id);
  const o = person ? orbit(person.id, state, now) : 'new';
  return (
    <div
      id="network-map"
      // Drag the bottom-right corner to try a different height; set it for good from Edit page
      // (select this box, then Height). The web refits itself to whatever size it is given.
      className="relative resize-y overflow-hidden rounded-card"
      style={{ height, minHeight: 160, maxHeight: 900 }}
    >
      <div className="absolute inset-0">
        <Graph
          graph={graph}
          neighbours={neighbours}
          highlight={highlight}
          selected=""
          onSelect={(id) => id && router.push(`/app/people/${id}`)}
          onHover={hovered.set}
          reduce={!!reduce}
          me={state.profile.name || 'You'}
          fill
        />
      </div>
      <AnimatePresence>
        {person && (
          <motion.div
            key={person.id}
            role="status"
            initial={reduce ? false : { opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -3, scale: 0.97, transition: { duration: 0.12 } }}
            transition={{ type: 'spring', stiffness: 460, damping: 30 }}
            onPointerEnter={hovered.hold}
            onPointerLeave={() => hovered.set('')}
            className={`orbit-${o} absolute right-3 top-2 z-10 max-w-[calc(100%-24px)]`}
          >
            <Link
              href={`/app/people/${person.id}`}
              aria-label={`Open ${person.name}`}
              className="card shadow-float pressable flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3 hover:border-accent"
            >
              <Face name={person.name} size={compact ? 26 : 30} />
              <span className="min-w-0">
                <span className="block truncate text-small font-semibold leading-tight">
                  {person.name}
                </span>
                <span className="flex items-center gap-1 text-caption leading-tight text-muted">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ background: 'var(--o)' }}
                    aria-hidden="true"
                  />
                  {ORBITS[o].label} ·{' '}
                  {since(lastTogether(person.id, state, now), now).toLowerCase()}
                </span>
              </span>
              <ArrowUpRight size={13} className="shrink-0 text-muted" aria-hidden="true" />
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
