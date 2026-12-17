'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { LayoutGrid, History, Plus, Mic, Check, PenLine, Send, Smile } from 'lucide-react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { Face, PageHeader, Segmented, Tabs, EmptyState } from './ui/kit';
import { formatDate } from './app-parts';
import { Journey } from './journey';
import { Board } from './board';
import { cn, DAY } from '@/lib/utils';
import { CHAT_KIND_LABEL, chatKinds, type Chat, type ChatKind } from '@/lib/types';

type View = 'board' | 'past';
type Layout = 'board' | 'map';

/** Engage: every conversation, before and after. Upcoming, Past, and the follow-ups they produced. */
export function Engage() {
  const { state } = useWorkspace();
  const params = useSearchParams();
  const router = useRouter();
  const view: View = (['board', 'past'] as View[]).includes(params.get('view') as View)
    ? (params.get('view') as View)
    : 'board';
  const layout: Layout = params.get('layout') === 'map' ? 'map' : 'board';
  const setLayout = (l: Layout) =>
    router.replace(`/app/engage${l === 'map' ? '?layout=map' : ''}`, { scroll: false });
  const [person, setPerson] = useState('');
  const [kind, setKind] = useState<ChatKind | ''>('');
  const [now] = useState(() => Date.now());
  const setView = (v: View) =>
    router.replace(`/app/engage${v === 'board' ? '' : `?view=${v}`}`, { scroll: false });
  const filtered = (list: Chat[]) =>
    list.filter(
      (c) => (!person || c.person_id === person) && (!kind || (c.kind || 'coffee') === kind),
    );
  const past = useMemo(
    () =>
      filtered(
        state.chats.filter(
          (c) =>
            c.status === 'debriefed' ||
            (c.scheduled_at && new Date(c.scheduled_at).getTime() < now - DAY),
        ),
      ).sort((a, b) =>
        (b.debriefed_at || b.scheduled_at || b.created_at).localeCompare(
          a.debriefed_at || a.scheduled_at || a.created_at,
        ),
      ),
    [state, now, person, kind], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const peopleWithChats = state.people.filter((p) => state.chats.some((c) => c.person_id === p.id));
  return (
    <>
      <PageHeader
        title="Conversations"
        description="Each chat from plan to follow-up, and where it stands now."
      >
        <Button asChild variant="secondary">
          <Link href="/app/chats/new?mode=debrief">Add notes from a chat</Link>
        </Button>
        <Button asChild>
          <Link href="/app/chats/new">
            <Plus size={15} aria-hidden="true" /> Plan a chat
          </Link>
        </Button>
      </PageHeader>
      <Tabs
        label="Conversation views"
        value={view}
        onChange={(id) => setView(id as View)}
        tabs={[
          { id: 'board', label: 'In progress', icon: LayoutGrid },
          { id: 'past', label: 'Past', icon: History, count: past.length },
        ]}
        aside={
          view === 'board' ? (
            <Segmented
              label="Layout"
              value={layout}
              onChange={(v) => setLayout(v as Layout)}
              options={[
                { value: 'board', label: 'Board' },
                { value: 'map', label: 'Timeline' },
              ]}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              <label className="sr-only" htmlFor="engage-person">
                Filter by person
              </label>
              <select
                id="engage-person"
                className="field h-10 min-h-10 w-auto py-0 pr-9 text-ui"
                value={person}
                onChange={(e) => setPerson(e.target.value)}
              >
                <option value="">Everyone</option>
                {peopleWithChats.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {
                <>
                  <label className="sr-only" htmlFor="engage-kind">
                    Filter by type
                  </label>
                  <select
                    id="engage-kind"
                    className="field h-10 min-h-10 w-auto py-0 pr-9 text-ui"
                    value={kind}
                    onChange={(e) => setKind(e.target.value as ChatKind | '')}
                  >
                    <option value="">All types</option>
                    {chatKinds.map((k) => (
                      <option key={k} value={k}>
                        {CHAT_KIND_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </>
              }
            </div>
          )
        }
      />
      <section role="tabpanel" id={`panel-${view}`} aria-labelledby={`tab-${view}`}>
        {view === 'board' && (layout === 'map' ? <Journey /> : <Board />)}
        {view === 'past' &&
          (past.length ? (
            <ChatTable chats={past} />
          ) : (
            <EmptyState
              icon="History"
              tint="teal"
              title="No past conversations yet"
              description="After a chat, debrief it here. Grid turns your notes into a summary, next steps and a follow-up draft."
              href="/app/chats/new?mode=debrief"
              label="Debrief a chat"
            />
          ))}
      </section>
    </>
  );
}

/**
 * Past conversations. On wide screens, a table: each column is one thing to compare down the list
 * (who, what for, when, how far the loop got), so the width is used rather than left empty.
 * Words match the board: Add notes, Notes added, Thank-you sent.
 */
function ChatTable({ chats }: { chats: Chat[] }) {
  const { state } = useWorkspace();
  const tz = state.profile.timezone;
  return (
    <div className="card overflow-hidden">
      <div
        aria-hidden="true"
        className="hidden grid-cols-[minmax(200px,1fr)_minmax(0,1.5fr)_88px_minmax(0,300px)_112px] gap-6 border-b border-line bg-surface-2/50 px-5 py-2.5 text-small font-semibold text-muted lg:grid"
      >
        <span>Person</span>
        <span>What it was for</span>
        <span>Date</span>
        <span>Where it got to</span>
        <span />
      </div>
      <ul className="divide-y divide-line">
        {chats.map((c) => {
          const p = state.people.find((x) => x.id === c.person_id);
          const open = state.action_items.filter((a) => a.chat_id === c.id && !a.done).length;
          const captured = c.status === 'debriefed';
          return (
            <li
              key={c.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 lg:grid lg:grid-cols-[minmax(200px,1fr)_minmax(0,1.5fr)_88px_minmax(0,300px)_112px] lg:gap-6"
            >
              <div className="flex min-w-0 flex-1 basis-[220px] items-center gap-3 lg:basis-auto">
                <Face name={p?.name || '?'} size={36} />
                <div className="min-w-0">
                  <Link
                    href={`/app/chats/${c.id}`}
                    className="block truncate text-body font-semibold transition-colors hover:text-accent"
                  >
                    {p?.name || 'Unknown person'}
                  </Link>
                  <span className="block truncate text-small text-muted">
                    {CHAT_KIND_LABEL[c.kind || 'coffee']}
                    <span className="lg:hidden">
                      {' · '}
                      {formatDate(c.debriefed_at || c.scheduled_at, tz)}
                    </span>
                  </span>
                </div>
              </div>
              <p className="w-full min-w-0 text-ui text-fg/85 lg:line-clamp-2 lg:w-auto">
                {c.goal}
              </p>
              <span className="hidden text-small tabular-nums text-muted lg:block">
                {formatDate(c.debriefed_at || c.scheduled_at, tz)}
              </span>
              <div className="flex flex-wrap items-center gap-1.5 text-small">
                <Step
                  on={captured}
                  icon={PenLine}
                  label={captured ? 'Notes captured' : 'No notes yet'}
                />
                <Step on={!!c.reflection} icon={Smile} label="Reflected" />
                <Step
                  on={c.follow_up_sent}
                  icon={Send}
                  label={
                    c.follow_up_sent
                      ? 'Thank-you sent'
                      : open
                        ? `${open} open ${open === 1 ? 'step' : 'steps'}`
                        : 'No thank-you yet'
                  }
                />
              </div>
              <div className="lg:text-right">
                <Button size="sm" variant="secondary" asChild>
                  <Link href={`/app/chats/${c.id}${captured ? '' : '?tab=reflect'}`}>
                    {captured ? 'Open' : 'Add notes'}
                  </Link>
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
/** A loop step: done shows a check (not colour alone); not done keeps its icon, muted. */
function Step({ on, icon: I, label }: { on: boolean; icon: typeof Mic; label: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5',
        on
          ? 'bg-accent-soft font-medium text-accent-strong dark:text-accent'
          : 'bg-well text-muted',
      )}
    >
      {on ? (
        <Check size={11} strokeWidth={3} aria-hidden="true" />
      ) : (
        <I size={11} aria-hidden="true" />
      )}{' '}
      {label}
    </span>
  );
}
