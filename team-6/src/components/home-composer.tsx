'use client';
/*
 * The Home composer: one place to put something into Grid, in two modes.
 *   Log a moment   one line about something that happened. Grid reads it (kind, people, date)
 *                  and shows what it understood as pills before anything is saved.
 *   Ask Grid AI    a question about your own people, chats and promises.
 * Both take voice. One primary action, on the right. Starter chips make the first try easy.
 */
import { useEffect, useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, CalendarDays, Mic, Sparkles, Square, Users } from 'lucide-react';
import { useWorkspace } from './workspace';
import { useAskGrid } from './ask-grid';
import { canHear, useHearing } from './use-voice';
import { Button } from './ui/button';
import { Icon } from './ui/kit';
import { readMoment } from '@/lib/moment-read';
import { MOMENT_KINDS } from '@/lib/circle';
import { suggestedPrompts } from '@/lib/ai/retrieval';
import { cn, EASE_OUT, firstName } from '@/lib/utils';

type Mode = 'log' | 'ask';

/** Quick actions that sit first in the chip row: things you do, beside things you ask. */
export type ComposerAction = {
  label: string;
  icon: React.ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;
  onClick?: () => void;
  href?: string;
};

export function HomeComposer({
  onLog,
  actions = [],
}: {
  onLog?: (text: string) => void;
  actions?: ComposerAction[];
}) {
  const { state } = useWorkspace();
  const { ask, openPanel, busy } = useAskGrid();
  const reduce = useReducedMotion();
  // Home asks Grid AI here; logging a moment is the header button beside Plan a chat.
  const mode = 'ask' as Mode;
  const [text, setText] = useState('');
  const inputId = useId();
  const hearing = useHearing();
  const [hear] = useState(() => canHear());
  const listening = hearing.state === 'listening' || hearing.state === 'starting';

  // What Grid understood from the line, before anything is saved.
  const r = useMemo(() => readMoment(text, state.people), [text, state.people]);
  const kind = mode === 'log' && r.kind ? MOMENT_KINDS[r.kind] : null;
  const names = [
    ...(r.people
      .map((id) => state.people.find((p) => p.id === id)?.name)
      .filter(Boolean) as string[]),
    ...r.newNames,
  ];
  const date = r.date
    ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(
        new Date(`${r.date}T12:00:00`),
      )
    : null;

  const someone = state.people[0] ? firstName(state.people[0].name) : 'Sam';
  const starters =
    mode === 'log'
      ? [
          `Had coffee with ${someone} today`,
          `${someone} replied to my message`,
          'Met someone new at an event',
          'Got good news about an application',
        ]
      : suggestedPrompts(state).slice(0, 3);

  const ready = text.trim().length > 2 && !busy;
  const send = (value = text, spoken = false) => {
    const v = value.trim();
    if (v.length < 3) return;
    if (mode === 'log') onLog?.(v);
    else {
      openPanel({ type: 'home' });
      void ask(v, { type: 'home' }, { spoken });
    }
    setText('');
  };

  // Voice: what was heard lands in the box, ready to check and send (never sent unseen).
  useEffect(() => {
    if (hearing.state !== 'heard' || !hearing.text) return;
    const heard = hearing.text;
    queueMicrotask(() => {
      hearing.cancel();
      if (mode === 'ask') send(heard, true);
      else setText(heard);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hearing.state, hearing.text]);

  return (
    <section aria-label="Ask Grid AI" className="rise relative [animation-delay:120ms]">
      <div className="relative">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) send();
          }}
        >
          {/* The greeting above says what's going on; the box itself asks the question. */}
          <label htmlFor={inputId} className="sr-only">
            {mode === 'log' ? 'What happened?' : 'Ask Grid AI'}
          </label>
          <div
            className={cn(
              'flex items-center gap-2 rounded-[14px] border bg-surface p-1.5 pl-4 transition-[border-color,box-shadow]',
              'focus-within:shadow-[0_0_0_4px_var(--accent-soft)]',
              mode === 'ask'
                ? 'border-ai-line focus-within:border-ai-ink'
                : 'border-line-strong focus-within:border-accent',
            )}
          >
            <Sparkles size={17} aria-hidden="true" className="shrink-0 text-ai-ink" />
            <input
              id={inputId}
              value={listening ? hearing.interim : text}
              readOnly={listening}
              onChange={(e) => setText(e.target.value)}
              autoComplete="off"
              placeholder={
                listening
                  ? 'Listening… tap stop when you’re done'
                  : mode === 'log'
                    ? `e.g. Coffee with ${someone} today`
                    : 'Ask Grid anything, like what did I promise to send?'
              }
              className="h-11 min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-faint focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
            />
            {hear && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={listening ? 'Stop listening' : 'Say it instead'}
                aria-pressed={listening}
                title={listening ? 'Stop listening' : 'Say it instead'}
                onClick={() => (listening ? hearing.finish() : hearing.start())}
                className={cn(listening && 'bg-danger-soft text-danger hover:text-danger')}
              >
                {listening ? <Square size={14} fill="currentColor" /> : <Mic size={17} />}
              </Button>
            )}
            <Button
              type="submit"
              disabled={!ready || listening}
              // Until there's something to send, it's plain text: no fill, no outline.
              className="h-11 disabled:bg-transparent disabled:ring-0"
            >
              {mode === 'log' ? 'Log it' : 'Ask'} <ArrowRight size={15} aria-hidden="true" />
            </Button>
          </div>
          {listening && (
            <p role="status" aria-live="polite" className="mt-2 text-small text-muted">
              {hearing.quiet ? 'Take your time.' : 'Listening…'}
            </p>
          )}
        </form>

        {/* What Grid understood, as pills: kind, people, date. Shown before anything is saved. */}
        <AnimatePresence initial={false} mode="wait">
          {mode === 'log' && text.trim().length > 2 && (kind || names.length || date) ? (
            <motion.div
              key="reads"
              initial={reduce ? false : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
              className="mt-3 flex flex-wrap items-center gap-1.5 text-small"
              aria-live="polite"
            >
              <span className="mr-1 font-semibold text-ai-ink">Grid reads</span>
              {kind && (
                <span
                  className={cn(
                    `tint-${kind.tint}`,
                    'inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold',
                  )}
                  style={{ background: 'var(--tb)', color: 'var(--t)' }}
                >
                  <Icon name={kind.icon} size={12} /> {kind.label}
                </span>
              )}
              {names.map((n) => (
                <span
                  key={n}
                  className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 font-medium"
                >
                  <Users size={12} aria-hidden="true" /> {n}
                </span>
              ))}
              {date && (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 font-medium">
                  <CalendarDays size={12} aria-hidden="true" /> {date}
                </span>
              )}
              {r.chatLike && (
                <Link
                  href="/app/chats/new?mode=debrief"
                  className="ml-1 font-semibold text-accent hover:underline"
                >
                  Sounds like a chat: add notes instead
                </Link>
              )}
            </motion.div>
          ) : (
            <motion.ul
              key={`starters-${mode}`}
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? undefined : { opacity: 0 }}
              transition={{ duration: 0.15 }}
              aria-label="Try one"
              className="mt-3 flex gap-2 overflow-x-auto pb-1 pr-8 [mask-image:linear-gradient(to_right,black_calc(100%-48px),transparent)] [scrollbar-width:none]"
            >
              {actions.map((a) => {
                const cls =
                  'inline-flex items-center gap-1.5 rounded-full bg-ai-mark px-3 py-1.5 text-small font-semibold text-ai-ink transition-[background-color,transform] hover:-translate-y-px hover:bg-ai-line/40 active:translate-y-0';
                const body = (
                  <>
                    <a.icon size={14} aria-hidden={true} /> {a.label}
                  </>
                );
                return (
                  <li key={a.label} className="shrink-0">
                    {a.href ? (
                      <Link href={a.href} className={cls}>
                        {body}
                      </Link>
                    ) : (
                      <button type="button" onClick={a.onClick} className={cls}>
                        {body}
                      </button>
                    )}
                  </li>
                );
              })}
              {starters.map((s) => (
                <li key={s} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => (mode === 'ask' ? send(s) : setText(s))}
                    className={cn(
                      'rounded-full border px-3 py-1.5 text-small font-medium transition-[background-color,border-color,color,transform] hover:-translate-y-px active:translate-y-0',
                      mode === 'ask'
                        ? 'border-transparent bg-ai-mark text-ai-ink hover:bg-ai-line/40'
                        : 'border-line text-muted hover:border-accent hover:text-fg',
                    )}
                  >
                    {s}
                  </button>
                </li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
