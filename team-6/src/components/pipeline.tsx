'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { EmptyArt } from './empty-art';
import { ArrowUpRight, CalendarClock, Mic, PenLine, Send } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { Face } from './ui/kit';
import { cn, DAY, EASE_OUT } from '@/lib/utils';
import { CHAT_KIND_LABEL, type ActionItem } from '@/lib/types';

type Lane = 'notes' | 'upcoming' | 'followup' | 'progress' | 'waiting';
const LANES: { id: Lane; label: string; dot: string; text: string; hint: string }[] = [
  {
    id: 'notes',
    label: 'Needs notes',
    dot: 'bg-fg',
    text: 'text-fg',
    hint: 'Chats that happened, nothing captured yet',
  },
  {
    id: 'upcoming',
    label: 'Upcoming',
    dot: 'bg-accent',
    text: 'text-accent',
    hint: 'Chats on the calendar',
  },
  {
    id: 'followup',
    label: 'Follow up',
    dot: 'bg-warn-mark',
    text: 'text-[#8a5a00]',
    hint: 'Thank-yous waiting on you',
  },
  {
    id: 'progress',
    label: 'In progress',
    dot: 'bg-[#6a5cff]',
    text: 'text-[#5f3f8f] dark:text-[#c2aee0]',
    hint: 'Things you said you would do',
  },
  {
    id: 'waiting',
    label: 'Waiting on a reply',
    dot: 'bg-[#1f8a5b]',
    text: 'text-[#1b6b3f] dark:text-[#8fdcac]',
    hint: 'Things they said they would do',
  },
];

type Row = {
  id: string;
  lane: Lane;
  title: string;
  personId: string;
  when: string;
  href?: string;
  action?: { label: string; href: string; icon?: 'mic' | 'send' | 'pen' };
  item?: ActionItem;
};

/**
 * Everything in motion, as one colour-coded list: chats coming up, follow-ups you owe, steps you
 * are working on, and steps you are waiting on. Tick a step to close it.
 */
