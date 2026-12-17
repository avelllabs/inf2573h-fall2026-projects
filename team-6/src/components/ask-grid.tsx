'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  ArrowUp,
  CornerDownRight,
  ExternalLink,
  Mic,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { canHear, useHearing, useSpeaking } from './use-voice';
import { useWorkspace, jsonRequest } from './workspace';
import { Button } from './ui/button';
import { Icon } from './ui/kit';
import {
  suggestedPrompts,
  type AskAnswer,
  type Scope,
  type SourceRecord,
} from '@/lib/ai/retrieval';
import { MarkGlyph } from './brand';
import { cn, EASE_OUT } from '@/lib/utils';
import { readJson, writeJson } from '@/lib/storage';

/**
 * Ask Grid is one assistant for the whole app. The provider owns a single thread; the drawer, the Home
 * input, the Grow workspace and every contextual "Ask about this" button all talk to it.
 */
export type Turn = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  answer?: AskAnswer;
  error?: string;
  scope?: Scope;
};
type Ctx = {
  open: boolean;
  scope: Scope;
  thread: Turn[];
  busy: boolean;
  history: string[];
  openPanel: (scope?: Scope) => void;
  closePanel: () => void;
  /** `spoken`: the question was asked by voice, so the answer is read aloud too. */
  ask: (question: string, scope?: Scope, opts?: { spoken?: boolean }) => Promise<void>;
  reset: () => void;
  /** Grid is reading an answer aloud. */
  speaking: boolean;
  stopSpeaking: () => void;
};
const AskCtx = createContext<Ctx | null>(null);
export const useAskGrid = () => {
  const v = useContext(AskCtx);
  if (!v) throw new Error('AskGridProvider missing');
  return v;
};
const HISTORY_KEY = (id: string) => `grid:ask:${id}`;

