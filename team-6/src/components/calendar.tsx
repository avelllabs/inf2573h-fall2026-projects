'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Mic, Plus } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { Face, Status } from './ui/kit';
import { cn, EASE_OUT } from '@/lib/utils';
import { CHAT_KIND_LABEL, type ActionItem, type Chat, type Moment } from '@/lib/types';

type Entry =
  | { kind: 'chat'; at: Date; chat: Chat }
  | { kind: 'due'; at: Date; item: ActionItem }
  | { kind: 'moment'; at: Date; moment: Moment };

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const sameDay = (a: Date, b: Date) => dayKey(a) === dayKey(b);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * Month view of everything with a date: scheduled chats, follow-ups that are due, and moments you
 * recorded. Pick a day to see what is on it. `compact` fits the Home column.
 */
export function Calendar({ compact = false }: { compact?: boolean }) {
  const { state } = useWorkspace();
  const reduce = useReducedMotion();
  const [today] = useState(() => new Date());
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [picked, setPicked] = useState<Date>(today);
  const entries = useMemo<Entry[]>(() => {
    const list: Entry[] = [];
    state.chats.forEach((c) => {
      if (c.scheduled_at) list.push({ kind: 'chat', at: new Date(c.scheduled_at), chat: c });
    });
    state.action_items.forEach((a) => {
      if (a.due_at && !a.done) list.push({ kind: 'due', at: new Date(a.due_at), item: a });
    });
    (state.moments || []).forEach((m) => {
      list.push({ kind: 'moment', at: new Date(m.happened_at), moment: m });
    });
    return list.sort((a, b) => a.at.getTime() - b.at.getTime());
  }, [state]);
  const byDay = useMemo(() => {
    const m = new Map<string, Entry[]>();
    entries.forEach((e) => m.set(dayKey(e.at), [...(m.get(dayKey(e.at)) || []), e]));
    return m;
  }, [entries]);
  // Monday-first grid with leading blanks.
  const cells = useMemo(() => {
    const first = new Date(month);
    const lead = (first.getDay() + 6) % 7;
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const out: (Date | null)[] = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= days; d++) out.push(new Date(month.getFullYear(), month.getMonth(), d));
    while (out.length % 7) out.push(null);
    return out;
  }, [month]);
  const title = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(month);
  const onDay = byDay.get(dayKey(picked)) || [];
  const person = (id: string) => state.people.find((p) => p.id === id);
  const shift = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
  return (
    <div className={cn('card', compact ? 'p-4' : 'p-5')}>
      <div className="flex items-center justify-between gap-3">
        <h3 className={cn('font-display font-semibold', compact ? 'text-body' : 'text-title')}>
          {title}
        </h3>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Previous month"
            onClick={() => shift(-1)}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => shift(1)}>
            <ChevronRight size={16} aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-7 text-center" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w} className="text-caption font-semibold text-faint">
            {compact ? w[0] : w}
          </span>
        ))}
      </div>
      <div
        role="group"
        aria-label={`${title}. Days with a dot have something planned.`}
        className="mt-1 grid grid-cols-7 gap-y-1 text-center"
      >
        {cells.map((d, i) => {
          if (!d) return <span key={`b${i}`} aria-hidden="true" />;
          const items = byDay.get(dayKey(d)) || [];
          const isToday = sameDay(d, today);
          const on = sameDay(d, picked);
          const past = d.getTime() < today.getTime() && !isToday;
          return (
            <button
              key={dayKey(d)}
              type="button"
              aria-pressed={on}
              aria-label={`${d.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })}${items.length ? `, ${items.length} planned` : ''}`}
              onClick={() => setPicked(d)}
              className={cn(
                'relative mx-auto flex flex-col items-center justify-center rounded-full text-small tabular-nums transition-colors',
                compact ? 'h-8 w-8' : 'h-10 w-10',
                on
                  ? 'bg-fg text-bg'
                  : isToday
                    ? 'bg-accent-soft font-semibold text-accent-strong'
                    : past
                      ? 'text-faint hover:bg-surface-2'
                      : 'hover:bg-surface-2',
              )}
            >
              {d.getDate()}
              {items.length > 0 && (
                <span className="absolute bottom-1 flex gap-0.5" aria-hidden="true">
                  {items.slice(0, 3).map((e, j) => (
                    <span
                      key={j}
                      className={cn(
                        'h-1 w-1 rounded-full',
                        on
                          ? 'bg-bg'
                          : e.kind === 'chat'
                            ? 'bg-accent'
                            : e.kind === 'due'
                              ? 'bg-warn-mark'
                              : 'bg-success',
                      )}
                    />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" /> Chats
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-warn-mark" aria-hidden="true" /> Follow-ups
          due
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" /> Moments
        </span>
      </div>
      <div className="mt-4 border-t border-line pt-3" aria-live="polite">
        <div className="flex items-center justify-between gap-3">
          <p className="text-small font-semibold">
            {sameDay(picked, today)
              ? 'Today'
              : picked.toLocaleDateString('en', {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                })}
          </p>
          <Button size="sm" variant="ghost" asChild>
            <Link href="/app/chats/new">
              <Plus size={13} aria-hidden="true" /> Plan
            </Link>
          </Button>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.ul
            key={dayKey(picked)}
            initial={reduce ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.25, ease: EASE_OUT }}
            className="mt-2 flex flex-col gap-2"
          >
            {onDay.length === 0 && (
              <li className="text-small text-muted">Nothing planned. A good day to reach out.</li>
            )}
            {onDay.slice(0, compact ? 3 : 12).map((e, i) => {
              if (e.kind === 'chat') {
                const p = person(e.chat.person_id);
                return (
                  <li key={i}>
                    <Link
                      href={`/app/chats/${e.chat.id}`}
                      className="flex items-center gap-2.5 rounded-field px-2 py-1.5 hover:bg-surface-2"
                    >
                      <Face name={p?.name || '?'} size={28} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-ui font-semibold">{p?.name}</span>
                        <span className="block truncate text-caption text-muted">
                          {e.at.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })} ·{' '}
                          {CHAT_KIND_LABEL[e.chat.kind || 'coffee']}
                        </span>
                      </span>
                      {e.chat.status === 'debriefed' ? (
                        <Status tone="good">Debriefed</Status>
                      ) : (
                        <Mic size={13} className="text-muted" aria-hidden="true" />
                      )}
                    </Link>
                  </li>
                );
              }
              if (e.kind === 'due') {
                const p = person(e.item.person_id);
                return (
                  <li key={i} className="flex items-center gap-2.5 px-2 py-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full bg-warn-mark"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate text-ui">{e.item.text}</span>
                    {p && <span className="text-caption text-muted">{p.name.split(' ')[0]}</span>}
                  </li>
                );
              }
              return (
                <li key={i} className="flex items-center gap-2.5 px-2 py-1.5">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-success" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-ui">{e.moment.title}</span>
                </li>
              );
            })}
            {compact && onDay.length > 3 && (
              <li>
                <Link
                  href="/app/engage"
                  className="text-small font-semibold text-accent transition-colors hover:text-accent-strong"
                >
                  {onDay.length - 3} more in Conversations
                </Link>
              </li>
            )}
          </motion.ul>
        </AnimatePresence>
      </div>
    </div>
  );
}
