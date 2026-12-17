'use client';
/*
 * People → Map. A chart of your network, centred on you (see lib/network.ts).
 *
 * First-time readers struggled when everything showed at once (rings, colours, three line styles,
 * suggestions, badges). So the map now answers one question at a time. Each view shows only the
 * one visual code it needs, says in a sentence how to read it, and keeps the key on the chart:
 *   Circles             colour = a group your records connect (shared company, event, or person)
 *   Haven't seen lately rings = time since you were last together; inner is more recent
 *   Connectors          people who link two circles, with the links that do it
 *   Intro ideas         Grid's suggestions, in violet, never mixed with records
 * Lines appear only for the person you point at, so the picture stays calm.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Clock,
  Compass,
  Link2,
  MessageSquareText,
  Search,
  Sparkles,
  Ticket,
  UserRound,
  Users,
  Waypoints,
  X,
} from 'lucide-react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { Face, useToast } from './ui/kit';
import { MomentComposer } from './moments';
import { since } from '@/lib/circle';
import { nextFor, nextForAll } from '@/lib/people';
import { RINGS, VIEW, chord, fieldMatch, helpMatch, layout, type Node } from '@/lib/network';
import type { Link as MapLink } from '@/lib/people-map';
import type { MomentKind } from '@/lib/types';
import { cn } from '@/lib/utils';

const STROKE: Record<MapLink['kind'], { color: string; dash?: string; name: string }> = {
  intro: { color: 'var(--accent)', name: 'You introduced them' },
  event: { color: 'var(--fg)', name: 'Together at an event or in a note' },
  through: { color: 'var(--muted)', dash: '5 5', name: 'Met through (your note)' },
};
/** One tint per circle, so a slice and its name read as one thing. Works on light and dark. */
export const TINTS = [
  'color-mix(in srgb, var(--accent) 13%, transparent)',
  'color-mix(in srgb, #1f9e8a 15%, transparent)',
  'color-mix(in srgb, var(--warn-mark) 15%, transparent)',
  'color-mix(in srgb, #b4407a 13%, transparent)',
  'color-mix(in srgb, #6a4fd0 13%, transparent)',
];
export const DOTS = ['var(--accent)', '#1f9e8a', 'var(--warn-mark)', '#b4407a', '#6a4fd0'];
const BASIS_ICON = { company: Building2, event: Ticket, person: UserRound, none: Users };
const pct = (n: { x: number; y: number }) => ({
  left: `${(n.x / VIEW.w) * 100}%`,
  top: `${(n.y / VIEW.h) * 100}%`,
});

type Mode = 'circles' | 'goals' | 'time' | 'bridges' | 'ideas';
type Focus =
  | { kind: 'person'; id: string }
  | { kind: 'circle'; id: string }
  | { kind: 'idea'; a: string; b: string }
  | null;

