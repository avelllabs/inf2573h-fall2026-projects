'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  CircleAlert,
  ClipboardList,
  Copy,
  ExternalLink,
  Mic,
  PenLine,
  Plus,
  Send,
  X,
} from 'lucide-react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { Face, useToast } from './ui/kit';
import { cn } from '@/lib/utils';
import { askedPeople, type Asked } from '@/lib/ask';
import { personPayload } from './ask-for-chat';
import { CHAT_KIND_LABEL } from '@/lib/types';
import {
  columns,
  focusOf,
  relative,
  STAGES,
  statusLine,
  suggestedStage,
  type Card,
  type StageId,
  type Step,
} from '@/lib/board';

/*
 * Conversations board (see lib/board.ts for the model).
 *
 * - Four statuses, as in V2 and as on a JPD/Jira board: To plan, Prepared, Follow up, Closed.
 *   Grid places each card from what has happened; drag a card to another column to set its status
 *   yourself (the peek has a Status menu for keyboards and phones). "Reset" hands it back to Grid.
 * - Each column sorts most urgent first, and a card says why it needs you only when that is true.
 * - Done is a collapsed rail: finished loops matter, but they shouldn't take space from open ones.
 * - Click a card to peek at it in a side panel without leaving the board. Arrow keys move between
 *   cards; Enter opens the peek; Esc closes it.
 */

const STEP_ICON: Record<Step['id'], typeof Mic> = {
  prep: ClipboardList,
  practice: Mic,
  notes: PenLine,
  followup: Send,
};
const AMBER = 'text-warn';

/**
 * Where a column sits in the loop. The stages are a sequence, so they're numbered; Done is a check.
 * Neutral, not blue: blue on this board means "the action to take".
 */
function StageMark({ id }: { id: StageId }) {
  if (id === 'closed')
    return (
      <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-success text-white">
        <Check size={11} strokeWidth={3} aria-hidden="true" />
      </span>
    );
  return (
    <span
      aria-hidden="true"
      className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border border-line-strong text-caption font-semibold tabular-nums text-muted"
    >
      {STAGES.findIndex((s) => s.id === id) + 1}
    </span>
  );
}

/** Lanes: a step darker than the page so the board reads as columns (the page and the old lane were 1.01:1). */
const LANE =
  'bg-[color-mix(in_srgb,var(--surface-2)_35%,var(--line)_65%)] dark:bg-[color-mix(in_srgb,var(--surface-2)_70%,var(--line)_30%)]';

/** Done shows the latest few; the rest live in Past. Open columns show everything. */
const DONE_SHOWN = 5;
const shown = (id: StageId, list: Card[]) => (id === 'closed' ? list.slice(0, DONE_SHOWN) : list);

