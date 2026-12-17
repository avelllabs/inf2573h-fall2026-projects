'use client';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, CalendarClock, Sparkles, X } from 'lucide-react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { Face, Segmented } from './ui/kit';
import { introIdeas, since } from '@/lib/circle';
import {
  cells,
  conversations,
  HOW_COLUMNS,
  links,
  openWith,
  WHEN_COLUMNS,
  type Lens,
  type Link as MapLink,
} from '@/lib/people-map';
import { cn } from '@/lib/utils';

/*
 * The People Map: your network laid out on a grid of facts, not a physics simulation.
 * Columns are when you last talked (or, in the other lens, how you met). Every tile is the same
 * size. Lines are hidden until you pick someone, and then show only recorded links, each saying
 * where it came from. Picking someone quiets everyone they aren't linked to. See lib/people-map.ts.
 */

const KIND_STYLE: Record<
  MapLink['kind'],
  { stroke: string; dash?: string; width: number; name: string }
> = {
  intro: { stroke: 'var(--accent)', width: 2, name: 'You introduced them' },
  event: { stroke: 'var(--fg)', width: 1.5, name: 'Together at an event, or in a note you wrote' },
  through: {
    stroke: 'var(--muted)',
    dash: '4 4',
    width: 1.5,
    name: 'Met through (from your note)',
  },
};

/** The link in two words, for the linked person's tile. The panel gives the full evidence. */
function tagText(l: MapLink) {
  if (l.kind === 'intro') return 'Introduced';
  if (l.kind === 'through') return 'Met through';
  return l.label === 'Both there' ? 'Both there' : 'Same note';
}

/** A linked tile takes its trace's edge, so the two read as one thing. */
const LINKED_EDGE: Record<MapLink['kind'], string> = {
  intro: 'border-accent/70',
  event: 'border-fg/45',
  through: 'border-dashed border-muted/70',
};

type Box = { l: number; r: number; cy: number; cx: number; bottom: number };
/** A path through points with rounded corners, like a trace on a board. */
function orth(pts: [number, number][], radius = 8) {
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1];
    const [cx, cy] = pts[i];
    const [nx, ny] = pts[i + 1];
    const inLen = Math.hypot(cx - px, cy - py) || 1;
    const outLen = Math.hypot(nx - cx, ny - cy) || 1;
    const r = Math.min(radius, inLen / 2, outLen / 2);
    const ax = cx - ((cx - px) / inLen) * r;
    const ay = cy - ((cy - py) / inLen) * r;
    const bx = cx + ((nx - cx) / outLen) * r;
    const by = cy + ((ny - cy) / outLen) * r;
    d += ` L ${ax} ${ay} Q ${cx} ${cy} ${bx} ${by}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L ${last[0]} ${last[1]}`;
}
/**
 * Traces run in the channels between plates with right-angle turns: out of the facing edge, along
 * the channel, into the other tile. They sit under the tiles, so they never cross anyone's name.
 * Returns the path and its two ends (where the pads go).
 */
const CHANNEL = 14; // tile edge to the middle of the channel: plate padding 6 + half the 16px gap
type Trace = { d: string; ends: [number, number][] };
function route(a?: Box, b?: Box, wide = true): Trace | null {
  if (!a || !b) return null;
  let pts: [number, number][];
  if (!wide && Math.abs(a.cy - b.cy) < 8) {
    // Same row on phones (a row is one column): drop below the row, run across, come back up.
    const [from, to] = a.cx < b.cx ? [a, b] : [b, a];
    const y = Math.max(from.bottom, to.bottom) + 8;
    pts = [
      [from.cx, from.bottom],
      [from.cx, y],
      [to.cx, y],
      [to.cx, to.bottom],
    ];
  } else if (!wide) {
    // Different rows on phones: down a bus in the board's left margin, clear of every tile.
    const x = Math.min(a.l, b.l) - CHANNEL;
    pts = [
      [a.l, a.cy],
      [x, a.cy],
      [x, b.cy],
      [b.l, b.cy],
    ];
  } else if (Math.abs(a.cx - b.cx) < 12) {
    // Same column: out to the channel on the right and back.
    const x = Math.max(a.r, b.r) + CHANNEL;
    pts = [
      [a.r, a.cy],
      [x, a.cy],
      [x, b.cy],
      [b.r, b.cy],
    ];
  } else {
    const [from, to] = a.cx < b.cx ? [a, b] : [b, a];
    // Turn in the channel just before the target's column.
    const x = to.l - CHANNEL;
    pts = [
      [from.r, from.cy],
      [x, from.cy],
      [x, to.cy],
      [to.l, to.cy],
    ];
  }
  return { d: orth(pts), ends: [pts[0], pts[pts.length - 1]] };
}