export function Pipeline() {
  const { state, command } = useWorkspace();
  const reduce = useReducedMotion();
  const [now] = useState(() => Date.now());
  const person = (id: string) => state.people.find((p) => p.id === id);
  const first = (id: string) => person(id)?.name.split(' ')[0] || 'them';
  const fmt = (iso: string) => {
    const days = Math.round((new Date(iso).getTime() - now) / DAY);
    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    if (days < 0) return `${-days}d ago`;
    return new Date(iso).toLocaleDateString('en', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  };
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    state.chats.forEach((c) => {
      const at = c.scheduled_at ? new Date(c.scheduled_at).getTime() : null;
      // A chat whose time has passed without notes is the moment capture matters most; it must not
      // keep saying "Rehearse" or quietly drop off the list.
      if (c.status !== 'debriefed' && at !== null && at < now - 2 * 3600000)
        out.push({
          id: c.id,
          lane: 'notes',
          title: c.goal || `${CHAT_KIND_LABEL[c.kind || 'coffee']} with ${first(c.person_id)}`,
          personId: c.person_id,
          when: fmt(c.scheduled_at!),
          href: `/app/chats/${c.id}?tab=debrief`,
          action: { label: 'Add notes', href: `/app/chats/${c.id}?tab=debrief`, icon: 'pen' },
        });
      // Planned chats count as upcoming even before they have a date.
      else if (c.status !== 'debriefed')
        out.push({
          id: c.id,
          lane: 'upcoming',
          title: c.goal || `${CHAT_KIND_LABEL[c.kind || 'coffee']} with ${first(c.person_id)}`,
          personId: c.person_id,
          when: c.scheduled_at ? fmt(c.scheduled_at) : 'No date yet',
          href: `/app/chats/${c.id}`,
          action: { label: 'Rehearse', href: `/app/chats/${c.id}?tab=practice`, icon: 'mic' },
        });
      else if (c.status === 'debriefed' && !c.follow_up_sent)
        out.push({
          id: c.id,
          lane: 'followup',
          title: `Thank ${first(c.person_id)} for the chat`,
          personId: c.person_id,
          when: c.debriefed_at ? fmt(c.debriefed_at) : '',
          href: `/app/chats/${c.id}?tab=follow-up`,
          action: {
            label: 'Write your follow-up',
            href: `/app/chats/${c.id}?tab=follow-up`,
            icon: 'send',
          },
        });
    });
    state.action_items.forEach((a) => {
      if (a.done) return;
      out.push({
        id: a.id,
        lane: a.owner === 'me' ? 'progress' : 'waiting',
        title: a.text,
        personId: a.person_id,
        when: a.due_at ? fmt(a.due_at) : a.due_hint || '',
        href: `/app/people/${a.person_id}`,
        item: a,
      });
    });
    return out;
  }, [state, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const lanes = LANES.map((l) => ({ ...l, rows: rows.filter((r) => r.lane === l.id) })).filter(
    (l) => l.rows.length,
  );
  const toggle = (a: ActionItem) =>
    command({ action: 'action', payload: { id: a.id, done: !a.done } });
  if (!lanes.length)
    return (
      <div className="card flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
        <EmptyArt scene="calendar" />
        <div className="min-w-0 flex-1">
          <h3 className="text-title">Nothing in motion yet</h3>
          <p className="mt-1 text-ui text-muted">
            Chats you plan, follow-ups you owe and the steps you said you would take all gather
            here.
          </p>
        </div>
        <Button variant="secondary" asChild>
          <Link href="/app/chats/new" data-tour="plan-chat">
            <CalendarClock size={15} /> Plan a chat
          </Link>
        </Button>
      </div>
    );
  return (
    <div className="card">
      {lanes.map((l, li) => (
        <section
          key={l.id}
          aria-labelledby={`lane-${l.id}`}
          className={cn('px-5 py-4', li > 0 && 'border-t border-line')}
        >
          <div className="mb-2 flex items-center gap-2">
            <span className={cn('h-2.5 w-2.5 rounded-full', l.dot)} aria-hidden="true" />
            <h3 id={`lane-${l.id}`} className={cn('text-ui', l.text)}>
              {l.label}
            </h3>
            <span className="rounded-full bg-surface-2 px-1.5 text-caption font-semibold text-muted">
              {l.rows.length}
            </span>
            <span className="ml-auto hidden text-caption text-faint sm:inline">{l.hint}</span>
          </div>
          <ul className="flex flex-col">
            {l.rows.map((r, i) => (
              <motion.li
                key={r.id}
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: li * 0.05 + i * 0.03, ease: EASE_OUT }}
                className="group flex items-center gap-3 rounded-field px-2 py-2 -mx-2 hover:bg-surface-2"
              >
                {r.item ? (
                  <input
                    type="checkbox"
                    className="h-[18px] w-[18px] shrink-0 cursor-pointer rounded-[5px] border-line-strong accent-accent"
                    aria-label={`Mark “${r.title}” done`}
                    checked={false}
                    onChange={() => void toggle(r.item!)}
                  />
                ) : (
                  <Face name={person(r.personId)?.name || '?'} size={26} />
                )}
                <div className="min-w-0 flex-1">
                  <Link
                    href={r.href || '#'}
                    className="line-clamp-2 text-ui font-medium leading-snug transition-colors hover:text-accent sm:line-clamp-1"
                  >
                    {r.title}
                  </Link>
                  <p className="truncate text-caption text-muted">
                    {person(r.personId)?.name}
                    {r.when ? ` · ${r.when}` : ''}
                  </p>
                </div>
                {r.action ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className={cn(
                      'h-9 w-9 shrink-0 px-0 sm:w-auto sm:px-4',
                      r.lane !== 'notes' &&
                        'border-transparent bg-transparent text-muted hover:text-fg sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:focus-visible:opacity-100',
                    )}
                    asChild
                  >
                    <Link href={r.action.href}>
                      {r.action.icon === 'mic' ? (
                        <Mic size={13} aria-hidden="true" />
                      ) : r.action.icon === 'pen' ? (
                        <PenLine size={13} aria-hidden="true" />
                      ) : (
                        <Send size={13} aria-hidden="true" />
                      )}{' '}
                      <span className="sr-only sm:not-sr-only">{r.action.label}</span>
                    </Link>
                  </Button>
                ) : (
                  <ArrowUpRight
                    aria-hidden="true"
                    size={14}
                    className="shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100"
                  />
                )}
              </motion.li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