export function Board() {
  const { state, command } = useWorkspace();
  const toast = useToast();
  const reduce = useReducedMotion();
  const [now] = useState(() => Date.now());
  const cols = useMemo(() => columns(state, now), [state, now]);
  const [peek, setPeek] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<StageId | null>(null);
  const person = (id: string) => state.people.find((p) => p.id === id);
  const cards = useRef(new Map<string, HTMLButtonElement>());
  const order = STAGES.map((s) => shown(s.id, cols[s.id]).map((k) => k.chat.id));

  const markSent = async (k: Card, sent = true) => {
    const name = person(k.chat.person_id)?.name.split(' ')[0] || 'them';
    await command({ action: 'chat', payload: { id: k.chat.id, follow_up_sent: sent } });
    if (!sent) return;
    setPeek(null);
    toast({
      text: `Thank-you to ${name} marked sent. Loop closed.`,
      undo: () => markSent(k, false),
    });
  };

  /** Move a card to a status, as on a JPD board. Dropping it on Grid's own suggestion clears the override. */
  const moveTo = (k: Card, to: StageId) => {
    if (to === k.stage) return;
    const before = k.chat.board_stage ?? null;
    const value = to === suggestedStage(k.chat) ? null : to;
    void command({ action: 'chat', payload: { id: k.chat.id, board_stage: value } });
    const name = person(k.chat.person_id)?.name.split(' ')[0] || 'Chat';
    toast({
      text: `${name} moved to ${STAGES.find((s) => s.id === to)?.label}.`,
      undo: () => command({ action: 'chat', payload: { id: k.chat.id, board_stage: before } }),
    });
  };
  const all = Object.values(cols).flat();

  // Arrow keys: along a column, or across to the nearest card in the next one.
  const navigate = (e: React.KeyboardEvent) => {
    const id = (e.target as HTMLElement).dataset?.card;
    if (!id) return;
    const ci = order.findIndex((c) => c.includes(id));
    const ri = order[ci].indexOf(id);
    let target: string | undefined;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp')
      target = order[ci][ri + (e.key === 'ArrowDown' ? 1 : -1)];
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const step = e.key === 'ArrowRight' ? 1 : -1;
      for (let c = ci + step; c >= 0 && c < order.length; c += step)
        if (order[c].length) {
          target = order[c][Math.min(ri, order[c].length - 1)];
          break;
        }
    } else return;
    e.preventDefault();
    if (target) cards.current.get(target)?.focus();
  };

  const peeked = peek
    ? Object.values(cols)
        .flat()
        .find((k) => k.chat.id === peek)
    : null;
  const asked = useMemo(() => askedPeople(state, now), [state, now]);
  const needYou =
    cols.plan.concat(cols.ready, cols.followup).filter((k) => k.attention).length +
    asked.filter((a) => a.stage !== 'waiting').length;
  const focus = focusOf(cols);

  return (
    <LayoutGroup>
      <p
        className={cn(
          'mb-3 flex items-center gap-1.5 text-ui',
          needYou ? cn('font-semibold', AMBER) : 'text-muted',
        )}
        aria-live="polite"
      >
        {needYou ? (
          <>
            <CircleAlert size={15} aria-hidden="true" />
            {needYou} {needYou === 1 ? 'conversation needs' : 'conversations need'} you
          </>
        ) : (
          'You’re all caught up.'
        )}
      </p>
      <div
        onKeyDown={navigate}
        // One row, always: the loop reads left to right. Phones swipe between snap columns.
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 md:mx-0 md:snap-none md:px-0"
      >
        <AskedLane asked={asked} />
        {STAGES.map((stage) => {
          const list = cols[stage.id];
          return (
            <motion.section
              key={stage.id}
              layout={!reduce}
              aria-labelledby={`col-${stage.id}`}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (over !== stage.id) setOver(stage.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const k = all.find((x) => x.chat.id === e.dataTransfer.getData('text/plain'));
                if (k) moveTo(k, stage.id);
                setDragging(null);
                setOver(null);
              }}
              className={cn(
                'flex w-[82vw] max-w-[340px] shrink-0 snap-start flex-col rounded-card p-2 transition-shadow md:w-auto md:min-w-[196px] md:max-w-none md:flex-1',
                LANE,
                over === stage.id && 'ring-2 ring-accent ring-offset-2 ring-offset-bg',
              )}
            >
              <header className="px-1.5 pb-2.5 pt-1.5">
                <div className="flex items-center gap-2">
                  <StageMark id={stage.id} />
                  <h3 id={`col-${stage.id}`} className="whitespace-nowrap text-ui">
                    {stage.label}
                  </h3>
                  <span className="text-small font-semibold tabular-nums text-muted">
                    {list.length}
                  </span>
                </div>
                <p className="mt-0.5 pl-[26px] text-small text-muted">{stage.job}</p>
              </header>
              <ul className="flex flex-1 flex-col gap-2">
                {shown(stage.id, list).map((k) => (
                  <motion.li
                    key={k.chat.id}
                    // The same card across columns: when its work is done it travels to the
                    // next column instead of vanishing from one and appearing in another.
                    layoutId={reduce ? undefined : `board-${k.chat.id}`}
                    layout={!reduce}
                    transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                  >
                    <BoardCard
                      k={k}
                      name={person(k.chat.person_id)?.name || 'Someone'}
                      register={(el) => {
                        if (el) cards.current.set(k.chat.id, el);
                        else cards.current.delete(k.chat.id);
                      }}
                      focus={focus === k.chat.id}
                      onPeek={() => setPeek(k.chat.id)}
                      onSent={() => markSent(k)}
                      dragging={dragging === k.chat.id}
                      onDragStart={() => setDragging(k.chat.id)}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                    />
                  </motion.li>
                ))}
                {list.length === 0 && <EmptyColumn id={stage.id} />}
                {stage.id === 'closed' && list.length > DONE_SHOWN && (
                  <li>
                    <Link
                      href="/app/engage?view=past"
                      className="block rounded-field px-2 py-1.5 text-small font-semibold text-muted hover:text-fg"
                    >
                      {list.length - DONE_SHOWN} more in Past
                    </Link>
                  </li>
                )}
              </ul>
            </motion.section>
          );
        })}
      </div>
      <Peek
        k={peeked || null}
        onClose={() => setPeek(null)}
        onSent={(k) => markSent(k)}
        onToggleStep={(id, done) => command({ action: 'action', payload: { id, done } })}
        onMove={moveTo}
      />
    </LayoutGroup>
  );
}