/** Board content width (px) from which columns sit side by side. Below it, each column is a row. */
const WIDE = 560;
const BOARD_PAD = 16;
const SPRING = { type: 'spring', stiffness: 420, damping: 36, mass: 0.9 } as const;

export function PeopleMap() {
  const { state } = useWorkspace();
  const params = useSearchParams();
  const reduce = useReducedMotion();
  const [now] = useState(() => Date.now());
  const [lens, setLens] = useState<Lens>('when');
  const [selected, setSelected] = useState<string | null>(params.get('person'));
  const [hovered, setHovered] = useState<string | null>(null);
  // The board assembles once, on arrival. After that, tiles only move when the lens changes.
  const [booted, setBooted] = useState(false);
  const all = useMemo(() => links(state), [state]);
  const list = useMemo(() => cells(state, lens, now), [state, lens, now]);
  const columns = lens === 'when' ? WHEN_COLUMNS : HOW_COLUMNS;
  const order = useMemo(
    () => columns.map((c) => list.filter((x) => x.column === c.id).map((x) => x.person.id)),
    [columns, list],
  );
  const active = selected || hovered;
  const activeLinks = useMemo(
    () => (active ? all.filter((l) => l.a === active || l.b === active) : []),
    [all, active],
  );
  const related = useMemo(() => new Set(activeLinks.flatMap((l) => [l.a, l.b])), [activeLinks]);
  // For each person linked to the one in focus: the link, shown on their tile.
  const tag = useMemo(() => {
    const m = new Map<string, MapLink>();
    for (const l of activeLinks) m.set(l.a === active ? l.b : l.a, l);
    return m;
  }, [activeLinks, active]);

  // Trace geometry comes from where the tiles actually are, so it stays right at any width, and
  // follows the tiles frame by frame while they move.
  const area = useRef<HTMLDivElement>(null);
  const tiles = useRef(new Map<string, HTMLButtonElement>());
  const [pos, setPos] = useState<Record<string, Box>>({});
  const [wide, setWide] = useState(true);
  const measure = useCallback(() => {
    const el = area.current;
    const box = el?.getBoundingClientRect();
    if (!el || !box) return;
    const next: Record<string, Box> = {};
    tiles.current.forEach((t, id) => {
      const r = t.getBoundingClientRect();
      next[id] = {
        l: r.left - box.left,
        r: r.right - box.left,
        cx: r.left - box.left + r.width / 2,
        cy: r.top - box.top + r.height / 2,
        bottom: r.bottom - box.top,
      };
    });
    setPos(next);
    setWide(el.clientWidth - BOARD_PAD * 2 >= WIDE);
  }, []);
  const raf = useRef(0);
  const follow = useCallback(
    (ms: number) => {
      cancelAnimationFrame(raf.current);
      const end = performance.now() + ms;
      const tick = () => {
        measure();
        if (performance.now() < end) raf.current = requestAnimationFrame(tick);
      };
      raf.current = requestAnimationFrame(tick);
    },
    [measure],
  );
  useLayoutEffect(() => {
    measure();
  }, [measure, list.length, active]);
  useEffect(() => {
    const ro = new ResizeObserver(measure);
    if (area.current) ro.observe(area.current);
    follow(1400);
    const t = setTimeout(() => setBooted(true), 1200);
    return () => {
      ro.disconnect();
      clearTimeout(t);
      cancelAnimationFrame(raf.current);
    };
  }, [measure, follow]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSelected(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const switchLens = (v: Lens) => {
    setLens(v);
    // Everyone travels to their new column; the traces ride along.
    follow(1100);
  };

  // The dot grid lights up under the pointer, in the channels between plates.
  const light = (e: React.PointerEvent) => {
    const el = area.current;
    if (!el || e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
    el.style.setProperty('--lit', '1');
  };

  // Arrow keys move around the board: along a column, or across to the nearest person in the next.
  const navigate = (e: React.KeyboardEvent) => {
    const id = (e.target as HTMLElement).dataset?.person;
    if (!id) return;
    const ci = order.findIndex((col) => col.includes(id));
    const ri = order[ci].indexOf(id);
    const along = wide ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    const across = wide ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    let target: string | undefined;
    if (along.includes(e.key)) target = order[ci][ri + (e.key === along[0] ? -1 : 1)];
    else if (across.includes(e.key)) {
      const step = e.key === across[0] ? -1 : 1;
      for (let c = ci + step; c >= 0 && c < order.length; c += step)
        if (order[c].length) {
          target = order[c][Math.min(ri, order[c].length - 1)];
          break;
        }
    } else return;
    e.preventDefault();
    if (target) tiles.current.get(target)?.focus();
  };

  if (!state.people.length)
    return (
      <div className="card p-8 text-center">
        <h3 className="text-title">Your map starts with one person</h3>
        <p className="mx-auto mt-1 max-w-sm text-ui text-muted">
          Add someone you’ve talked to. As you record chats, events and introductions, they find
          their place here.
        </p>
        <Button asChild variant="secondary" className="mt-4">
          <Link href="/app/connect?add=1">Add someone</Link>
        </Button>
      </div>
    );

  const person = selected ? state.people.find((p) => p.id === selected) : null;
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <section className="card flex flex-col overflow-hidden" aria-label="People map">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
          <Segmented
            label="Arrange people by"
            value={lens}
            onChange={(v) => switchLens(v)}
            options={[
              { value: 'when', label: 'When we last talked' },
              { value: 'how', label: 'How we met' },
            ]}
          />
          <p className="flex items-center gap-1.5 text-small text-muted">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-warn-mark" /> Something open
          </p>
          <AnimatePresence>
            {selected && (
              <motion.button
                type="button"
                onClick={() => setSelected(null)}
                initial={reduce ? false : { opacity: 0, x: 6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 6 }}
                className="ml-auto inline-flex items-center gap-1 text-small font-semibold text-muted hover:text-fg"
              >
                <X size={14} aria-hidden="true" /> Show everyone
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <div
          ref={area}
          onPointerMove={light}
          onPointerLeave={() => area.current?.style.setProperty('--lit', '0')}
          // The board: a dot grid (GRID, literally). Plates sit on it; traces run in the channels.
          className="@container relative isolate flex-1 bg-[color-mix(in_srgb,var(--surface-2)_60%,var(--surface))] p-4"
          style={{
            backgroundImage:
              'radial-gradient(color-mix(in srgb, var(--line-strong) 55%, transparent) 1px, transparent 1.3px)',
            backgroundSize: '16px 16px',
            backgroundPosition: '8px 8px',
          }}
        >
          {/* The lit part of the grid: the same dots in blue, masked to a circle at the pointer.
              It sits under the plates, so it only shows in the channels. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[-1] transition-opacity duration-500"
            style={{
              opacity: 'var(--lit, 0)',
              backgroundImage: 'radial-gradient(var(--accent) 1.6px, transparent 2.1px)',
              backgroundSize: '16px 16px',
              backgroundPosition: '8px 8px',
              maskImage:
                'radial-gradient(190px circle at var(--mx, 50%) var(--my, 50%), #000 0%, transparent 100%)',
              WebkitMaskImage:
                'radial-gradient(190px circle at var(--mx, 50%) var(--my, 50%), #000 0%, transparent 100%)',
            }}
          />

          {/* Traces exist only for the person in focus. They sit above the plates and under the
              tiles. What each one means is written on the linked person's tile. */}
          <svg
            className="pointer-events-none absolute inset-0 z-[1] h-full w-full overflow-visible"
            aria-hidden="true"
          >
            {activeLinks.map((l) => {
              const t = route(pos[l.a], pos[l.b], wide);
              if (!t) return null;
              const st = KIND_STYLE[l.kind];
              const k = `${active}-${l.a}-${l.b}`;
              return (
                <g key={k} opacity={selected ? 1 : 0.55}>
                  <motion.path
                    d={t.d}
                    fill="none"
                    stroke={st.stroke}
                    strokeWidth={st.width + 0.5}
                    strokeDasharray={st.dash}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={reduce ? false : { pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  />
                  {selected && !reduce && (
                    // One signal down each trace when you pick someone. Not a loop.
                    <motion.path
                      d={t.d}
                      fill="none"
                      stroke={st.stroke}
                      strokeWidth={st.width + 3}
                      strokeLinecap="round"
                      initial={{ pathLength: 0.07, pathOffset: 0, opacity: 0 }}
                      animate={{ pathOffset: 0.93, opacity: [0, 0.9, 0.9, 0] }}
                      transition={{ delay: 0.2, duration: 0.75, ease: 'easeInOut' }}
                    />
                  )}
                  {t.ends.map(([x, y], i) => (
                    // Pads where a trace meets a tile.
                    <motion.circle
                      key={i}
                      cx={x}
                      cy={y}
                      fill="var(--surface)"
                      stroke={st.stroke}
                      strokeWidth={1.5}
                      initial={reduce ? false : { r: 0 }}
                      animate={{ r: 3.5 }}
                      transition={{ delay: reduce ? 0 : 0.3, duration: 0.2 }}
                    />
                  ))}
                </g>
              );
            })}
          </svg>

          <AnimatePresence initial={false}>
            {lens === 'when' && (
              // The time lens reads left to right: a ruler from now into the past.
              <motion.div
                key="ruler"
                initial={reduce ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="hidden overflow-hidden @min-[560px]:block"
                aria-hidden="true"
              >
                <div className="mb-3 flex items-center gap-2 text-caption font-medium text-muted">
                  <span className="relative grid h-2 w-2 place-items-center">
                    {!reduce && (
                      <motion.span
                        className="absolute h-2 w-2 rounded-full bg-accent"
                        initial={{ scale: 1, opacity: 0.6 }}
                        animate={{ scale: 3, opacity: 0 }}
                        transition={{ duration: 1.2, delay: 0.3, ease: 'easeOut' }}
                      />
                    )}
                    <span className="h-2 w-2 rounded-full bg-accent" />
                  </span>
                  <span className="text-fg">Now</span>
                  <motion.span
                    className="h-px flex-1 origin-left bg-gradient-to-r from-fg/50 to-line"
                    initial={reduce || booted ? false : { scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
                  />
                  <span>Earlier</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <LayoutGroup id="people-map">
            <div
              onKeyDown={navigate}
              // Columns side by side once the board itself is wide enough (not the window: the
              // side panel can make the board narrow on a laptop); below that each column is a row.
              // No z-index here: plates paint under the traces, tiles above them.
              className="grid grid-cols-1 gap-3 @min-[560px]:grid-cols-[var(--tpl)] @min-[560px]:gap-4"
              // An empty column keeps its place on the axis but gives its width to the full ones.
              style={{
                ['--tpl' as string]: order
                  .map((col) => (col.length ? 'minmax(0,1fr)' : 'minmax(0,0.5fr)'))
                  .join(' '),
              }}
            >
              {columns.map((c, ci) => {
                const here = list.filter((x) => x.column === c.id);
                const holdsSelection = !!selected && here.some((x) => x.person.id === selected);
                return (
                  <motion.div
                    // Keyed by position, so a plate morphs into its counterpart in the other lens.
                    key={ci}
                    layout={!reduce}
                    transition={SPRING}
                    initial={reduce || booted ? false : { opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={cn(
                      // A plate per column.
                      'flex min-w-0 flex-col gap-1.5 rounded-[var(--radius-card)] border p-1.5 transition-colors duration-300',
                      !here.length
                        ? 'border-dashed border-line-strong/70'
                        : holdsSelection
                          ? 'border-accent/45 bg-[color-mix(in_srgb,var(--accent-soft)_55%,var(--surface))]'
                          : 'border-card-line bg-surface',
                    )}
                    style={
                      here.length
                        ? undefined
                        : {
                            // Nothing in this column: hatched, like a keep-out zone on a board.
                            background:
                              'repeating-linear-gradient(135deg, color-mix(in srgb, var(--line) 65%, transparent) 0 1px, transparent 1px 7px), var(--surface)',
                          }
                    }
                  >
                    <motion.div
                      layout={reduce ? false : 'position'}
                      transition={SPRING}
                      className="flex items-baseline justify-between gap-2 px-1.5 pb-0.5 pt-1"
                      title={c.hint}
                    >
                      <motion.p
                        key={c.id}
                        initial={reduce || !booted ? false : { opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="min-w-0 text-small/[1.25] font-semibold"
                      >
                        {c.label}
                      </motion.p>
                      <p
                        // An empty plate says "No one" instead of a 0.
                        hidden={!here.length}
                        className="shrink-0 text-caption font-medium tabular-nums text-faint"
                        aria-label={`${here.length} ${here.length === 1 ? 'person' : 'people'}`}
                      >
                        {here.length}
                      </p>
                    </motion.div>
                    {!here.length && (
                      <p className="px-1.5 pb-1.5 text-caption text-faint">No one</p>
                    )}
                    <div className="flex flex-wrap gap-1.5 @min-[560px]:flex-col @min-[560px]:flex-nowrap">
                      {here.map((x, ri) => {
                        const id = x.person.id;
                        const on = selected === id;
                        const link = tag.get(id);
                        const dim = !!active && !related.has(id) && active !== id;
                        const enter = ci * 0.08 + ri * 0.04;
                        return (
                          <motion.button
                            key={id}
                            layoutId={reduce ? undefined : `pm-${id}`}
                            layout={reduce ? false : 'position'}
                            ref={(el) => {
                              if (el) tiles.current.set(id, el);
                              else tiles.current.delete(id);
                            }}
                            data-person={id}
                            type="button"
                            aria-pressed={on}
                            aria-label={`${x.person.name}. Last talked ${since(x.last, now).toLowerCase()}.${x.open ? ` ${x.open} open.` : ''}${link ? ` ${link.label}.` : ''}`}
                            onClick={() => setSelected(on ? null : id)}
                            onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(id)}
                            onPointerLeave={() => setHovered(null)}
                            onFocus={() => setHovered(id)}
                            onBlur={() => setHovered(null)}
                            initial={reduce || booted ? false : { opacity: 0, y: 10, scale: 0.94 }}
                            animate={{ opacity: dim ? 0.4 : 1, y: 0, scale: 1 }}
                            whileTap={reduce ? undefined : { scale: 0.96 }}
                            transition={{
                              opacity: { duration: 0.2, delay: booted ? 0 : enter },
                              y: { ...SPRING, delay: booted ? 0 : enter },
                              scale: { ...SPRING, delay: booted ? 0 : enter },
                              // A wave: the left-hand columns arrive first.
                              layout: { ...SPRING, delay: ci * 0.035 },
                            }}
                            className={cn(
                              'relative z-[2] flex min-h-11 w-auto items-center gap-2 rounded-[var(--radius-control)] border bg-surface py-1.5 pl-1.5 pr-2 text-left transition-[filter,border-color,background-color,box-shadow] duration-200 @min-[560px]:w-full',
                              on
                                ? 'border-accent bg-accent-soft ring-[3px] ring-accent/15'
                                : link
                                  ? LINKED_EDGE[link.kind]
                                  : 'border-line hover:border-line-strong',
                              dim && 'grayscale',
                            )}
                          >
                            <span className="relative grid shrink-0 place-items-center">
                              <Face name={x.person.name} size={30} />
                              {selected && (on || link) && !reduce && (
                                // The signal leaves the person you picked and lands on each person
                                // linked to them, in that link's colour.
                                <motion.span
                                  key={`ping-${selected}`}
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-0 rounded-full border-2"
                                  style={{
                                    borderColor: on
                                      ? 'var(--accent)'
                                      : KIND_STYLE[link!.kind].stroke,
                                  }}
                                  initial={{ scale: 1, opacity: 0 }}
                                  animate={{ scale: [1, 2.2], opacity: [0.85, 0] }}
                                  transition={{
                                    delay: on ? 0.05 : 0.9,
                                    duration: 0.7,
                                    ease: 'easeOut',
                                  }}
                                />
                              )}
                              {x.open > 0 && (
                                // Something open with them: a badge on the face, not a column.
                                <span
                                  aria-hidden="true"
                                  className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-warn-mark"
                                />
                              )}
                            </span>
                            <span className="min-w-0 flex-1 overflow-hidden">
                              <span className="block truncate text-ui font-semibold leading-tight">
                                {x.person.name.split(' ')[0]}
                              </span>
                              <AnimatePresence initial={false}>
                                {link && (
                                  // How this person is linked to the one in focus, on their tile.
                                  <motion.span
                                    key={link.kind + link.label}
                                    initial={reduce ? false : { opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{ delay: reduce ? 0 : 0.25, duration: 0.22 }}
                                    className="flex items-start gap-1 overflow-hidden text-caption/[1.2] font-medium text-muted"
                                  >
                                    <svg
                                      width="12"
                                      height="4"
                                      className="mt-[7px] shrink-0"
                                      aria-hidden="true"
                                    >
                                      <line
                                        x1="1"
                                        y1="2"
                                        x2="11"
                                        y2="2"
                                        stroke={KIND_STYLE[link.kind].stroke}
                                        strokeWidth="2"
                                        strokeDasharray={
                                          KIND_STYLE[link.kind].dash ? '2 2' : undefined
                                        }
                                        strokeLinecap="round"
                                      />
                                    </svg>
                                    <span className="min-w-0 pt-0.5">{tagText(link)}</span>
                                  </motion.span>
                                )}
                              </AnimatePresence>
                            </span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </LayoutGroup>
        </div>
      </section>

      <aside className="card p-5 xl:sticky xl:top-6 xl:self-start" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={person?.id || 'how'}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            {person ? (
              <PersonDetail id={person.id} now={now} all={all} onSelect={(id) => setSelected(id)} />
            ) : (
              <HowToRead lens={lens} people={state.people.length} links={all.length} />
            )}
          </motion.div>
        </AnimatePresence>
      </aside>
    </div>
  );
}

function HowToRead({ lens, people, links: n }: { lens: Lens; people: number; links: number }) {
  return (
    <div>
      <h2 className="text-title">How to read this</h2>
      <ul className="mt-3 flex flex-col gap-3 text-ui leading-snug">
        <li>
          <span className="font-semibold">Columns</span>{' '}
          {lens === 'when'
            ? 'are when you last talked, from what you’ve recorded. Most recent at the top of each.'
            : 'are how you met: an introduction, together with others, through someone, or directly.'}
        </li>
        <li>
          <span className="font-semibold">Pick a person</span> to see who they’re linked to on your
          map, and why. Everyone else steps back. Arrow keys move around the map.
        </li>
        <li className="flex flex-col gap-1.5">
          <span className="font-semibold">Lines mean only three things:</span>
          {(['intro', 'event', 'through'] as const).map((k) => (
            <span key={k} className="flex items-center gap-2 text-small text-muted">
              <svg width="28" height="6" aria-hidden="true">
                <line
                  x1="1"
                  y1="3"
                  x2="27"
                  y2="3"
                  stroke={KIND_STYLE[k].stroke}
                  strokeWidth={KIND_STYLE[k].width}
                  strokeDasharray={KIND_STYLE[k].dash}
                  strokeLinecap="round"
                />
              </svg>
              {KIND_STYLE[k].name}
            </span>
          ))}
        </li>
      </ul>
      <p className="mt-4 border-t border-line pt-3 text-small text-muted">
        {people} people · {n} recorded {n === 1 ? 'link' : 'links'}. The map doesn’t show how close
        you are or how much someone matters. GRID only knows what you’ve recorded.
      </p>
    </div>
  );
}

function PersonDetail({
  id,
  now,
  all,
  onSelect,
}: {
  id: string;
  now: number;
  all: MapLink[];
  onSelect: (id: string) => void;
}) {
  const { state } = useWorkspace();
  const p = state.people.find((x) => x.id === id)!;
  const first = p.name.split(' ')[0];
  const mine = all.filter((l) => l.a === id || l.b === id);
  const open = openWith(state, id, now);
  const talks = conversations(state, id);
  const idea = introIdeas(state, 10).find((i) => i.a.id === id || i.b.id === id);
  const name = (pid: string) => state.people.find((x) => x.id === pid)?.name || 'Someone';
  const last = cells(state, 'when', now).find((c) => c.person.id === id)?.last ?? null;
  return (
    <div>
      <div className="flex items-center gap-3">
        <Face name={p.name} size={44} />
        <div className="min-w-0">
          <h2 className="truncate text-title">{p.name}</h2>
          <p className="truncate text-small text-muted">
            {[p.role, p.company].filter(Boolean).join(' at ') || 'No role recorded'}
          </p>
        </div>
      </div>

      {/* Facts, from your records. */}
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-ui">
        <dt className="text-muted">Last talked</dt>
        <dd>{since(last, now)}</dd>
        <dt className="text-muted">Conversations</dt>
        <dd>{talks}</dd>
        {p.met && (
          <>
            <dt className="text-muted">How you met</dt>
            <dd>{p.met}</dd>
          </>
        )}
      </dl>

      <h3 className="mt-5 text-small text-muted">Linked on your map</h3>
      {mine.length ? (
        <ul className="mt-2 flex flex-col gap-2.5">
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
                    stroke={KIND_STYLE[l.kind].stroke}
                    strokeWidth={KIND_STYLE[l.kind].width}
                    strokeDasharray={KIND_STYLE[l.kind].dash}
                    strokeLinecap="round"
                  />
                </svg>
                <span className="min-w-0 text-ui leading-snug">
                  <button
                    type="button"
                    className="font-semibold hover:text-accent"
                    onClick={() => onSelect(other)}
                  >
                    {name(other)}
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
          No recorded links to anyone else yet. Introductions and events you log will show here.
        </p>
      )}

      {open.length > 0 && (
        <>
          <h3 className="mt-5 flex items-center gap-1.5 text-small text-muted">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-warn-mark" /> Open with{' '}
            {first}
          </h3>
          <ul className="mt-2 flex flex-col gap-1.5">
            {open.map((o) => (
              <li key={o.label}>
                <Link
                  href={o.href}
                  className="group flex items-start gap-1.5 text-ui leading-snug hover:text-accent"
                >
                  <span className="min-w-0 flex-1">{o.label}</span>
                  <ArrowUpRight
                    size={13}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-muted"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {idea && (
        <div className="mt-5 border-l-2 border-accent/50 pl-3">
          <p className="flex items-center gap-1.5 text-caption font-semibold text-accent-strong dark:text-accent">
            <Sparkles size={12} aria-hidden="true" /> GRID suggestion, not a record
          </p>
          <p className="mt-0.5 text-ui leading-snug">
            You could introduce {first} to {(idea.a.id === id ? idea.b : idea.a).name.split(' ')[0]}
            .
          </p>
          <p className="text-small text-muted">{idea.reason}</p>
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
        <Button asChild size="sm" variant="secondary">
          <Link href={`/app/people/${id}`}>Open {first}’s page</Link>
        </Button>
        {!open.some((o) => o.label.startsWith('Chat planned')) && (
          <Button asChild size="sm" variant="ghost">
            <Link href={`/app/chats/new?person=${id}`}>
              <CalendarClock size={14} aria-hidden="true" /> Plan a chat
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}

/** Home's version: the same columns, as rows of faces. No lines; it links to the full map. */
export function PeopleMapSummary() {
  const { state } = useWorkspace();
  const [now] = useState(() => Date.now());
  const list = useMemo(() => cells(state, 'when', now), [state, now]);
  return (
    <ul className="flex flex-col gap-2.5">
      {WHEN_COLUMNS.map((c) => {
        const here = list.filter((x) => x.column === c.id);
        return (
          <li key={c.id} className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-3">
            <span className="text-small text-muted" title={c.hint}>
              {c.label}
            </span>
            {here.length ? (
              <span className="flex flex-wrap gap-1">
                {here.map((x) => (
                  <Link
                    key={x.person.id}
                    href={`/app/connect?view=map&person=${x.person.id}`}
                    className="relative rounded-full focus-visible:ring-2"
                    title={`${x.person.name} · ${since(x.last, now)}`}
                    aria-label={`${x.person.name}, last talked ${since(x.last, now).toLowerCase()}`}
                  >
                    <Face name={x.person.name} size={28} />
                    {x.open > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-warn-mark"
                      />
                    )}
                  </Link>
                ))}
              </span>
            ) : (
              <span className="text-small text-faint">No one</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
