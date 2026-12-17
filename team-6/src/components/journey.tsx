'use client';
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { Face, Segmented } from './ui/kit';
import { cn, DAY, EASE_OUT } from '@/lib/utils';
import { CHAT_KIND_LABEL, type Chat, type ActionItem } from '@/lib/types';

type Zoom = 'week' | 'month';
const PX: Record<Zoom, number> = { week: 44, month: 16 };
const SPAN: Record<Zoom, number> = { week: 3, month: 9 };
const HEAD = 64;
const ROW = 40;
const GROUP = 36;
const LEFT = 220;

type GroupId = 'upcoming' | 'followup' | 'waiting' | 'closed';
type Item = {
  id: string;
  group: GroupId;
  title: string;
  from: number;
  to: number;
  personId: string;
  href: string;
  meta: string;
};
const GROUPS: { id: GroupId; label: string; stroke: string; fill: string; text: string }[] = [
  {
    id: 'upcoming',
    label: 'Upcoming',
    stroke: 'bg-accent',
    fill: 'bg-accent-soft',
    text: 'text-accent-strong dark:text-accent',
  },
  {
    id: 'followup',
    label: 'Follow up',
    stroke: 'bg-warn-mark',
    fill: 'bg-[#fdf7e3] dark:bg-[#352d18]',
    text: 'text-[#6e5200]',
  },
  {
    id: 'waiting',
    label: 'Waiting on them',
    stroke: 'bg-[#6a5cff]',
    fill: 'bg-[#efeafb] dark:bg-[#241f3f]',
    text: 'text-[#5f3f8f] dark:text-[#c2aee0]',
  },
  {
    id: 'closed',
    label: 'Closed',
    stroke: 'bg-success',
    fill: 'bg-[#edfaf2] dark:bg-[#1a3326]',
    text: 'text-[#1b6b3f] dark:text-[#8fdcac]',
  },
];

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/**
 * The roadmap: every conversation and open step as a bar on a timeline, grouped by what it needs
 * from you. Upcoming chats, follow-ups you owe, things you are waiting on, and closed loops.
 */