function BoardCard({
  k,
  name,
  focus,
  register,
  onPeek,
  onSent,
  dragging,
  onDragStart,
  onDragEnd,
}: {
  k: Card;
  name: string;
  focus: boolean;
  register: (el: HTMLButtonElement | null) => void;
  onPeek: () => void;
  onSent: () => void;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const c = k.chat;
  const late = !!k.attention && k.phase !== 'before';
  const soon = k.days !== null && k.days < 1.5 && k.days > -0.1;
  return (
    <article
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', c.id);
        e.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={cn(
        'card group relative cursor-grab p-3.5 transition-[border-color,box-shadow,opacity] duration-150 hover:border-line-strong active:cursor-grabbing',
        dragging && 'opacity-50',
      )}
    >
      {/* The whole card opens the peek; the buttons inside sit above this layer. */}
      <button
        ref={register}
        type="button"
        data-card={c.id}
        onClick={onPeek}
        aria-label={`${name}: ${c.goal || 'conversation'}. ${relative(k.days)}. ${k.attention || statusLine(k)}. Open details.`}
        className="absolute inset-0 z-0 rounded-[var(--radius-card)]"
      />
      <div className="pointer-events-none relative z-[1]">
        {/* Who, then when: the person is the conversation. */}
        <div className="flex items-center gap-2.5">
          <Face name={name} size={32} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-ui font-semibold leading-tight">{name}</p>
            <p className="mt-0.5 truncate text-small text-muted">
              <span
                className={cn(
                  'tabular-nums',
                  late ? cn('font-semibold', AMBER) : soon && 'font-semibold text-accent',
                )}
              >
                {relative(k.days)}
              </span>
              {' · '}
              {CHAT_KIND_LABEL[c.kind || 'coffee']}
            </p>
          </div>
        </div>
        {/* What it's for. Secondary to the person, so regular weight. */}
        <p className="mt-3 line-clamp-2 text-ui leading-snug text-fg/85">
          {c.goal || `Chat with ${name}`}
        </p>
        {/* One status line: why it needs you (icon + text, never colour alone), or where it stands. */}
        {k.attention ? (
          <p className={cn('mt-2.5 flex items-start gap-1.5 text-small font-semibold', AMBER)}>
            <CircleAlert size={14} className="mt-px shrink-0" aria-hidden="true" />
            {k.attention}
          </p>
        ) : (
          <p className="mt-2.5 text-small text-muted">{statusLine(k)}</p>
        )}
      </div>
      {k.phase !== 'closed' && k.next && (
        <div className="relative z-[2] mt-3 flex flex-wrap items-center justify-end gap-1.5">
          {k.phase === 'followup' && (
            <Button size="sm" variant="ghost" onClick={onSent} className="max-md:h-10">
              <Check size={14} aria-hidden="true" /> Mark as sent
            </Button>
          )}
          {/* One solid button on the whole board: the card to start with. */}
          <Button
            asChild
            size="sm"
            variant={focus ? 'primary' : 'secondary'}
            className="max-md:h-10 max-md:px-4"
          >
            <Link href={k.next.href}>{k.next.label}</Link>
          </Button>
        </div>
      )}
    </article>
  );
}

/**
 * Asked: before the loop. People you asked for a chat, until they say yes and you plan it (then
 * the chat appears in To plan or Prepared). After 10 quiet days the card offers one nudge.
 */
function AskedLane({ asked }: { asked: Asked[] }) {
  const { command } = useWorkspace();
  const toast = useToast();
  const setStatus = (a: Asked, status: 'yes' | 'declined') => {
    void command({
      action: 'person',
      payload: { ...personPayload(a.person), ask: { ...a.ask, status } },
    });
    toast({
      text:
        status === 'yes'
          ? `${a.person.name.split(' ')[0]} said yes. Plan the chat next.`
          : 'Stopped waiting.',
      undo: () =>
        command({ action: 'person', payload: { ...personPayload(a.person), ask: a.ask } }),
    });
  };
  const ago = (d: number) => (d === 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`);
  return (
    <section
      aria-labelledby="col-asked"
      className={cn(
        'flex w-[82vw] max-w-[340px] shrink-0 snap-start flex-col rounded-card p-2 md:w-auto md:min-w-[196px] md:max-w-none md:flex-[0.9]',
        LANE,
      )}
    >
      <header className="px-1.5 pb-2.5 pt-1.5">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border border-dashed border-line-strong text-muted"
          >
            <Send size={9} />
          </span>
          <h3 id="col-asked" className="whitespace-nowrap text-ui">
            Asked
          </h3>
          <span className="text-small font-semibold tabular-nums text-muted">{asked.length}</span>
        </div>
        <p className="mt-0.5 pl-[26px] text-small text-muted">Waiting for a yes</p>
      </header>
      <ul className="flex flex-1 flex-col gap-2">
        {asked.map((a) => {
          const first = a.person.name.split(' ')[0];
          return (
            <li key={a.person.id} className="card p-3">
              <Link href={`/app/people/${a.person.id}`} className="flex items-center gap-2.5">
                <Face name={a.person.name} size={28} />
                <span className="min-w-0">
                  <span className="block truncate text-ui font-semibold">{a.person.name}</span>
                  <span className="block truncate text-caption text-muted">
                    {[a.person.role, a.person.company].filter(Boolean).join(' · ') ||
                      'Asked for a chat'}
                  </span>
                </span>
              </Link>
              <p
                className={cn(
                  'mt-2 text-caption',
                  a.stage === 'nudge'
                    ? cn('font-semibold', AMBER)
                    : a.stage === 'yes'
                      ? 'font-semibold text-success'
                      : 'text-muted',
                )}
              >
                {a.stage === 'yes'
                  ? `${first} said yes`
                  : a.stage === 'nudge'
                    ? `No reply in ${a.days} days`
                    : `Asked ${ago(a.days).toLowerCase()}${a.ask.nudged_at ? ', nudged once' : ''}`}
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
                {a.stage === 'yes' ? (
                  <Button size="sm" asChild>
                    <Link href={`/app/chats/new?person=${a.person.id}`}>Plan the chat</Link>
                  </Button>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant={a.stage === 'nudge' ? 'ghost' : 'secondary'}
                      onClick={() => setStatus(a, 'yes')}
                    >
                      They said yes
                    </Button>
                    {a.stage === 'nudge' && (
                      <Button size="sm" variant="secondary" asChild>
                        <Link href={`/app/people/${a.person.id}?ask=nudge`}>Draft a nudge</Link>
                      </Button>
                    )}
                  </>
                )}
              </div>
            </li>
          );
        })}
        {asked.length === 0 && (
          <li className="rounded-field border border-dashed border-line-strong p-3.5 text-small text-muted">
            The step before a chat. Ask someone from their page and Grid drafts the note.
            <Link
              href="/app/connect"
              className="mt-2 flex items-center gap-1 font-semibold text-accent hover:underline"
            >
              <Send size={12} aria-hidden="true" /> Ask someone
            </Link>
          </li>
        )}
      </ul>
    </section>
  );
}

function EmptyColumn({ id }: { id: StageId }) {
  const text: Record<StageId, string> = {
    plan: 'Nothing to plan. Drag a card here or start a new chat.',
    ready: 'Planned chats with a date show here.',
    followup: 'No follow-ups owed.',
    closed: 'Closed loops from the last month show here.',
  };
  return (
    <li className="rounded-field border border-dashed border-line-strong p-3.5 text-small text-muted">
      {text[id]}
      {id === 'plan' && (
        <Link
          href="/app/chats/new"
          className="mt-2 flex items-center gap-1 font-semibold text-accent hover:underline"
        >
          <Plus size={13} aria-hidden="true" /> Plan a chat
        </Link>
      )}
    </li>
  );
}

/** The peek: a side panel over the board, like Linear's or Twenty's. The board stays in view. */
function Peek({
  k,
  onClose,
  onSent,
  onToggleStep,
  onMove,
}: {
  k: Card | null;
  onClose: () => void;
  onSent: (k: Card) => void;
  onToggleStep: (id: string, done: boolean) => void;
  onMove: (k: Card, to: StageId) => void;
}) {
  const { state } = useWorkspace();
  const toast = useToast();
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (k && !d.open) d.showModal();
    if (!k && d.open) d.close();
  }, [k]);
  const p = k ? state.people.find((x) => x.id === k.chat.person_id) : null;
  const c = k?.chat;
  const draft = c ? (c.follow_up_draft_edit ?? c.debrief_json?.follow_up_draft ?? '') : '';
  // The step that's next follows the stage: rehearsing is optional, so once the chat has happened
  // an unrehearsed chat moves on without it.
  const currentId: Step['id'] | null = !k
    ? null
    : k.phase === 'before'
      ? k.chat.prep_json
        ? 'practice'
        : 'prep'
      : k.phase === 'notes'
        ? 'notes'
        : k.phase === 'followup'
          ? 'followup'
          : null;
  return (
    <dialog
      ref={ref}
      aria-label={p ? `Conversation with ${p.name}` : 'Conversation'}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-0 ml-auto h-dvh max-h-dvh w-full max-w-[420px] overflow-hidden bg-transparent p-0 text-fg backdrop:bg-black/30"
    >
      {k && c && (
        <motion.div
          key={c.id}
          initial={reduce ? false : { x: 40, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 38 }}
          className="flex h-full flex-col border-l border-line bg-surface shadow-float"
        >
          <div className="flex items-start gap-3 border-b border-line px-5 py-4">
            <Face name={p?.name || '?'} size={40} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-body font-semibold">{p?.name}</p>
              <p className="truncate text-small text-muted">
                {[p?.role, p?.company].filter(Boolean).join(' at ') ||
                  CHAT_KIND_LABEL[c.kind || 'coffee']}
              </p>
            </div>
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
              <X size={18} />
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5">
            <p className="text-small text-muted">
              {CHAT_KIND_LABEL[c.kind || 'coffee']},{' '}
              {c.scheduled_at
                ? `${relative(k.days).toLowerCase()} (${new Date(c.scheduled_at).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })})`
                : 'no date set'}
            </p>
            <h2 className="mt-1 text-title leading-snug">{c.goal || `Chat with ${p?.name}`}</h2>
            {k.attention && (
              <p className={cn('mt-2 text-small font-semibold', AMBER)}>{k.attention}</p>
            )}
            {/* Status, like a JPD idea: the same move as dragging, for keyboards and phones. */}
            <div className="mt-4 flex flex-wrap items-center gap-2 text-small">
              <label htmlFor={`status-${c.id}`} className="font-semibold">
                Status
              </label>
              <select
                id={`status-${c.id}`}
                value={k.stage}
                onChange={(e) => onMove(k, e.target.value as StageId)}
                className="h-9 rounded-[var(--radius-control)] border border-line bg-surface px-2 text-ui"
              >
                {STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              {k.moved ? (
                <button
                  type="button"
                  onClick={() => onMove(k, suggestedStage(c))}
                  className="h-9 rounded-[var(--radius-control)] px-2 font-semibold text-muted hover:bg-surface-2 hover:text-fg"
                >
                  Reset to Grid’s suggestion
                </button>
              ) : (
                <span className="text-muted">Placed by Grid</span>
              )}
            </div>

            {/* Where this conversation is in the loop. */}
            <ol className="mt-5 flex flex-col" aria-label="Steps">
              {k.steps.map((s, i) => {
                const I = STEP_ICON[s.id];
                const here = s.id === currentId;
                const skipped = s.id === 'practice' && !s.done && k.phase !== 'before';
                return (
                  <li key={s.id} className="relative flex items-center gap-3 pb-3 last:pb-0">
                    {i < k.steps.length - 1 && (
                      <span
                        aria-hidden="true"
                        className={cn(
                          'absolute left-[13px] top-7 h-[calc(100%-20px)] w-px',
                          s.done ? 'bg-accent/50' : 'bg-line',
                        )}
                      />
                    )}
                    <span
                      className={cn(
                        'grid h-[27px] w-[27px] shrink-0 place-items-center rounded-full border',
                        s.done
                          ? 'border-accent bg-accent text-white'
                          : here
                            ? 'border-accent text-accent'
                            : 'border-line text-faint',
                      )}
                    >
                      {s.done ? <Check size={14} strokeWidth={3} /> : <I size={13} />}
                    </span>
                    <span className={cn('text-ui', s.done || here ? 'text-fg' : 'text-muted')}>
                      {s.label}
                      {s.id === 'practice' && !s.done && (skipped ? ' (skipped)' : ' (optional)')}
                      {here && (
                        <span className="ml-2 text-caption font-semibold text-accent">Next</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>

            {k.phase === 'before' && c.prep_json && (
              <section className="mt-6">
                <h3 className="text-small text-muted">Your opener</h3>
                <p className="mt-1 text-ui leading-relaxed">“{c.prep_json.opener}”</p>
                <p className="mt-2 text-small text-muted">
                  {c.prep_json.questions.length} questions ready
                </p>
              </section>
            )}

            {k.stage === 'followup' && draft && (
              <section className="mt-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-small text-muted">Your thank-you draft</h3>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(draft);
                      toast({ text: 'Draft copied. Paste it where you talk to them.' });
                    }}
                  >
                    <Copy size={13} aria-hidden="true" /> Copy
                  </Button>
                </div>
                <p className="mt-1 line-clamp-[8] whitespace-pre-line rounded-field border border-line bg-surface-2/50 p-3 text-ui leading-relaxed">
                  {draft}
                </p>
              </section>
            )}

            {(k.phase === 'closed' || k.phase === 'followup') && c.debrief_json?.summary && (
              <section className="mt-6">
                <h3 className="text-small text-muted">What you took away</h3>
                <p className="mt-1 line-clamp-4 text-ui leading-relaxed">
                  {c.debrief_json.summary}
                </p>
              </section>
            )}

            {k.openSteps.length > 0 && (
              <section className="mt-6">
                <h3 className="text-small text-muted">Open steps</h3>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {k.openSteps.map((a) => (
                    <li key={a.id}>
                      <label className="flex cursor-pointer items-start gap-2.5 rounded-field px-1 py-1.5 text-ui hover:bg-surface-2">
                        <input
                          type="checkbox"
                          className="mt-1 h-4 w-4 accent-[var(--accent)]"
                          onChange={(e) => {
                            onToggleStep(a.id, e.target.checked);
                            toast({ text: 'Step done.' });
                          }}
                        />
                        <span>
                          {a.text}
                          <span className="block text-caption text-muted">
                            {a.owner === 'me' ? 'You' : p?.name.split(' ')[0]}
                            {a.due_hint ? `, ${a.due_hint}` : ''}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {/* Footer: the way out on the left; actions on the right with the primary last. */}
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3.5">
            <Button asChild size="md" variant="ghost">
              <Link href={`/app/chats/${c.id}`}>
                Open conversation <ExternalLink size={14} aria-hidden="true" />
              </Link>
            </Button>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {k.phase === 'followup' ? (
                <>
                  <Button asChild size="md" variant="secondary">
                    <Link href={k.next!.href}>Edit draft</Link>
                  </Button>
                  <Button size="md" onClick={() => onSent(k)}>
                    <Check size={15} aria-hidden="true" /> Mark thank-you sent
                  </Button>
                </>
              ) : (
                k.next &&
                k.phase !== 'closed' && (
                  <Button asChild size="md">
                    <Link href={k.next.href}>
                      {k.next.label} <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </Button>
                )
              )}
            </div>
          </div>
        </motion.div>
      )}
    </dialog>
  );
}