export function NetworkMap() {
  const { state, demo } = useWorkspace();
  const params = useSearchParams();
  const reduce = useReducedMotion();
  const [now] = useState(() => Date.now());
  const map = useMemo(() => layout(state, now), [state, now]);
  const [mode, setMode] = useState<Mode>('circles');
  const [focus, setFocus] = useState<Focus>(() => {
    const p = params.get('person');
    return p ? { kind: 'person', id: p } : null;
  });
  const [hover, setHover] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [shape] = useState<'chart' | 'list'>('chart');
  // Linking two people you know know each other (drag one face onto another, or pick).
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ from: string; x: number; y: number } | null>(null);
  const dragged = useRef(false);
  // A new account's first visit: a three-step "how to read this". Never for the sample/demo.
  const [intro, setIntro] = useState<number | null>(null);
  useEffect(() => {
    if (demo) return;
    try {
      if (!localStorage.getItem('grid:map-intro')) queueMicrotask(() => setIntro(0));
    } catch {
      /* Without storage, the intro is still one click away. */
    }
  }, [demo]);
  const closeIntro = () => {
    setIntro(null);
    try {
      localStorage.setItem('grid:map-intro', 'seen');
    } catch {
      /* fine */
    }
  };
  // Your direction: the fields you said you're moving toward.
  const fields = useMemo(() => state.profile.prefs?.interests || [], [state.profile.prefs]);
  const [field, setField] = useState<string | null>(null);
  const activeField = field || fields[0] || null;
  const [composer, setComposer] = useState<{ kind?: MomentKind; person_ids: string[] } | null>(
    null,
  );
  // Faces and labels scale with the chart, so a phone shows the same picture, smaller.
  const chart = useRef<HTMLDivElement | null>(null);
  const [cw, setCw] = useState(760);
  const ro = useRef<ResizeObserver | null>(null);
  // A callback ref, so the size is watched again whenever the chart remounts (e.g. after List).
  const chartRef = useCallback((el: HTMLDivElement | null) => {
    ro.current?.disconnect();
    chart.current = el;
    if (!el) return;
    ro.current = new ResizeObserver(([e]) => {
      if (e.contentRect.width > 0) setCw(e.contentRect.width);
    });
    ro.current.observe(el);
  }, []);
  useEffect(() => () => ro.current?.disconnect(), []);
  const ns = Math.min(1, Math.max(0.58, cw / 760));
  const compact = cw < 520;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFocus(null);
        setQ('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const byId = useMemo(() => new Map(map.nodes.map((n) => [n.person.id, n])), [map.nodes]);
  // One run of the shared queue for every node, the same list Home and People read.
  const nextAll = useMemo(() => nextForAll(state, now), [state, now]);
  const circleIndex = useMemo(() => new Map(map.wedges.map((w, i) => [w.id, i])), [map.wedges]);
  const matches = useMemo(() => {
    const m = new Map<string, string>();
    if (q.trim().length >= 2)
      for (const n of map.nodes) {
        const hit = helpMatch(n.person, q);
        if (hit) m.set(n.person.id, hit);
      }
    return m;
  }, [map.nodes, q]);
  const searching = q.trim().length >= 2;
  const fieldHits = useMemo(() => {
    const out = new Map<string, Map<string, string>>();
    for (const f of fields) {
      const m = new Map<string, string>();
      for (const n of map.nodes) {
        const why = fieldMatch(n.person, f);
        if (why) m.set(n.person.id, why);
      }
      out.set(f, m);
    }
    return out;
  }, [fields, map.nodes]);
  const goalHits = useMemo(
    () => (activeField && fieldHits.get(activeField)) || new Map<string, string>(),
    [activeField, fieldHits],
  );
  const anyField = new Set([...fieldHits.values()].flatMap((m) => [...m.keys()]));
  const quiet = map.nodes.filter((n) => n.ring >= 1).sort((a, b) => b.ring - a.ring);
  const bridges = map.nodes.filter((n) => n.bridges.length);
  const crossLinks = map.links.filter((l) => byId.get(l.a)?.circle !== byId.get(l.b)?.circle);

  // Who is lit. Focus and search win; otherwise each view lights the people it's about.
  const center = focus?.kind === 'person' ? focus.id : hover;
  const lit = useMemo(() => {
    if (searching) return new Set(matches.keys());
    if (focus?.kind === 'circle')
      return new Set(map.wedges.find((w) => w.id === focus.id)?.members || []);
    if (focus?.kind === 'idea') return new Set([focus.a, focus.b]);
    if (center) {
      const s = new Set([center]);
      for (const l of map.links) {
        if (l.a === center) s.add(l.b);
        if (l.b === center) s.add(l.a);
      }
      if (mode === 'ideas')
        for (const i of map.ideas) {
          if (i.a === center) s.add(i.b);
          if (i.b === center) s.add(i.a);
        }
      return s;
    }
    if (mode === 'goals') return new Set(goalHits.keys());
    if (mode === 'time') return quiet.length ? new Set(quiet.map((n) => n.person.id)) : null;
    if (mode === 'bridges')
      return bridges.length ? new Set(crossLinks.flatMap((l) => [l.a, l.b])) : null;
    if (mode === 'ideas')
      return map.ideas.length ? new Set(map.ideas.flatMap((i) => [i.a, i.b])) : null;
    return null;
  }, [searching, matches, focus, center, map, mode, quiet, bridges, crossLinks, goalHits]);
  const dim = (id: string) => (lit ? !lit.has(id) : false);

  // Lines: the pointed-at person's links; in Connectors, the links between circles.
  const shownLinks = center
    ? map.links.filter((l) => l.a === center || l.b === center)
    : mode === 'bridges' && !searching && focus?.kind !== 'circle'
      ? crossLinks
      : focus?.kind === 'circle'
        ? map.links.filter((l) => lit?.has(l.a) && lit?.has(l.b))
        : [];
  const shownIdeas =
    mode === 'ideas'
      ? map.ideas.filter((i) =>
          focus?.kind === 'idea'
            ? i.a === focus.a && i.b === focus.b
            : center
              ? i.a === center || i.b === center
              : true,
        )
      : [];

  if (!state.people.length)
    return (
      <div className="card p-8 text-center">
        <h3 className="text-title">Your map starts with one person</h3>
        <p className="mx-auto mt-1 max-w-sm text-ui text-muted">
          Add someone you talk to about work. As you log chats, events and introductions, circles
          form around you here.
        </p>
        <Button asChild variant="secondary" className="mt-4">
          <Link href="/app/connect?add=1">Add someone</Link>
        </Button>
      </div>
    );

  // Drag one face onto another to log that they know each other (Network Canvas does the same:
  // people draw ties directly on the diagram, and it's quicker than forms).
  const startDrag = (e: React.PointerEvent, id: string) => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    const el = chart.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const sx = e.clientX;
    const sy = e.clientY;
    dragged.current = false;
    const move = (ev: PointerEvent) => {
      if (!dragged.current && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
      dragged.current = true;
      setHover(null);
      setDrag({
        from: id,
        x: ((ev.clientX - r.left) / r.width) * VIEW.w,
        y: ((ev.clientY - r.top) / r.height) * VIEW.h,
      });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      setDrag(null);
      if (!dragged.current) return;
      const target = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)
        ?.closest('[data-person]')
        ?.getAttribute('data-person');
      if (target && target !== id) setComposer({ person_ids: [id, target] });
      setTimeout(() => {
        dragged.current = false;
      }, 0);
    };
    const cancel = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      setDrag(null);
      dragged.current = false;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  const VIEWS: { id: Mode; label: string; icon: typeof Users; count: number; question: string }[] =
    [
      {
        id: 'circles',
        label: 'Circles',
        icon: Users,
        count: map.wedges.filter((w) => !w.solo).length,
        question: 'Which groups make up my network?',
      },
      ...(fields.length
        ? [
            {
              id: 'goals' as const,
              label: 'Your direction',
              icon: Compass,
              count: anyField.size,
              question: 'Who’s in the fields I’m moving toward?',
            },
          ]
        : []),
      {
        id: 'time',
        label: 'Haven’t seen lately',
        icon: Clock,
        count: quiet.length,
        question: 'Who have I not seen in a while?',
      },
      {
        id: 'bridges',
        label: 'Connectors',
        icon: Waypoints,
        count: bridges.length,
        question: 'Who links my circles together?',
      },
      {
        id: 'ideas',
        label: 'Intro ideas',
        icon: Sparkles,
        count: map.ideas.length,
        question: 'Who should meet whom?',
      },
    ];
  const focusLabel =
    focus?.kind === 'person'
      ? state.people.find((p) => p.id === focus.id)?.name
      : focus?.kind === 'circle'
        ? map.wedges.find((w) => w.id === focus.id)?.name
        : focus?.kind === 'idea'
          ? `${firstOf(map, focus.a)} and ${firstOf(map, focus.b)}`
          : null;
  const outer = Math.max(...map.rings.map((r) => r.r));

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
      <section className="card overflow-hidden" aria-label="Network map">
        {/* One question at a time */}
        <div className="border-b border-line px-3 pt-3">
          <div
            className="flex gap-1 overflow-x-auto"
            role="tablist"
            aria-label="What do you want to see?"
          >
            {VIEWS.map((v) => {
              const on = mode === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => {
                    setMode(v.id);
                    setFocus(null);
                    setQ('');
                  }}
                  className={cn(
                    'relative flex shrink-0 items-center gap-1.5 rounded-t-[10px] px-3 pb-2.5 pt-2 text-ui font-semibold transition-colors',
                    on ? 'text-fg' : 'text-muted hover:text-fg',
                    v.id === 'ideas' && on && 'text-ai-ink',
                  )}
                >
                  {v.label}
                  {on && (
                    <motion.span
                      layoutId="map-view"
                      className={cn(
                        'absolute inset-x-2 -bottom-px h-[2px] rounded-full',
                        v.id === 'ideas' ? 'bg-ai-ink' : 'bg-fg',
                      )}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* How to read this view, in a sentence, with its key. On the chart, not below it. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pb-1 pt-4">
          <div className="min-w-0 flex-1 basis-[280px]">
            <ViewKey mode={mode} />
            {mode === 'goals' && (
              <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Field">
                {fields.map((f) => {
                  const on = activeField === f;
                  const n = fieldHits.get(f)?.size || 0;
                  return (
                    <button
                      key={f}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        setField(f);
                        setFocus(null);
                      }}
                      className={cn(
                        'flex h-8 items-center gap-1.5 rounded-full border px-3 text-small font-medium transition-colors',
                        on
                          ? 'border-accent bg-accent text-accent-fg'
                          : 'border-line bg-surface hover:border-line-strong',
                        !n && !on && 'border-dashed text-muted',
                      )}
                    >
                      {f}
                      <span className={cn('tabular-nums', on ? 'opacity-80' : 'text-muted')}>
                        {n}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <label className="order-first flex h-9 w-full items-center gap-2 rounded-full border border-chip-line bg-chip px-3.5 focus-within:border-accent focus-within:ring-[3px] focus-within:ring-accent/20 sm:w-[260px]">
            <Search size={15} className="text-muted" aria-hidden="true" />
            <span className="sr-only">Who can help with</span>
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setFocus(null);
              }}
              placeholder="Who can help with…"
              className="min-w-0 flex-1 bg-transparent text-ui outline-none placeholder:text-faint"
            />
            {q && (
              <button type="button" aria-label="Clear" onClick={() => setQ('')}>
                <X size={14} className="text-muted" />
              </button>
            )}
          </label>
        </div>

        {/* The chart */}
        <div className="relative">
          <AnimatePresence>
            {(focusLabel || searching) && (
              <motion.div
                initial={reduce ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="absolute left-3 top-3 z-30 flex max-w-[calc(100%-24px)] items-center gap-2 rounded-full border border-line bg-surface/95 py-1 pl-3 pr-1 text-small shadow-[var(--shadow-float)] backdrop-blur"
                role="status"
              >
                <span className="truncate">
                  {searching ? (
                    <>
                      <span className="font-semibold">{matches.size}</span>{' '}
                      {matches.size === 1 ? 'person' : 'people'} for “{q.trim()}”
                    </>
                  ) : (
                    <>
                      Showing <span className="font-semibold">{focusLabel}</span>
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFocus(null);
                    setQ('');
                  }}
                  className="flex h-7 items-center gap-1 rounded-full px-2.5 font-semibold text-muted hover:bg-surface-2 hover:text-fg"
                >
                  <X size={13} aria-hidden="true" /> Show everyone
                </button>
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {linkFrom && (
              <motion.div
                initial={reduce ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="absolute left-1/2 top-3 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full bg-accent py-1 pl-3.5 pr-1 text-small font-semibold text-accent-fg shadow-[var(--shadow-float)]"
                role="status"
              >
                <Link2 size={14} aria-hidden="true" /> Pick who {firstOf(map, linkFrom)} knows
                <button
                  type="button"
                  onClick={() => setLinkFrom(null)}
                  className="rounded-full px-2.5 py-1 hover:bg-white/15"
                >
                  Cancel
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {shape === 'list' ? (
            <MapList
              roomy={!!(focusLabel || searching || linkFrom)}
              map={map}
              now={now}
              dim={dim}
              highlight={(id) =>
                (mode === 'goals' && goalHits.has(id)) ||
                matches.has(id) ||
                (mode === 'bridges' && !!byId.get(id)?.bridges.length)
              }
              selected={focus?.kind === 'person' ? focus.id : null}
              onPick={(id) => {
                if (linkFrom && linkFrom !== id) {
                  setComposer({ person_ids: [linkFrom, id] });
                  setLinkFrom(null);
                  return;
                }
                setFocus({ kind: 'person', id });
              }}
            />
          ) : (
            <div
              ref={chartRef}
              className="relative mx-auto aspect-[1000/760] w-full max-w-[980px]"
              style={{ ['--ns' as string]: ns }}
            >
              <svg
                viewBox={`0 0 ${VIEW.w} ${VIEW.h}`}
                className="absolute inset-0 h-full w-full"
                aria-hidden="true"
              >
                {/* Like Home: a faint spoke from you to each person, tinted by their circle. */}
                {map.nodes.map((n) => {
                  const ci = circleIndex.get(n.circle);
                  const on =
                    (focus?.kind === 'person' && focus.id === n.person.id) ||
                    (focus?.kind === 'circle' && focus.id === n.circle);
                  return (
                    <line
                      key={`spoke-${n.person.id}`}
                      x1={VIEW.cx}
                      y1={VIEW.cy}
                      x2={n.x}
                      y2={n.y}
                      stroke={
                        n.circle === 'solo' || ci === undefined
                          ? 'var(--line-strong)'
                          : DOTS[ci % DOTS.length]
                      }
                      strokeWidth={on ? 1.6 : 1}
                      opacity={dim(n.person.id) ? 0.08 : on ? 0.7 : 0.3}
                      className="transition-opacity duration-300"
                    />
                  );
                })}
                {/* Time rings only when you're looking at time, and faint. */}
                {mode === 'time' &&
                  map.rings.map(({ r, ring }) => (
                    <circle
                      key={r}
                      cx={VIEW.cx}
                      cy={VIEW.cy}
                      r={r}
                      fill="none"
                      stroke="var(--line-strong)"
                      strokeDasharray={ring === 3 ? '3 6' : undefined}
                      opacity={0.5}
                    />
                  ))}
                {/* The line you're drawing while you drag one face onto another. */}
                {drag && byId.get(drag.from) && (
                  <line
                    x1={byId.get(drag.from)!.x}
                    y1={byId.get(drag.from)!.y}
                    x2={drag.x}
                    y2={drag.y}
                    stroke="var(--accent)"
                    strokeWidth={2.5}
                    strokeDasharray="6 5"
                    strokeLinecap="round"
                  />
                )}
                {/* Recorded links */}
                {shownLinks.map((l) => {
                  const a = byId.get(l.a);
                  const b = byId.get(l.b);
                  if (!a || !b) return null;
                  const st = STROKE[l.kind];
                  return (
                    <motion.path
                      key={`${l.a}-${l.b}`}
                      d={chord(a, b, 0.25)}
                      fill="none"
                      stroke={st.color}
                      strokeDasharray={st.dash}
                      strokeLinecap="round"
                      strokeWidth={2.2}
                      // Drawing a line on animates its dash pattern, which would erase a dashed
                      // style; dashed lines fade in instead.
                      initial={
                        reduce ? false : st.dash ? { opacity: 0 } : { pathLength: 0, opacity: 0 }
                      }
                      animate={st.dash ? { opacity: 0.9 } : { pathLength: 1, opacity: 0.9 }}
                      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                    />
                  );
                })}
                {/* Grid's intro ideas: violet, dotted, never mixed with records. */}
                {shownIdeas.map((i) => {
                  const a = byId.get(i.a);
                  const b = byId.get(i.b);
                  if (!a || !b) return null;
                  return (
                    <motion.path
                      key={`idea-${i.a}-${i.b}`}
                      d={chord(a, b, -0.32)}
                      fill="none"
                      stroke="var(--ai-ink)"
                      strokeDasharray="0.5 8"
                      strokeLinecap="round"
                      strokeWidth={4}
                      initial={reduce ? false : { opacity: 0 }}
                      animate={{ opacity: 0.95 }}
                      transition={{ duration: 0.6 }}
                    />
                  );
                })}
              </svg>

              {/* Circle names, outside their slice, with why they're a circle. */}
              {(mode === 'circles' || mode === 'bridges' || focus?.kind === 'circle') &&
                map.wedges.map((w, wi) => {
                  // Clear of the outer ring's names, and kept inside the chart.
                  const r = outer + 58;
                  const p = {
                    x: Math.min(VIEW.w - 95, Math.max(95, VIEW.cx + r * Math.cos(w.label))),
                    y: Math.min(VIEW.h - 22, Math.max(22, VIEW.cy + r * Math.sin(w.label))),
                  };
                  const on = focus?.kind === 'circle' && focus.id === w.id;
                  const I = BASIS_ICON[w.basis];
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        setQ('');
                        setFocus(on ? null : { kind: 'circle', id: w.id });
                      }}
                      className={cn(
                        'absolute z-20 flex w-max max-w-[170px] -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-[16px] border bg-surface py-1 pl-1 pr-2.5 text-left text-small font-semibold leading-tight shadow-sm transition-colors [scale:var(--ns)]',
                        on ? 'border-fg' : 'border-line hover:border-line-strong',
                      )}
                      style={pct(p)}
                      title={w.hint}
                    >
                      <span
                        className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-white"
                        style={{ background: w.solo ? 'var(--muted)' : DOTS[wi % DOTS.length] }}
                        aria-hidden="true"
                      >
                        <I size={12} />
                      </span>
                      <span>{w.name}</span>
                    </button>
                  );
                })}

              {/* You, at the centre */}
              <div
                className="absolute z-10 grid -translate-x-1/2 -translate-y-1/2 place-items-center"
                style={pct({ x: VIEW.cx, y: VIEW.cy })}
              >
                <motion.span
                  initial={reduce ? false : { scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="grid h-[58px] w-[58px] place-items-center rounded-full bg-fg text-body font-semibold text-bg shadow-[0_0_0_6px_var(--surface),0_0_0_7px_var(--line-strong)] [scale:var(--ns)]"
                >
                  You
                </motion.span>
              </div>

              {/* People */}
              {map.nodes.map((n, idx) => {
                const id = n.person.id;
                const open = (nextAll.get(id) || []).some((x) =>
                  ['chat', 'capture', 'follow_up', 'owe', 'rhythm', 'ask'].includes(x.kind),
                );
                const sel = focus?.kind === 'person' && focus.id === id;
                const hit = matches.has(id);
                const isBridge = mode === 'bridges' && n.bridges.length > 0;
                const ring = (() => {
                  if (sel) return 'shadow-[0_0_0_3px_var(--surface),0_0_0_5px_var(--accent)]';
                  if (hit)
                    return 'shadow-[0_0_0_3px_var(--surface),0_0_0_5px_var(--accent),0_0_18px_4px_color-mix(in_srgb,var(--accent)_35%,transparent)]';
                  if (isBridge) return 'shadow-[0_0_0_3px_var(--surface),0_0_0_5px_var(--fg)]';
                  if (mode === 'goals' && goalHits.has(id))
                    return 'shadow-[0_0_0_3px_var(--surface),0_0_0_5px_var(--accent)]';
                  if (drag && drag.from !== id)
                    return 'shadow-[0_0_0_3px_var(--surface),0_0_0_5px_color-mix(in_srgb,var(--accent)_40%,transparent)]';
                  if (circleIndex.has(n.circle) && n.circle !== 'solo')
                    return `shadow-[0_0_0_3px_var(--surface),0_0_0_5px_var(--ring)]`;
                  return 'shadow-[0_0_0_3px_var(--surface)]';
                })();
                return (
                  <motion.button
                    key={id}
                    type="button"
                    aria-pressed={sel}
                    data-person={id}
                    onPointerDown={(e) => startDrag(e, id)}
                    // Photos would start the browser's own image drag and cancel ours.
                    onDragStart={(e) => e.preventDefault()}
                    draggable={false}
                    aria-label={`${n.person.name}. Last together: ${RINGS[n.ring].label.toLowerCase()}.${n.circle !== 'solo' ? ` In ${circleName(map, n.circle)}.` : ''}${open ? ' Something open.' : ''}`}
                    onClick={() => {
                      if (dragged.current) return;
                      if (linkFrom && linkFrom !== id) {
                        setComposer({ person_ids: [linkFrom, id] });
                        setLinkFrom(null);
                        return;
                      }
                      setQ('');
                      setFocus(sel ? null : { kind: 'person', id });
                    }}
                    onMouseEnter={() => !drag && setHover(id)}
                    onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(id)}
                    onBlur={() => setHover(null)}
                    className="group absolute z-10 -translate-x-1/2 -translate-y-1/2 cursor-pointer select-none rounded-full outline-none [scale:var(--ns)] [&_img]:pointer-events-none [&_img]:[-webkit-user-drag:none]"
                    style={
                      {
                        '--ring': DOTS[(circleIndex.get(n.circle) || 0) % DOTS.length],
                      } as React.CSSProperties
                    }
                    initial={reduce ? false : { ...pct({ x: VIEW.cx, y: VIEW.cy }), opacity: 0 }}
                    animate={{ ...pct(n), opacity: dim(id) ? 0.25 : 1 }}
                    transition={{
                      left: {
                        type: 'spring',
                        stiffness: 160,
                        damping: 22,
                        delay: reduce ? 0 : 0.15 + idx * 0.035,
                      },
                      top: {
                        type: 'spring',
                        stiffness: 160,
                        damping: 22,
                        delay: reduce ? 0 : 0.15 + idx * 0.035,
                      },
                      opacity: { duration: 0.25 },
                    }}
                  >
                    <span
                      className={cn(
                        'relative block rounded-full leading-none transition-[box-shadow,transform] duration-200 group-hover:scale-110 group-focus-visible:scale-110',
                        ring,
                      )}
                    >
                      <motion.span
                        className="flex"
                        animate={
                          reduce || drag
                            ? undefined
                            : {
                                x: [0, idx % 2 ? 3 : -3, 0],
                                y: [0, idx % 3 ? -4 : 4, 0],
                              }
                        }
                        transition={{
                          duration: 5 + (idx % 4),
                          repeat: Infinity,
                          ease: 'easeInOut',
                        }}
                      >
                        <Face name={n.person.name} size={42} />
                      </motion.span>
                      {open && (
                        <span
                          className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-surface bg-warn-mark"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <span
                      className={cn(
                        // Below the face, outside the centring box, so the face sits exactly on its ring.
                        'pointer-events-none absolute left-1/2 top-full mt-1.5 max-w-[96px] -translate-x-1/2 truncate whitespace-nowrap rounded-full px-1.5 text-caption font-semibold leading-5',
                        sel ? 'bg-accent text-accent-fg' : 'bg-surface/90 text-fg',
                        compact && !sel && !hit && center !== id && 'sr-only',
                      )}
                    >
                      {n.person.name.split(' ')[0]}
                    </span>
                  </motion.button>
                );
              })}

              {intro !== null && (
                <Intro
                  step={intro}
                  anchors={[
                    { x: VIEW.cx, y: VIEW.cy },
                    { x: VIEW.cx, y: VIEW.cy - outer },
                    map.wedges[0]
                      ? {
                          x: VIEW.cx + (outer + 58) * Math.cos(map.wedges[0].label),
                          y: VIEW.cy + (outer + 58) * Math.sin(map.wedges[0].label),
                        }
                      : { x: VIEW.cx, y: VIEW.cy },
                  ]}
                  onStep={setIntro}
                  onClose={closeIntro}
                />
              )}
            </div>
          )}
        </div>
      </section>

      <aside className="card p-5 xl:sticky xl:top-6 xl:self-start" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={
              searching
                ? 'search'
                : focus?.kind === 'person'
                  ? focus.id
                  : focus?.kind === 'circle'
                    ? `c-${focus.id}`
                    : `view-${mode}`
            }
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            {searching ? (
              <SearchPanel
                q={q}
                matches={matches}
                onPick={(id) => {
                  setQ('');
                  setFocus({ kind: 'person', id });
                }}
              />
            ) : focus?.kind === 'person' ? (
              <PersonPanel
                id={focus.id}
                map={map}
                now={now}
                onPick={(id) => setFocus({ kind: 'person', id })}
                onIntro={(ids) => setComposer({ kind: 'intro', person_ids: ids })}
                onLink={() => setLinkFrom(focus.id)}
              />
            ) : focus?.kind === 'circle' ? (
              <CirclePanel
                wedge={map.wedges.find((w) => w.id === focus.id)!}
                map={map}
                onPick={(id) => setFocus({ kind: 'person', id })}
              />
            ) : mode === 'goals' ? (
              <GoalsPanel
                field={activeField}
                hits={goalHits}
                fields={fields}
                fieldHits={fieldHits}
                map={map}
                onPick={(id) => setFocus({ kind: 'person', id })}
              />
            ) : mode === 'time' ? (
              <TimePanel
                quiet={quiet}
                map={map}
                now={now}
                onPick={(id) => setFocus({ kind: 'person', id })}
              />
            ) : mode === 'bridges' ? (
              <BridgesPanel map={map} onPick={(id) => setFocus({ kind: 'person', id })} />
            ) : mode === 'ideas' ? (
              <IdeasPanel
                map={map}
                selected={focus?.kind === 'idea' ? focus : null}
                onIdea={(a, b) => setFocus({ kind: 'idea', a, b })}
                onIntro={(ids) => setComposer({ kind: 'intro', person_ids: ids })}
              />
            ) : (
              <CirclesPanel map={map} onCircle={(id) => setFocus({ kind: 'circle', id })} />
            )}
          </motion.div>
        </AnimatePresence>
      </aside>
      <MomentComposer
        open={!!composer}
        onClose={() => setComposer(null)}
        initial={composer || undefined}
      />
    </div>
  );
}

/** The key for the current view: one sentence, with the mark it explains drawn inline. */
function ViewKey({ mode }: { mode: Mode }) {
  const row = 'mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-muted';
  if (mode === 'circles')
    return (
      <p className={row}>
        <span className="inline-flex items-center gap-1">
          <span className="flex -space-x-0.5">
            {DOTS.slice(0, 3).map((c) => (
              <span
                key={c}
                className="h-2.5 w-2.5 rounded-full ring-1 ring-surface"
                style={{ background: c }}
              />
            ))}
          </span>
          Each colour is a group: a company, an event or a shared contact.
        </span>
      </p>
    );
  if (mode === 'goals')
    return (
      <p className={row}>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full ring-2 ring-accent" aria-hidden="true" />
          Outlined people work in the field you pick.
        </span>
      </p>
    );
  if (mode === 'time')
    return (
      <p className={row}>
        <span className="inline-flex items-center gap-1.5">
          <svg width="22" height="14" aria-hidden="true">
            <circle cx="11" cy="7" r="3" fill="none" stroke="currentColor" />
            <circle
              cx="11"
              cy="7"
              r="6.5"
              fill="none"
              stroke="currentColor"
              strokeDasharray="2 2"
            />
          </svg>
          Inner rings are more recent, outer ones longer ago.
        </span>
      </p>
    );
  if (mode === 'bridges')
    return (
      <p className={row}>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full ring-2 ring-fg" aria-hidden="true" />
          Outlined people link to another circle.
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="18" height="6" aria-hidden="true">
            <line x1="1" y1="3" x2="17" y2="3" stroke="var(--accent)" strokeWidth="2" />
          </svg>
          intro
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="18" height="6" aria-hidden="true">
            <line x1="1" y1="3" x2="17" y2="3" stroke="var(--fg)" strokeWidth="2" />
          </svg>
          event or note
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="18" height="6" aria-hidden="true">
            <line
              x1="1"
              y1="3"
              x2="17"
              y2="3"
              stroke="var(--muted)"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
          </svg>
          met through
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Link2 size={12} aria-hidden="true" /> Drag one face onto another to link them.
        </span>
      </p>
    );
  return (
    <p className={row}>
      <span className="inline-flex items-center gap-1.5 text-ai-ink">
        <svg width="22" height="6" aria-hidden="true">
          <line
            x1="1"
            y1="3"
            x2="21"
            y2="3"
            stroke="currentColor"
            strokeWidth="3"
            strokeDasharray="1 5"
            strokeLinecap="round"
          />
        </svg>
        Dotted violet lines are Grid’s suggestions.
      </span>
    </p>
  );
}

type NetMap = ReturnType<typeof layout>;
const nameOf = (map: NetMap, id: string) =>
  map.nodes.find((n) => n.person.id === id)?.person.name || 'Someone';
const firstOf = (map: NetMap, id: string) => nameOf(map, id).split(' ')[0];
const circleName = (map: NetMap, id: string) =>
  map.wedges.find((w) => w.id === id)?.name || 'another circle';

/** Circles view: the groups, why each is a group, and where to go next. */
function CirclesPanel({ map, onCircle }: { map: NetMap; onCircle: (id: string) => void }) {
  const circles = map.wedges.filter((w) => !w.solo);
  return (
    <div>
      <h2 className="text-title">
        {map.nodes.length} people in {circles.length} circle{circles.length === 1 ? '' : 's'}
      </h2>
      <ul className="mt-3 flex flex-col">
        {map.wedges.map((w, i) => {
          const I = BASIS_ICON[w.basis];
          return (
            <li key={w.id}>
              <button
                type="button"
                onClick={() => onCircle(w.id)}
                className="-mx-2 flex w-[calc(100%+16px)] items-start gap-2.5 rounded-field px-2 py-2 text-left hover:bg-surface-2"
              >
                <span
                  className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-white"
                  style={{ background: w.solo ? 'var(--muted)' : DOTS[i % DOTS.length] }}
                  aria-hidden="true"
                >
                  <I size={14} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-ui font-semibold leading-snug">{w.name}</span>
                  <span className="mt-1 flex -space-x-1.5">
                    {w.members.slice(0, 5).map((id) => (
                      <span key={id} className="rounded-full ring-2 ring-surface">
                        <Face name={nameOf(map, id)} size={20} />
                      </span>
                    ))}
                  </span>
                </span>
                <span className="text-caption tabular-nums text-muted">{w.members.length}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function TimePanel({
  quiet,
  map,
  now,
  onPick,
}: {
  quiet: Node[];
  map: NetMap;
  now: number;
  onPick: (id: string) => void;
}) {
  return (
    <div>
      <h2 className="text-title">Haven’t seen lately</h2>
      <p className="mt-1 text-small leading-snug text-muted">
        People you haven’t been together with in over a month. Contacts you’ve drifted from are
        often worth reconnecting with: they know you, and they know new things.
      </p>
      {quiet.length ? (
        <ul className="mt-3 flex flex-col gap-1">
          {quiet.map((n) => (
            <li key={n.person.id} className="flex items-center gap-2.5 py-1.5">
              <button
                type="button"
                onClick={() => onPick(n.person.id)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                <Face name={n.person.name} size={30} />
                <span className="min-w-0">
                  <span className="block truncate text-ui font-semibold">{n.person.name}</span>
                  <span className="block text-small text-muted">
                    {n.last ? `Last together ${since(n.last, now).toLowerCase()}` : 'No chat yet'}
                  </span>
                </span>
              </button>
              <Link
                href={`/app/chats/new?person=${n.person.id}`}
                className="shrink-0 text-small font-semibold text-accent hover:underline"
              >
                Plan a check-in
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-field bg-surface-2 px-3 py-2.5 text-ui">
          Everyone on your map has been in touch this month.
        </p>
      )}
      <p className="mt-4 border-t border-line pt-3 text-caption text-muted">
        {map.nodes.length - quiet.length} of {map.nodes.length} people are on the inner ring.
      </p>
    </div>
  );
}

function BridgesPanel({ map, onPick }: { map: NetMap; onPick: (id: string) => void }) {
  const list = map.nodes
    .filter((n) => n.bridges.length)
    .sort((a, b) => b.bridges.length - a.bridges.length || b.degree - a.degree);
  return (
    <div>
      <h2 className="text-title">Connectors</h2>
      <p className="mt-1 text-small leading-snug text-muted">
        People with a recorded link into another circle. People who link separate groups tend to
        hear about more, so they’re good to ask who else you should meet.
      </p>
      {list.length ? (
        <ul className="mt-3 flex flex-col gap-1">
          {list.map((n) => (
            <li key={n.person.id}>
              <button
                type="button"
                onClick={() => onPick(n.person.id)}
                className="-mx-2 flex w-[calc(100%+16px)] items-start gap-2.5 rounded-field px-2 py-2 text-left hover:bg-surface-2"
              >
                <Face name={n.person.name} size={30} />
                <span className="min-w-0 text-ui leading-snug">
                  <span className="block font-semibold">{n.person.name}</span>
                  <span className="text-muted">
                    Links {circleName(map, n.circle)} with{' '}
                    {n.bridges.map((c) => circleName(map, c)).join(' and ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-field bg-surface-2 px-3 py-2.5 text-ui">
          No one links your circles yet. Logging an event with people from two circles creates a
          connector.
        </p>
      )}
    </div>
  );
}

function IdeasPanel({
  map,
  selected,
  onIdea,
  onIntro,
}: {
  map: NetMap;
  selected: { a: string; b: string } | null;
  onIdea: (a: string, b: string) => void;
  onIntro: (ids: string[]) => void;
}) {
  return (
    <div>
      <h2 className="flex items-center gap-1.5 text-title text-ai-ink">
        <Sparkles size={16} aria-hidden="true" /> Intro ideas
      </h2>
      <p className="mt-1 text-small leading-snug text-muted">
        Suggested by Grid from what people are looking for and can help with. They’re ideas, not
        records. Ask both people before you connect them.
      </p>
      {map.ideas.length ? (
        <ul className="mt-3 flex flex-col gap-2">
          {map.ideas.map((i) => {
            const sel = selected?.a === i.a && selected?.b === i.b;
            return (
              <li
                key={`${i.a}-${i.b}`}
                className={cn(
                  'rounded-card border p-3 transition-colors',
                  sel ? 'border-ai-ink bg-ai-mark/50' : 'border-ai-line bg-ai-mark/25',
                )}
              >
                <button
                  type="button"
                  onClick={() => onIdea(i.a, i.b)}
                  className="flex items-center gap-2 text-left"
                >
                  <span className="flex -space-x-2">
                    <span className="rounded-full ring-2 ring-surface">
                      <Face name={nameOf(map, i.a)} size={24} />
                    </span>
                    <span className="rounded-full ring-2 ring-surface">
                      <Face name={nameOf(map, i.b)} size={24} />
                    </span>
                  </span>
                  <span className="text-ui font-semibold">
                    {firstOf(map, i.a)} and {firstOf(map, i.b)}
                  </span>
                </button>
                <p className="mt-1 text-small leading-snug text-muted">{i.reason}</p>
                <button
                  type="button"
                  onClick={() => onIntro([i.a, i.b])}
                  className="mt-1.5 inline-flex items-center gap-1 text-small font-semibold text-accent hover:underline"
                >
                  <MessageSquareText size={12} aria-hidden="true" /> Draft the intro
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 rounded-field bg-surface-2 px-3 py-2.5 text-ui">
          No ideas yet. Add what people are looking for and can help with on their pages.
        </p>
      )}
    </div>
  );
}

function PersonPanel({
  id,
  map,
  now,
  onPick,
  onIntro,
  onLink,
}: {
  id: string;
  map: NetMap;
  now: number;
  onPick: (id: string) => void;
  onIntro: (ids: string[]) => void;
  onLink: () => void;
}) {
  const { state, command } = useWorkspace();
  const toast = useToast();
  const node = map.nodes.find((n) => n.person.id === id);
  if (!node) return null;
  const p = node.person;
  const first = p.name.split(' ')[0];
  const mine = map.links.filter((l) => l.a === id || l.b === id);
  const next = nextFor(state, id, now).slice(0, 3);
  const ideas = map.ideas.filter((i) => i.a === id || i.b === id);
  const circle = map.wedges.find((w) => w.id === node.circle);
  return (
    <div>
      <div className="flex items-center gap-3">
        <Face name={p.name} size={44} />
        <div className="min-w-0">
          <h2 className="truncate text-title">{p.name}</h2>
          <p className="truncate text-small text-muted">
            {[p.role, p.company].filter(Boolean).join(' · ') || 'No role added'}
          </p>
        </div>
      </div>
      <p className="mt-3 text-small text-muted">
        {RINGS[node.ring].label === 'No chat yet'
          ? 'No chat yet'
          : `Last together ${since(node.last, now).toLowerCase()}`}
        {circle && !circle.solo ? ` · in ${circle.name}` : ''}
      </p>
      {node.bridges.length > 0 && (
        <p className="mt-1.5 flex items-center gap-1.5 text-small font-medium">
          <Waypoints size={13} aria-hidden="true" /> Links {circle?.name} and{' '}
          {node.bridges.map((c) => circleName(map, c)).join(' and ')}
        </p>
      )}

      {next.length > 0 && (
        <>
          <h3 className="mt-4 text-small font-semibold text-muted">Next with {first}</h3>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {next.map((n, i) => (
              <li key={i} className="flex items-start gap-2 text-ui leading-snug">
                <span
                  className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-warn-mark"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{n.label}:</span> {n.detail}
                </span>
                {n.kind === 'owe' && n.actionId ? (
                  <button
                    type="button"
                    className="shrink-0 text-small font-semibold text-accent hover:underline"
                    onClick={async () => {
                      await command({ action: 'action', payload: { id: n.actionId!, done: true } });
                      toast({
                        text: 'Marked done.',
                        undo: () =>
                          command({ action: 'action', payload: { id: n.actionId!, done: false } }),
                      });
                    }}
                  >
                    Done
                  </button>
                ) : (
                  <Link
                    href={n.href}
                    className="shrink-0 text-muted hover:text-accent"
                    aria-label={n.cta}
                  >
                    <ArrowUpRight size={14} />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className="mt-4 text-small font-semibold text-muted">Linked on your map</h3>
      {mine.length ? (
        <ul className="mt-1.5 flex flex-col gap-2">
          {mine.map((l) => {
            const other = l.a === id ? l.b : l.a;
            return (
              <li key={`${l.a}-${l.b}`} className="flex items-start gap-2.5">
                <svg width="18" height="18" className="mt-0.5 shrink-0" aria-hidden="true">
                  <line
                    x1="2"
                    y1="9"
                    x2="16"
                    y2="9"
                    stroke={STROKE[l.kind].color}
                    strokeWidth="2"
                    strokeDasharray={STROKE[l.kind].dash}
                    strokeLinecap="round"
                  />
                </svg>
                <span className="min-w-0 text-ui leading-snug">
                  <button
                    type="button"
                    className="font-semibold hover:text-accent"
                    onClick={() => onPick(other)}
                  >
                    {nameOf(map, other)}
                  </button>
                  <span className="text-muted"> · {l.label.toLowerCase()}</span>
                  <span className="block text-small text-muted">{l.evidence}</span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-1 text-ui text-muted">
          No recorded links yet. An event or intro you log with {first} links them here.
        </p>
      )}
      <button
        type="button"
        onClick={onLink}
        className="mt-2 inline-flex items-center gap-1.5 text-small font-semibold text-accent hover:underline"
      >
        <Link2 size={13} aria-hidden="true" /> Link {first} to someone they know
      </button>

      {ideas.length > 0 && (
        <div className="mt-4 rounded-card border border-ai-line bg-ai-mark/40 p-3">
          <p className="flex items-center gap-1.5 text-caption font-semibold text-ai-ink">
            <Sparkles size={12} aria-hidden="true" /> Grid’s idea, not a record
          </p>
          {ideas.slice(0, 2).map((i) => {
            const other = i.a === id ? i.b : i.a;
            return (
              <div key={other} className="mt-1.5">
                <p className="text-ui leading-snug">
                  Introduce {first} to <span className="font-semibold">{firstOf(map, other)}</span>.
                </p>
                <p className="text-small text-muted">{i.reason}</p>
                <button
                  type="button"
                  onClick={() => onIntro([id, other])}
                  className="mt-1 inline-flex items-center gap-1 text-small font-semibold text-accent hover:underline"
                >
                  <MessageSquareText size={12} aria-hidden="true" /> Draft the intro
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        <Button asChild size="sm" variant="ghost">
          <Link href={`/app/chats/new?person=${id}`}>Plan a chat</Link>
        </Button>
        <Button asChild size="sm">
          <Link href={`/app/people/${id}`}>
            Open {first}’s page <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </div>
  );
}

function CirclePanel({
  wedge,
  map,
  onPick,
}: {
  wedge: NetMap['wedges'][number];
  map: NetMap;
  onPick: (id: string) => void;
}) {
  const inside = map.links.filter(
    (l) => wedge.members.includes(l.a) && wedge.members.includes(l.b),
  );
  const quiet = map.nodes.filter((n) => wedge.members.includes(n.person.id) && n.ring >= 2);
  return (
    <div>
      <h2 className="text-title">{wedge.name}</h2>
      <p className="mt-0.5 text-small text-muted">{wedge.hint}</p>
      <ul className="mt-3 flex flex-col">
        {wedge.members.map((id) => {
          const n = map.nodes.find((x) => x.person.id === id)!;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => onPick(id)}
                className="-mx-2 flex w-[calc(100%+16px)] items-center gap-2.5 rounded-field px-2 py-1.5 text-left hover:bg-surface-2"
              >
                <Face name={n.person.name} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ui font-semibold">{n.person.name}</span>
                  <span className="block truncate text-caption text-muted">
                    {[n.person.role, n.person.company].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="text-caption text-muted">{RINGS[n.ring].label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {!wedge.solo && (
        <p className="mt-3 border-t border-line pt-3 text-small text-muted">
          {inside.length} recorded link{inside.length === 1 ? '' : 's'} inside this circle.
          {quiet.length
            ? ` ${quiet.map((n) => n.person.name.split(' ')[0]).join(', ')} ${quiet.length === 1 ? 'hasn’t' : 'haven’t'} been in touch for over a month.`
            : ''}
        </p>
      )}
      {wedge.solo && (
        <p className="mt-3 border-t border-line pt-3 text-small text-muted">
          These people aren’t linked to anyone else on your map yet. Logging an event or an intro
          with them places them in a circle.
        </p>
      )}
    </div>
  );
}

function SearchPanel({
  q,
  matches,
  onPick,
}: {
  q: string;
  matches: Map<string, string>;
  onPick: (id: string) => void;
}) {
  const { state } = useWorkspace();
  return (
    <div>
      <h2 className="text-title">Who can help with “{q.trim()}”</h2>
      <p className="mt-0.5 text-small text-muted">From what you wrote about each person.</p>
      {matches.size ? (
        <ul className="mt-3 flex flex-col gap-1">
          {[...matches.entries()].map(([id, why]) => {
            const p = state.people.find((x) => x.id === id)!;
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onPick(id)}
                  className="-mx-2 flex w-[calc(100%+16px)] items-start gap-2.5 rounded-field px-2 py-2 text-left hover:bg-surface-2"
                >
                  <Face name={p.name} size={28} />
                  <span className="min-w-0">
                    <span className="block text-ui font-semibold">{p.name}</span>
                    <span className="block text-small leading-snug text-muted">{why}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-ui text-muted">
          No one on your map mentions that yet. Try a broader word, or add what people can help with
          on their page.
        </p>
      )}
    </div>
  );
}

/** The map as a list: the same groups and facts, faster to scan and read aloud. */
function MapList({
  roomy,
  map,
  now,
  dim,
  highlight,
  selected,
  onPick,
}: {
  /** Leave room for the focus bar that floats over the top. */
  roomy: boolean;
  map: NetMap;
  now: number;
  dim: (id: string) => boolean;
  highlight: (id: string) => boolean;
  selected: string | null;
  onPick: (id: string) => void;
}) {
  return (
    <div className={cn('flex flex-col gap-4 bg-surface p-4 md:p-5', roomy && 'pt-14 md:pt-14')}>
      {map.wedges.map((w, wi) => {
        const I = BASIS_ICON[w.basis];
        const people = map.nodes
          .filter((n) => n.circle === w.id)
          .sort((a, b) => a.ring - b.ring || a.person.name.localeCompare(b.person.name));
        return (
          <section key={w.id} aria-label={w.name}>
            <h3 className="mb-1.5 flex items-center gap-2 text-ui font-semibold">
              <span
                className="grid h-6 w-6 place-items-center rounded-full text-white"
                style={{ background: w.solo ? 'var(--muted)' : DOTS[wi % DOTS.length] }}
                aria-hidden="true"
              >
                <I size={12} />
              </span>
              {w.name}
              <span className="text-small font-normal text-muted">{w.hint}</span>
            </h3>
            <ul className="divide-y divide-line rounded-card border border-line">
              {people.map((n) => (
                <li key={n.person.id}>
                  <button
                    type="button"
                    onClick={() => onPick(n.person.id)}
                    aria-pressed={selected === n.person.id}
                    className={cn(
                      'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-[opacity,background-color] hover:bg-surface-2',
                      dim(n.person.id) && 'opacity-40',
                      selected === n.person.id && 'bg-accent-soft/60',
                    )}
                  >
                    <span
                      className={cn(
                        'rounded-full',
                        highlight(n.person.id) &&
                          'shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--accent)]',
                      )}
                    >
                      <Face name={n.person.name} size={32} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-ui font-semibold">{n.person.name}</span>
                      <span className="block truncate text-small text-muted">
                        {[n.person.role, n.person.company].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="hidden text-small text-muted sm:block">
                      {n.degree} link{n.degree === 1 ? '' : 's'}
                    </span>
                    <span className="flex w-[110px] shrink-0 items-center justify-end gap-1 text-small text-muted">
                      <Clock size={12} aria-hidden="true" />
                      {n.last ? since(n.last, now) : 'No chat yet'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/**
 * How to read this map, in three anchored steps. Shown once; the ? button brings it back.
 * Researchers who use ring diagrams introduce them with a standard script, because people read
 * rings differently (often as closeness). This is that script.
 */
const INTRO = [
  {
    title: 'This is you',
    body: 'Everyone you’ve added sits around you. Each face is one person.',
  },
  {
    title: 'Rings are time, not closeness',
    body: 'Inner ring: together this month. Further out: longer ago. Someone on the outside isn’t less important; you just haven’t met lately.',
  },
  {
    title: 'Colours are circles',
    body: 'A circle is a group your records connect: a company, an event, or a person who links them. Point at anyone to see their links. Drag one face onto another to log that they know each other.',
  },
];
function Intro({
  step,
  anchors,
  onStep,
  onClose,
}: {
  step: number;
  anchors: { x: number; y: number }[];
  onStep: (n: number) => void;
  onClose: () => void;
}) {
  const a = anchors[step];
  const below = a.y < VIEW.h * 0.55;
  const left = Math.min(72, Math.max(28, (a.x / VIEW.w) * 100));
  return (
    <div className="absolute inset-0 z-50" role="dialog" aria-label="How to read this map">
      <div className="absolute inset-0 bg-bg/40 backdrop-blur-[1px]" onClick={onClose} />
      <motion.span
        key={`pulse-${step}`}
        className="pointer-events-none absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent"
        style={pct(a)}
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 0.9 }}
        transition={{ duration: 0.3 }}
      />
      <motion.div
        key={step}
        initial={{ opacity: 0, y: below ? -6 : 6 }}
        animate={{ opacity: 1, y: 0 }}
        className="absolute w-[min(300px,calc(100%-24px))] -translate-x-1/2 rounded-card border border-line bg-surface p-4 shadow-[var(--shadow-float)]"
        style={{
          left: `${left}%`,
          top: below ? `calc(${(a.y / VIEW.h) * 100}% + 44px)` : undefined,
          bottom: below ? undefined : `calc(${100 - (a.y / VIEW.h) * 100}% + 44px)`,
        }}
      >
        <p className="text-caption font-semibold text-muted">
          {step + 1} of {INTRO.length}
        </p>
        <p className="mt-0.5 text-body font-semibold">{INTRO[step].title}</p>
        <p className="mt-1 text-ui leading-snug text-muted">{INTRO[step].body}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="text-small font-semibold text-muted hover:text-fg"
          >
            Skip
          </button>
          <div className="flex gap-2">
            {step > 0 && (
              <Button size="sm" variant="ghost" onClick={() => onStep(step - 1)}>
                Back
              </Button>
            )}
            <Button
              size="sm"
              autoFocus
              onClick={() => (step < INTRO.length - 1 ? onStep(step + 1) : onClose())}
            >
              {step < INTRO.length - 1 ? 'Next' : 'Got it'}
            </Button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

/** Your direction: who's in the fields you're moving toward, and where the gaps are. */
function GoalsPanel({
  field,
  hits,
  fields,
  fieldHits,
  map,
  onPick,
}: {
  field: string | null;
  hits: Map<string, string>;
  fields: string[];
  fieldHits: Map<string, Map<string, string>>;
  map: NetMap;
  onPick: (id: string) => void;
}) {
  const gaps = fields.filter((f) => !fieldHits.get(f)?.size);
  return (
    <div>
      <h2 className="text-title">{field ? `In ${field}` : 'Your direction'}</h2>
      <p className="mt-1 text-small leading-snug text-muted">
        People in a field you said you’re moving toward. They’re the ones most likely to know how it
        works from the inside.
      </p>
      {hits.size ? (
        <ul className="mt-3 flex flex-col gap-1">
          {[...hits.entries()].map(([id, why]) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => onPick(id)}
                className="-mx-2 flex w-[calc(100%+16px)] items-start gap-2.5 rounded-field px-2 py-2 text-left hover:bg-surface-2"
              >
                <Face name={nameOf(map, id)} size={30} />
                <span className="min-w-0">
                  <span className="block text-ui font-semibold">{nameOf(map, id)}</span>
                  <span className="block text-small leading-snug text-muted">{why}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-field bg-surface-2 px-3 py-2.5 text-ui">
          No one on your map is in {field} yet.
        </p>
      )}
      {gaps.length > 0 && (
        <div className="mt-4 rounded-card border border-dashed border-line-strong p-3">
          <p className="text-ui font-semibold">A gap: no one in {gaps.join(' or ')} yet</p>
          <p className="mt-0.5 text-small text-muted">
            Ask a connector who they know there, or add someone you’ve met.
          </p>
          <Link
            href="/app/connect?add=1"
            className="mt-1.5 inline-flex items-center gap-1 text-small font-semibold text-accent hover:underline"
          >
            Add someone <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>
      )}
      <p className="mt-4 border-t border-line pt-3 text-caption text-muted">
        Your fields come from your profile. Change them in{' '}
        <Link href="/app/settings" className="font-semibold text-accent hover:underline">
          Settings
        </Link>
        .
      </p>
    </div>
  );
}

/**
 * Home's small, read-only version of the Map: the same circle slices, time rings, you in the
 * middle and your people's faces, without the controls. Clicking it opens the full Map.
 */
export function MapPeek() {
  const { state } = useWorkspace();
  const reduce = useReducedMotion();
  const [now] = useState(() => Date.now());
  const [hot, setHot] = useState<string | null>(null);
  const map = useMemo(() => layout(state, now), [state, now]);
  const outer = Math.max(...map.rings.map((r) => r.r));
  // Frame the chart itself, not the full map canvas: no empty band above or below.
  const R = outer + 34;
  const box = { x: VIEW.cx - R, y: VIEW.cy - R, s: R * 2 };
  const at = (n: { x: number; y: number }) => ({
    left: `${((n.x - box.x) / box.s) * 100}%`,
    top: `${((n.y - box.y) / box.s) * 100}%`,
  });
  const circleName = (circle: string) => map.wedges.find((w) => w.id === circle)?.name;
  const linked = (id: string) =>
    new Set(map.links.filter((l) => l.a === id || l.b === id).flatMap((l) => [l.a, l.b]));
  const near = hot ? linked(hot) : null;
  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-[320px]"
      onPointerLeave={() => setHot(null)}
    >
      {/* Faint lines: you to each person, and people who know each other. */}
      <svg
        viewBox={`${box.x} ${box.y} ${box.s} ${box.s}`}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {map.nodes.map((n) => {
          const on = hot === n.person.id;
          return (
            <line
              key={`to-${n.person.id}`}
              x1={VIEW.cx}
              y1={VIEW.cy}
              x2={n.x}
              y2={n.y}
              stroke="var(--accent)"
              strokeWidth={on ? 1.75 : 1}
              strokeLinecap="round"
              opacity={hot ? (on ? 0.55 : 0.05) : 0.14}
              style={{ transition: 'opacity 150ms, stroke-width 150ms' }}
            />
          );
        })}
        {map.links.map((l) => {
          const a = map.nodes.find((x) => x.person.id === l.a);
          const b = map.nodes.find((x) => x.person.id === l.b);
          if (!a || !b) return null;
          const on = hot === l.a || hot === l.b;
          return (
            <path
              key={`${l.a}-${l.b}`}
              d={chord(a, b, 0.25)}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={on ? 1.75 : 1}
              strokeLinecap="round"
              strokeDasharray="3 4"
              opacity={hot ? (on ? 0.6 : 0.05) : 0.22}
              style={{ transition: 'opacity 150ms, stroke-width 150ms' }}
            />
          );
        })}
      </svg>
      <Link
        href="/app/connect?view=map"
        aria-label={`Open your map: ${map.nodes.length} people`}
        className="absolute z-10 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-fg text-caption font-semibold text-bg shadow-[0_0_0_3px_var(--surface),0_4px_12px_-4px_rgb(11_21_38/0.35)] transition-transform hover:scale-105"
        style={at({ x: VIEW.cx, y: VIEW.cy })}
      >
        You
      </Link>
      {map.nodes.map((n, idx) => {
        const on = hot === n.person.id;
        const dim = !!hot && !on && !near?.has(n.person.id);
        const role = [n.person.role, n.person.company].filter(Boolean).join(' · ');
        return (
          <motion.div
            key={n.person.id}
            className={cn('absolute -translate-x-1/2 -translate-y-1/2', on ? 'z-30' : 'z-10')}
            initial={reduce ? false : { ...at({ x: VIEW.cx, y: VIEW.cy }), opacity: 0 }}
            animate={{ ...at(n), opacity: dim ? 0.45 : 1 }}
            transition={{
              type: 'spring',
              stiffness: 160,
              damping: 22,
              delay: reduce || hot !== null ? 0 : 0.15 + idx * 0.035,
            }}
          >
            <motion.div
              animate={
                reduce ? undefined : { x: [0, idx % 2 ? 3 : -3, 0], y: [0, idx % 3 ? -4 : 4, 0] }
              }
              transition={{
                duration: 5 + (idx % 4),
                repeat: Infinity,
                ease: 'easeInOut',
                delay: idx * 0.3,
              }}
            >
              <Link
                href={`/app/people/${n.person.id}`}
                aria-label={`${n.person.name}${role ? `, ${role}` : ''}`}
                onPointerEnter={() => setHot(n.person.id)}
                onFocus={() => setHot(n.person.id)}
                onBlur={() => setHot(null)}
                className="grid h-9 w-9 place-items-center overflow-hidden rounded-full leading-none outline-none transition-transform duration-150 hover:scale-[1.15] focus-visible:scale-[1.15]"
                style={{
                  boxShadow: on
                    ? `0 0 0 2px var(--surface), 0 0 0 4px var(--accent), 0 4px 10px -4px rgb(11 21 38 / 0.4)`
                    : `0 0 0 2px var(--surface), 0 2px 6px -2px rgb(11 21 38 / 0.3)`,
                }}
              >
                <Face name={n.person.name} size={36} />
              </Link>
            </motion.div>
            <AnimatePresence>
              {on && (
                <motion.span
                  role="tooltip"
                  initial={{ opacity: 0, y: 4, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.96 }}
                  transition={{ duration: 0.15 }}
                  className="pointer-events-none absolute bottom-full left-1/2 mb-2.5 w-max max-w-[200px] -translate-x-1/2 rounded-lg bg-fg px-2.5 py-1.5 text-center text-bg shadow-lg"
                >
                  <span className="block text-small font-semibold">{n.person.name}</span>
                  {(role || circleName(n.circle)) && (
                    <span className="block truncate text-caption text-bg/70">
                      {role || circleName(n.circle)}
                    </span>
                  )}
                </motion.span>
              )}
            </AnimatePresence>
          </motion.div>
        );
      })}
    </div>
  );
}