export function AskGridProvider({ children }: { children: ReactNode }) {
  const { state, demo, ready } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>({ type: 'home' });
  const [thread, setThread] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const stateRef = useRef(state);
  stateRef.current = state;
  const { say, stop: stopSay, speaking } = useSpeaking();
  useEffect(() => {
    if (!ready) return;
    queueMicrotask(() => setHistory(readJson<string[]>(HISTORY_KEY(state.profile.id)) || []));
  }, [ready, state.profile.id]);
  const ask = useCallback(
    async (question: string, s?: Scope, opts?: { spoken?: boolean }) => {
      const q = question.trim();
      if (!q) return;
      const sc = s || scope;
      if (s) setScope(s);
      const id = crypto.randomUUID();
      setThread((t) => [...t, { id: `${id}-q`, role: 'user', text: q, scope: sc }]);
      setBusy(true);
      try {
        const prior = thread.slice(-6).map((t) => ({
          role: t.role,
          text: t.role === 'assistant' ? t.answer?.summary || t.text : t.text,
        }));
        // Show the question, then a short thinking beat, so the answer reads as a reply.
        const [answer] = (await Promise.all([
          jsonRequest('/api/ai/ask', {
            question: q,
            scope: sc,
            history: prior,
            ...(demo ? { demoState: stateRef.current } : {}),
          }),
          new Promise((r) => setTimeout(r, 2000)),
        ])) as [AskAnswer, unknown];
        setThread((t) => [...t, { id, role: 'assistant', text: answer.summary, answer }]);
        // Asked out loud, answered out loud. The answer is on screen as well.
        if (opts?.spoken && answer.summary) say(answer.summary);
        setHistory((h) => {
          const next = [q, ...h.filter((x) => x !== q)].slice(0, 12);
          writeJson(HISTORY_KEY(stateRef.current.profile.id), next);
          return next;
        });
      } catch (e) {
        setThread((t) => [
          ...t,
          {
            id,
            role: 'assistant',
            text: '',
            error: e instanceof Error ? e.message : 'Ask Grid is unavailable right now.',
          },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [demo, scope, thread, say],
  );
  const value = useMemo<Ctx>(
    () => ({
      open,
      scope,
      thread,
      busy,
      history,
      openPanel: (s) => {
        if (s) setScope(s);
        setOpen(true);
      },
      closePanel: () => setOpen(false),
      ask,
      reset: () => {
        stopSay();
        setThread([]);
      },
      speaking,
      stopSpeaking: stopSay,
    }),
    [open, scope, thread, busy, history, ask, speaking, stopSay],
  );
  return <AskCtx.Provider value={value}>{children}</AskCtx.Provider>;
}

/* ---------- Pieces ---------- */
export function AskGridMark({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <Sparkles
      size={size}
      strokeWidth={2}
      aria-hidden="true"
      className={cn('text-ai-ink dark:text-ai-line', className)}
    />
  );
}

/** The input. On submit it asks and (unless `inline`) opens the drawer so the answer is visible. */
export function AskGridInput({
  scope,
  size = 'md',
  placeholder = 'Ask Grid about your people, conversations, practice or goals',
  autoFocus,
  inline = false,
  showPrompts = true,
  className,
}: {
  scope?: Scope;
  size?: 'md' | 'lg';
  placeholder?: string;
  autoFocus?: boolean;
  inline?: boolean;
  showPrompts?: boolean;
  className?: string;
}) {
  const { state } = useWorkspace();
  const { ask, openPanel, busy, speaking, stopSpeaking } = useAskGrid();
  const [q, setQ] = useState('');
  const inputId = useId();
  const prompts = useMemo(() => suggestedPrompts(state, scope), [state, scope]);
  const submit = (text: string, spoken = false) => {
    if (!text.trim() || busy) return;
    if (!inline) openPanel(scope);
    void ask(text, scope, { spoken });
    setQ('');
  };
  // Voice: tap the mic, speak, tap again. What was heard is sent and the answer is read aloud.
  const hearing = useHearing();
  const [hear] = useState(() => canHear());
  const listening = hearing.state === 'listening' || hearing.state === 'starting';
  useEffect(() => {
    if (hearing.state !== 'heard' || !hearing.text) return;
    const text = hearing.text;
    queueMicrotask(() => {
      hearing.cancel();
      submit(text, true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hearing.state, hearing.text]);
  const problem =
    hearing.problem === 'blocked'
      ? 'Microphone is blocked. Allow it in your browser, or type instead.'
      : hearing.problem === 'no-mic'
        ? 'No microphone found. Type instead.'
        : hearing.problem === 'nothing'
          ? 'Didn’t catch that. Try again, a little closer.'
          : hearing.problem
            ? 'Voice isn’t working right now. Type instead.'
            : null;
  return (
    <div className={className}>
      <form
        data-enter-submits
        role="search"
        data-tour={inline ? 'ask-input' : undefined}
        onSubmit={(e) => {
          e.preventDefault();
          submit(q);
        }}
        className={cn(
          'relative flex items-center rounded-full border border-chip-line bg-chip transition-[box-shadow,border-color] focus-within:border-ai-ink focus-within:shadow-[0_0_0_3px_var(--ai-mark)]',
          size === 'lg' ? 'h-14 pl-5 pr-2' : 'h-12 pl-4 pr-1.5',
        )}
      >
        <AskGridMark size={size === 'lg' ? 18 : 16} className="shrink-0" />
        <label className="sr-only" htmlFor={inputId}>
          Ask Grid a question
        </label>
        <input
          id={inputId}
          value={listening ? hearing.interim : q}
          readOnly={listening}
          onChange={(e) => setQ(e.target.value)}
          autoFocus={autoFocus}
          autoComplete="off"
          placeholder={listening ? 'Listening… tap stop when you’re done' : placeholder}
          className={cn(
            'min-w-0 flex-1 bg-transparent px-3 text-fg placeholder:text-faint focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0',
            size === 'lg' ? 'text-title' : 'text-body',
          )}
        />
        {speaking && (
          <Button
            type="button"
            variant="ghost"
            size={size === 'lg' ? 'icon' : 'icon-sm'}
            aria-label="Stop reading the answer aloud"
            title="Stop reading aloud"
            onClick={stopSpeaking}
          >
            <Volume2 size={16} />
          </Button>
        )}
        {hear && (
          <Button
            type="button"
            variant="ghost"
            size={size === 'lg' ? 'icon' : 'icon-sm'}
            aria-label={listening ? 'Stop and send' : 'Ask by voice'}
            aria-pressed={listening}
            title={listening ? 'Stop and send' : 'Ask by voice'}
            disabled={busy}
            onClick={() => (listening ? hearing.finish() : (stopSpeaking(), hearing.start()))}
            className={cn('mr-1', listening && 'bg-danger-soft text-danger hover:text-danger')}
          >
            {listening ? <Square size={14} fill="currentColor" /> : <Mic size={16} />}
          </Button>
        )}
        <Button
          type="submit"
          size={size === 'lg' ? 'icon' : 'icon-sm'}
          aria-label="Ask"
          disabled={!q.trim() || busy || listening}
        >
          <ArrowUp size={16} />
        </Button>
      </form>
      {(listening || problem) && (
        <p role="status" aria-live="polite" className="mt-2 px-2 text-small text-muted">
          {listening
            ? hearing.quiet
              ? 'Take your time. Tap stop when you’re done.'
              : 'Listening…'
            : problem}
        </p>
      )}
      {showPrompts && prompts.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2" aria-label="Suggested questions">
          {prompts.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => submit(p)}
              className="chip-surface rounded-full border px-3.5 py-1.5 text-ui font-medium text-muted transition-colors hover:border-ai-line hover:text-ai-ink"
            >
              {p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Small button that opens Ask Grid with context from the current page. */
export function AskAboutThis({
  scope,
  label = 'Ask Grid',
  question,
  variant = 'secondary',
  size = 'sm',
}: {
  scope: Scope;
  label?: string;
  question?: string;
  variant?: 'secondary' | 'ghost';
  size?: 'sm' | 'md';
}) {
  const { openPanel, ask } = useAskGrid();
  return (
    <Button
      variant={variant}
      size={size}
      onClick={() => {
        openPanel(scope);
        if (question) void ask(question, scope);
      }}
    >
      <AskGridMark size={14} /> {label}
    </Button>
  );
}

const SOURCE_ICON: Record<SourceRecord['type'], string> = {
  person: 'Users',
  chat: 'MessagesSquare',
  moment: 'Sparkles',
  practice: 'Mic',
  skill: 'Lightbulb',
  opportunity: 'Compass',
  action: 'Check',
};

/** Structured answer: title, summary, sections, sources, actions, follow-ups. */
export function AskAnswerView({
  answer,
  onFollowUp,
  compact = false,
}: {
  answer: AskAnswer;
  onFollowUp?: (q: string) => void;
  compact?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3
          className={cn(
            'font-display font-semibold tracking-[-0.015em]',
            compact ? 'text-title' : 'text-section',
          )}
        >
          {answer.title}
        </h3>
        <p className="mt-1.5 text-body leading-relaxed text-fg/90">{answer.summary}</p>
      </div>
      {answer.sections.map((s) => (
        <section key={s.heading} aria-label={s.heading}>
          <p className="eyebrow mb-1.5">{s.heading}</p>
          <ul className="flex flex-col gap-1.5">
            {s.items.map((it, i) => (
              <li key={i} className="flex gap-2 text-ui leading-relaxed">
                <CornerDownRight
                  size={14}
                  className="mt-1 shrink-0 text-faint"
                  aria-hidden="true"
                />
                <span>{it}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {answer.sources.length > 0 && (
        <section aria-label="Sources">
          <p className="eyebrow mb-1.5">From your records</p>
          <ul className="flex flex-wrap gap-1.5">
            {answer.sources.map((s) => {
              const external = s.href.startsWith('http');
              const inner = (
                <>
                  <Icon name={SOURCE_ICON[s.type]} size={13} className="text-ai-ink" />
                  <span className="truncate">{s.title}</span>
                  {external && <ExternalLink size={11} className="text-faint" />}
                </>
              );
              const cls =
                'chip-surface inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-small font-medium hover:border-ai-line [&>span]:truncate';
              return (
                <li key={`${s.type}:${s.id}`} className="min-w-0 max-w-full">
                  {external ? (
                    <a href={s.href} target="_blank" rel="noreferrer" className={cls}>
                      {inner}
                    </a>
                  ) : (
                    <Link href={s.href} className={cls}>
                      {inner}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {answer.actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {answer.actions.map((a) => (
            <Button key={a.href} asChild size="sm" variant={a.primary ? 'primary' : 'secondary'}>
              <Link href={a.href}>
                {a.label} <ArrowRight size={13} />
              </Link>
            </Button>
          ))}
        </div>
      )}
      {onFollowUp && answer.follow_ups.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-t border-line pt-3">
          {answer.follow_ups.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => onFollowUp(f)}
              className="rounded-full px-3 py-1 text-small font-medium text-ai-ink hover:bg-ai-mark"
            >
              {f}
            </button>
          ))}
        </div>
      )}
      <p className="text-caption text-faint">
        {answer.mode === 'live'
          ? 'Written by AI from your records only. Check it before acting.'
          : 'Built from your records. No AI model is configured, so this is a plain summary.'}
      </p>
    </div>
  );
}

/** The thread. Used inside the drawer and inline on Grow. */
export function AskThread({
  compact = false,
  emptyState,
}: {
  compact?: boolean;
  emptyState?: ReactNode;
}) {
  const { thread, busy, ask, scope } = useAskGrid();
  const reduce = useReducedMotion();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'end' });
  }, [thread.length, busy, reduce]);
  if (!thread.length && !busy) return <>{emptyState}</>;
  return (
    <ol className="flex flex-col gap-4" aria-live="polite" aria-label="Ask Grid conversation">
      {thread.map((t) => (
        <motion.li
          key={t.id}
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EASE_OUT }}
          className={cn(t.role === 'user' ? 'self-end' : 'self-stretch')}
        >
          {t.role === 'user' ? (
            <p className="max-w-[85%] rounded-[18px] rounded-br-[6px] bg-ai-ink px-4 py-2.5 text-body text-white">
              {t.text}
            </p>
          ) : t.error ? (
            <div
              className="rounded-card border border-danger/30 bg-danger-soft p-4 text-ui text-danger"
              role="alert"
            >
              {t.error}
            </div>
          ) : t.answer ? (
            <div className="card p-5">
              <AskAnswerView
                answer={t.answer}
                compact={compact}
                onFollowUp={(q) => void ask(q, scope)}
              />
            </div>
          ) : null}
        </motion.li>
      ))}
      {busy && <Thinking />}
      <div ref={end} />
    </ol>
  );
}

function scopeLabel(
  scope: Scope,
  people: { id: string; name: string }[],
  chats: { id: string; person_id: string }[],
) {
  if (scope.type === 'person') return people.find((p) => p.id === scope.id)?.name;
  if (scope.type === 'chat') {
    const c = chats.find((c) => c.id === scope.id);
    return c
      ? `Chat with ${people.find((p) => p.id === c.person_id)?.name?.split(' ')[0] || 'someone'}`
      : undefined;
  }
  if (scope.type === 'practice') return 'Practice';
  return undefined;
}

/** Global drawer. Hidden on Grow, which hosts the full workspace inline. */
export function AskGridPanel() {
  const { open, closePanel, scope, thread, reset, history, ask } = useAskGrid();
  const { state } = useWorkspace();
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closePanel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, closePanel]);
  const label = scopeLabel(scope, state.people, state.chats);
  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Click anywhere outside the pane to close it. Invisible, so the page stays readable. */}
          <button
            type="button"
            aria-label="Close Ask Grid"
            onClick={closePanel}
            className="fixed inset-0 z-[59] cursor-default bg-transparent"
          />
          <motion.aside
            role="dialog"
            aria-label="Ask Grid"
            data-tour="ask-panel"
            initial={reduce ? false : { x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            className="card-insight fixed inset-x-2 bottom-2 top-2 z-[60] flex flex-col overflow-hidden rounded-[16px] shadow-float md:inset-x-auto md:right-3 md:w-[420px]"
          >
            <header className="flex items-center gap-2 border-b border-ai-line/40 px-4 py-3">
              <AskGridMark size={16} />
              <h2 className="text-title">Ask Grid</h2>
              {label && (
                <span className="truncate rounded-full bg-ai-mark px-2.5 py-0.5 text-caption font-semibold text-ai-ink">
                  {label}
                </span>
              )}
              <div className="ml-auto flex items-center gap-1">
                {thread.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={reset}>
                    New
                  </Button>
                )}
                <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={closePanel}>
                  <X size={18} />
                </Button>
              </div>
            </header>
            <div className="flex-1 overflow-y-auto px-4 py-4">
              <AskThread
                compact
                emptyState={
                  <div className="flex flex-col gap-5">
                    <p className="text-body text-muted">
                      Ask about your people, past conversations, practice sessions or what to learn
                      next. Answers come from your own records.
                    </p>
                    {history.length > 0 && (
                      <div>
                        <p className="eyebrow mb-2">Recent</p>
                        <ul className="flex flex-col">
                          {history.slice(0, 5).map((h) => (
                            <li key={h}>
                              <button
                                type="button"
                                onClick={() => void ask(h, scope)}
                                className="w-full rounded-[10px] px-2 py-1.5 text-left text-ui hover:bg-well"
                              >
                                {h}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                }
              />
            </div>
            <div className="border-t border-insight-line/60 p-3">
              <AskGridInput scope={scope} inline showPrompts={thread.length === 0} autoFocus />
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

/**
 * Floating chatbot launcher, bottom right. Hovering the Grid mark slides suggested questions up from the
 * icon; clicking one asks it straight away. Hidden while the pane is open.
 */
export function AskGridLauncher() {
  const { open, openPanel, ask } = useAskGrid();
  const { state, ready } = useWorkspace();
  const reduce = useReducedMotion();
  const [hover, setHover] = useState(false);
  const prompts = useMemo(() => suggestedPrompts(state), [state]);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hover) return;
    const off = (e?: Event) => {
      if (e && wrap.current?.contains(e.target as Node)) return;
      setHover(false);
    };
    window.addEventListener('pointerdown', off, true);
    window.addEventListener('scroll', off, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', off, true);
      window.removeEventListener('scroll', off);
    };
  }, [hover]);
  if (!ready || open || !state.profile.onboarded) return null;
  return (
    <div
      ref={wrap}
      className="fixed bottom-5 right-4 z-[65] hidden flex-col items-end gap-2 lg:flex"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setHover(false)}
    >
      <AnimatePresence>
        {hover && (
          <motion.ul
            key="prompts"
            aria-label="Suggested questions"
            className="flex flex-col items-end gap-1.5"
            initial="hide"
            animate="show"
            exit="hide"
            variants={{
              show: { transition: { staggerChildren: 0.05, staggerDirection: -1 } },
              hide: { transition: { staggerChildren: 0.03 } },
            }}
          >
            {prompts.map((p) => (
              <motion.li
                key={p}
                variants={{
                  hide: { opacity: 0, y: 16, scale: 0.96 },
                  show: { opacity: 1, y: 0, scale: 1 },
                }}
                transition={
                  reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 30 }
                }
              >
                <button
                  type="button"
                  onClick={() => {
                    setHover(false);
                    openPanel({ type: 'home' });
                    void ask(p, { type: 'home' });
                  }}
                  className="card rounded-full px-3.5 py-2 text-ui font-medium hover:border-ai-line hover:text-ai-ink"
                >
                  {p}
                </button>
              </motion.li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
      <motion.button
        type="button"
        aria-label="Open Ask Grid AI"
        title="Ask Grid AI: knows your people, chats and promises"
        data-tour="ask"
        onClick={() => openPanel()}
        whileHover={reduce ? undefined : { scale: 1.06 }}
        whileTap={{ scale: 0.95 }}
        className="relative flex h-14 w-14 items-center justify-center rounded-full text-white shadow-[0_10px_28px_-8px_rgb(91_69_224/0.7)] ring-4 ring-bg [background:var(--insight-bg)]"
      >
        <MarkGlyph size={30} cut="#5b45e0" />
      </motion.button>
    </div>
  );
}

/** The beat between question and answer: a soft card with three dots and a line on what it's doing. */
function Thinking() {
  const reduce = useReducedMotion();
  const steps = ['Reading your notes', 'Checking your chats', 'Putting it together'];
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => Math.min(n + 1, steps.length - 1)), 700);
    return () => clearInterval(t);
  }, [steps.length]);
  return (
    <motion.li
      role="status"
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: EASE_OUT }}
      className="card flex items-center gap-3 self-start px-4 py-3"
    >
      <AskGridMark size={16} />
      <span className="flex gap-1" aria-hidden="true">
        {[0, 1, 2].map((d) => (
          <motion.span
            key={d}
            className="h-1.5 w-1.5 rounded-full bg-ai-ink"
            animate={reduce ? undefined : { y: [0, -3, 0], opacity: [0.4, 1, 0.4] }}
            transition={{ duration: 0.9, repeat: Infinity, delay: d * 0.15, ease: 'easeInOut' }}
          />
        ))}
      </span>
      <AnimatePresence mode="wait">
        <motion.span
          key={i}
          initial={reduce ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.2 }}
          className="text-ui text-muted"
        >
          {steps[i]}…
        </motion.span>
      </AnimatePresence>
    </motion.li>
  );
}