export function Journey({ compact = false }: { compact?: boolean }) {
  const { state } = useWorkspace();
  const router = useRouter();
  const reduce = useReducedMotion();
  const [now] = useState(() => Date.now());
  const [zoom, setZoom] = useState<Zoom>('week');
  const [hover, setHover] = useState<{ item: Item; x: number; y: number } | null>(null);
  const today = startOfDay(now);
  const start = today - SPAN[zoom] * 7 * DAY;
  const end = today + (SPAN[zoom] + 1) * 7 * DAY;
  const px = PX[zoom];
  const x = (t: number) => ((t - start) / DAY) * px;
  const width = x(end);
  const person = (id: string) => state.people.find((p) => p.id === id);

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    state.chats.forEach((c: Chat) => {
      if (!c.scheduled_at) return;
      const at = startOfDay(new Date(c.scheduled_at).getTime());
      const planned = Math.max(startOfDay(new Date(c.created_at).getTime()), at - 4 * DAY);
      const p = person(c.person_id);
      const title = c.goal || `${CHAT_KIND_LABEL[c.kind || 'coffee']} with ${p?.name || 'someone'}`;
      if (c.status !== 'debriefed')
        out.push({
          id: c.id,
          group: 'upcoming',
          title,
          from: Math.min(planned, at - DAY),
          to: at + DAY,
          personId: c.person_id,
          href: `/app/chats/${c.id}`,
          meta: `Chat ${new Date(at).toLocaleDateString('en', { month: 'short', day: 'numeric' })}`,
        });
      else if (!c.follow_up_sent)
        out.push({
          id: c.id,
          group: 'followup',
          title: `Thank ${p ? p.name.split(' ')[0] : 'them'} · ${title}`,
          from: at,
          to: at + 7 * DAY,
          personId: c.person_id,
          href: `/app/chats/${c.id}?tab=follow-up`,
          meta: 'Draft ready to review',
        });
      else
        out.push({
          id: c.id,
          group: 'closed',
          title,
          from: planned,
          to: at + 2 * DAY,
          personId: c.person_id,
          href: `/app/chats/${c.id}`,
          meta: 'Followed up',
        });
    });
    state.action_items.forEach((a: ActionItem) => {
      if (a.done || a.owner !== 'them') return;
      const chat = state.chats.find((c) => c.id === a.chat_id);
      const from = startOfDay(
        new Date(chat?.debriefed_at || chat?.scheduled_at || chat?.created_at || now).getTime(),
      );
      const to = a.due_at ? startOfDay(new Date(a.due_at).getTime()) + DAY : from + 10 * DAY;
      out.push({
        id: a.id,
        group: 'waiting',
        title: a.text,
        from,
        to: Math.max(to, from + 2 * DAY),
        personId: a.person_id,
        href: `/app/people/${a.person_id}`,
        meta: a.due_hint ? `Due ${a.due_hint}` : 'No date agreed',
      });
    });
    return out.sort((p, q) => p.from - q.from);
  }, [state, now]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(
    () =>
      GROUPS.map((g) => ({
        ...g,
        items: items.filter((i) => i.group === g.id).slice(0, compact ? 3 : undefined),
      })).filter((g) => g.items.length && !(compact && g.id === 'closed')),
    [items, compact],
  );
  // Vertical layout: group header row, then one row per item.
  const layout = useMemo(() => {
    const out: ((typeof groups)[number] & { top: number; span: { from: number; to: number } })[] =
      [];
    groups.reduce((y, g) => {
      out.push({
        ...g,
        top: y,
        span: {
          from: Math.min(...g.items.map((i) => i.from)),
          to: Math.max(...g.items.map((i) => i.to)),
        },
      });
      return y + GROUP + g.items.length * ROW + 8;
    }, HEAD);
    return out;
  }, [groups]);
  const height = layout.length
    ? layout[layout.length - 1].top + GROUP + layout[layout.length - 1].items.length * ROW + 20
    : HEAD + 80;

  const days = useMemo(() => {
    const out: number[] = [];
    for (let t = start; t < end; t += DAY) out.push(t);
    return out;
  }, [start, end]);
  const weeks = useMemo(() => {
    const out: { label: string; x: number; w: number; now: boolean }[] = [];
    for (let t = start; t < end; t += 7 * DAY) {
      const a = new Date(t),
        b = new Date(t + 6 * DAY);
      out.push({
        label: `${a.getDate()} ${a.toLocaleDateString('en', { month: 'short' })} – ${b.getDate()} ${b.toLocaleDateString('en', { month: 'short' })}`,
        x: x(t),
        w: 7 * px,
        now: today >= t && today < t + 7 * DAY,
      });
    }
    return out;
  }, [start, end, px, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollLeft = Math.max(0, x(today) - el.clientWidth / 2.6);
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  const drag = useRef<{ sx: number; sl: number; moved: boolean } | null>(null);
  const [panning, setPanning] = useState(false);
  const down = (e: RPointerEvent) => {
    if (e.button !== 0) return;
    drag.current = { sx: e.clientX, sl: scroller.current!.scrollLeft, moved: false };
    setPanning(true);
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    if (Math.abs(dx) > 3) d.moved = true;
    scroller.current!.scrollLeft = d.sl - dx;
  };
  const up = () => {
    drag.current = null;
    setPanning(false);
  };
  const shift = (w: number) =>
    scroller.current?.scrollBy({ left: w * 7 * px, behavior: reduce ? 'auto' : 'smooth' });
  const toToday = () =>
    scroller.current?.scrollTo({
      left: Math.max(0, x(today) - scroller.current.clientWidth / 2.6),
      behavior: reduce ? 'auto' : 'smooth',
    });

  if (!items.length)
    return (
      <div className="card p-8 text-center text-body text-muted">
        Your roadmap starts with the first chat you plan.
        <div className="mt-4">
          <Button asChild>
            <Link href="/app/chats/new">Plan a chat</Link>
          </Button>
        </div>
      </div>
    );

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2.5">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label="Earlier" onClick={() => shift(-2)}>
            <ChevronLeft size={16} />
          </Button>
          <Button variant="secondary" size="sm" onClick={toToday}>
            Today
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Later" onClick={() => shift(2)}>
            <ChevronRight size={16} />
          </Button>
        </div>
        {compact ? (
          <span className="text-small text-muted">Drag to move through time</span>
        ) : (
          <Segmented
            label="Zoom"
            value={zoom}
            onChange={(v) => setZoom(v as Zoom)}
            options={[
              { value: 'week', label: 'Weeks' },
              { value: 'month', label: 'Months' },
            ]}
          />
        )}
      </div>
      <div className="grid" style={{ gridTemplateColumns: `${LEFT}px 1fr` }}>
        {/* Left: groups and names */}
        <div className="relative border-r border-line" style={{ height }}>
          <div
            className="flex items-end border-b border-line px-4 pb-2 text-small font-semibold"
            style={{ height: HEAD }}
          >
            Name
          </div>
          {layout.map((g) => (
            <div key={g.id} className="absolute left-0 right-0" style={{ top: g.top }}>
              <span
                className={cn('absolute bottom-0 left-0 top-2 w-[3px] rounded-r', g.stroke)}
                aria-hidden="true"
              />
              <div className="flex items-center gap-2 px-4" style={{ height: GROUP }}>
                <span className={cn('text-small font-semibold', g.text)}>{g.label}</span>
                <span className="rounded-full bg-surface-2 px-1.5 text-caption font-semibold text-muted">
                  {g.items.length}
                </span>
              </div>
              {g.items.map((it) => {
                const p = person(it.personId);
                return (
                  <Link
                    key={it.id}
                    href={it.href}
                    className="flex items-center gap-2.5 px-4 pl-6 text-small hover:bg-surface-2"
                    style={{ height: ROW }}
                  >
                    <Face name={p?.name || '?'} size={22} />
                    <span className="truncate">{p?.name || 'Someone'}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
        {/* Right: timeline */}
        <div
          ref={scroller}
          className={cn(
            'no-scrollbar relative overflow-x-auto select-none',
            panning ? 'cursor-grabbing' : 'cursor-grab',
          )}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={() => setHover(null)}
        >
          <div className="relative" style={{ width, height }}>
            <div
              className="sticky top-0 z-10 border-b border-line bg-card/95 backdrop-blur"
              style={{ height: HEAD }}
            >
              {weeks.map((w) => (
                <span
                  key={w.x}
                  className={cn(
                    'absolute top-2.5 truncate text-small',
                    w.now ? 'font-semibold text-fg' : 'text-muted',
                  )}
                  style={{ left: w.x + 8, width: w.w - 16 }}
                >
                  {w.label}
                </span>
              ))}
              {days.map((t) => {
                const d = new Date(t);
                if (zoom === 'month' && d.getDay() !== 1) return null;
                const isToday = t === today;
                return (
                  <span
                    key={t}
                    className={cn(
                      'absolute bottom-2 text-center text-small tabular-nums',
                      isToday ? 'opacity-0' : 'text-muted',
                    )}
                    style={{ left: x(t), width: px }}
                  >
                    {d.getDate()}
                  </span>
                );
              })}
            </div>
            {days.map((t) => {
              const d = new Date(t).getDay();
              return (
                <span
                  key={t}
                  aria-hidden="true"
                  className={cn(
                    'absolute bottom-0 border-l',
                    d === 1 ? 'border-line' : 'border-line/50',
                    (d === 0 || d === 6) && zoom === 'week' && 'bg-surface-2/50',
                  )}
                  style={{ left: x(t), width: px, top: HEAD }}
                />
              );
            })}
            {/* Today */}
            <span
              aria-hidden="true"
              className="absolute bottom-0 z-[5] w-0.5 bg-[#6a5cff]"
              style={{ left: x(today) + px / 2, top: HEAD }}
            />
            <span
              aria-hidden="true"
              className="absolute z-20 -translate-x-1/2 whitespace-nowrap rounded-[8px] bg-[#6a5cff] px-2 py-0.5 text-caption font-semibold text-white"
              style={{ left: x(today) + px / 2, top: HEAD - 26 }}
            >
              Today
            </span>
            {/* Groups */}
            {layout.map((g) => (
              <div key={g.id} className="absolute left-0 right-0" style={{ top: g.top }}>
                <motion.span
                  aria-hidden="true"
                  className={cn('absolute h-[3px] rounded-full', g.stroke)}
                  style={{ top: GROUP / 2 - 1, left: x(g.span.from) + 4 }}
                  initial={{ width: 0 }}
                  animate={{ width: Math.max(px, x(g.span.to) - x(g.span.from) - 8) }}
                  transition={reduce ? { duration: 0 } : { duration: 0.7, ease: EASE_OUT }}
                />
                {g.items.map((it, i) => {
                  const left = x(it.from) + 4;
                  const w = Math.max(px * 2, x(it.to) - x(it.from)) - 8;
                  return (
                    <motion.button
                      key={it.id}
                      type="button"
                      initial={reduce ? false : { opacity: 0, scaleX: 0.7 }}
                      animate={{ opacity: 1, scaleX: 1 }}
                      transition={{ duration: 0.45, delay: i * 0.04, ease: EASE_OUT }}
                      style={{ left, width: w, top: GROUP + i * ROW + 6, transformOrigin: 'left' }}
                      onPointerEnter={() =>
                        setHover({
                          item: it,
                          x: left + Math.min(w / 2, 160),
                          y: g.top + GROUP + i * ROW,
                        })
                      }
                      onClick={() => !drag.current?.moved && router.push(it.href)}
                      aria-label={`${it.title}. ${it.meta}. Open.`}
                      className={cn(
                        'absolute z-[1] flex h-7 items-center overflow-hidden rounded-full px-3 text-left text-small font-semibold transition-[filter,transform] hover:-translate-y-px hover:brightness-95',
                        g.fill,
                        g.text,
                      )}
                    >
                      <span className="truncate">{it.title}</span>
                    </motion.button>
                  );
                })}
              </div>
            ))}
            <AnimatePresence>
              {hover && (
                <motion.div
                  key={hover.item.id}
                  initial={reduce ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, transition: { duration: 0.1 } }}
                  transition={{ duration: 0.18 }}
                  className="card pointer-events-none absolute z-20 w-[260px] p-3.5 text-small shadow-float"
                  style={{
                    left: Math.min(Math.max(hover.x, 140), width - 140),
                    top: hover.y + ROW + 4,
                    transform: 'translateX(-50%)',
                  }}
                >
                  <p className="text-ui font-semibold leading-snug">{hover.item.title}</p>
                  <p className="mt-1 text-muted">
                    {new Date(hover.item.from).toLocaleDateString('en', {
                      month: 'short',
                      day: 'numeric',
                    })}{' '}
                    –{' '}
                    {new Date(hover.item.to - DAY).toLocaleDateString('en', {
                      month: 'short',
                      day: 'numeric',
                    })}{' '}
                    · {hover.item.meta}
                  </p>
                  <div className="mt-2.5 flex items-center gap-2 border-t border-line pt-2.5">
                    <Face name={person(hover.item.personId)?.name || '?'} size={22} />
                    <span className="font-medium">{person(hover.item.personId)?.name}</span>
                    <span
                      className={cn(
                        'ml-auto rounded-full px-2 py-0.5 text-caption font-semibold',
                        GROUPS.find((g) => g.id === hover.item.group)!.fill,
                        GROUPS.find((g) => g.id === hover.item.group)!.text,
                      )}
                    >
                      {GROUPS.find((g) => g.id === hover.item.group)!.label}
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
