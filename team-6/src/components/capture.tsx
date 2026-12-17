'use client';
/*
 * Capture: after the chat, in three steps.
 *   1 Write    your words, as rough as you like. Grid shows what it will look for; no AI yet.
 *   2 Review   Grid's draft, every line linked to the note it came from. Nothing is saved yet.
 *   3 Reflect  how it felt for you. Only you can answer that; Grid never guesses.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CircleAlert,
  Hourglass,
  Lightbulb,
  MessageCircle,
  Mic,
  Plus,
  Quote,
  ShieldCheck,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { useToast } from './ui/kit';
import { AIBadge, AIFooter, useDraft } from './app-parts';
import { canHear, useHearing } from './use-voice';
import {
  SIGNALS,
  cite,
  fromReview,
  lines as splitLines,
  signals as findSignals,
  starters,
  toReview,
  touched,
  type Line,
  type Review,
  type ReviewText,
  type SignalKind,
} from '@/lib/capture';
import { cn, EASE_OUT } from '@/lib/utils';
import { dueOf, urgencyOf } from '@/lib/recommend';
import type { ActionItem, Chat, Person } from '@/lib/types';

const MIN_CHARS = 40;
const MIN_WORDS = 8;
/** What each signal looks like while writing: an underline, never a fill, so writing stays calm. */
const SIG: Record<SignalKind, { dot: string; line: string }> = {
  learned: { dot: 'bg-accent', line: 'decoration-accent/70' },
  promise: { dot: 'bg-warn-mark', line: 'decoration-warn-mark/80' },
  offer: { dot: 'bg-success', line: 'decoration-success/70' },
  thread: { dot: 'bg-fg/50', line: 'decoration-fg/40' },
};

/* ---------------------------------------------------------------- steps */

export function CaptureSteps({ step }: { step: 1 | 2 | 3 | 4 }) {
  const items = ['Write your notes', 'Review Grid’s draft', 'How it felt'];
  return (
    <ol
      className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-2 text-small"
      aria-label="Capture steps"
    >
      {items.map((label, i) => {
        const n = i + 1;
        const done = step > n;
        const on = step === n;
        return (
          <li key={label} className="flex items-center gap-2">
            {i > 0 && <span className="h-px w-5 bg-line-strong sm:w-8" aria-hidden="true" />}
            <span
              aria-current={on ? 'step' : undefined}
              className={cn(
                'flex items-center gap-2 font-semibold',
                on ? 'text-fg' : done ? 'text-muted' : 'text-faint',
              )}
            >
              <span
                className={cn(
                  'grid h-6 w-6 place-items-center rounded-full text-caption',
                  done
                    ? 'bg-success text-white'
                    : on
                      ? n === 2
                        ? 'bg-ai-ink text-bg'
                        : 'bg-fg text-bg'
                      : 'border border-line-strong',
                )}
              >
                {done ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : n}
              </span>
              {label}
              {done && <span className="sr-only">(done)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------------------------------------------------------------- write + review */

export function CaptureFlow({ chat, person }: { chat: Chat; person: Person }) {
  const { state, demo, draftDebrief, generate } = useWorkspace();
  const toast = useToast();
  const first = person.name.split(' ')[0];
  const [draft, setDraft, clear] = useDraft(`grid:notes:${state.profile.id}:${chat.id}`, {
    notes: '',
  });
  const notes = draft.notes;
  const [review, setReview] = useState<Review | null>(null);
  const [reviewedNotes, setReviewedNotes] = useState('');
  const [mode, setMode] = useState('mock');
  const [busy, setBusy] = useState<'' | 'draft' | 'save'>('');
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const top = useRef<HTMLDivElement>(null);

  async function makeDraft() {
    setBusy('draft');
    setError('');
    try {
      const r = await draftDebrief({ person_id: person.id, chat_id: chat.id, notes });
      setReview(toReview(r.draft));
      setReviewedNotes(notes);
      setMode(r.mode);
      setWarning(
        r.truncated
          ? 'Your notes are long. Grid drafted from the first 20,000 characters; all of them are saved.'
          : '',
      );
      top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  async function save() {
    if (!review) return;
    setBusy('save');
    setError('');
    try {
      const reviewed = fromReview(review);
      await generate({
        kind: 'debrief',
        person_id: person.id,
        chat_id: chat.id,
        notes: reviewedNotes,
        reviewed,
      });
      clear();
      const n = reviewed.action_items.filter((a) => a.owner === 'me').length;
      toast({
        text: `Saved to ${first}’s story${n ? `. ${n} next step${n === 1 ? '' : 's'} added` : ''}.`,
      });
    } catch (e) {
      setError((e as Error).message);
      setBusy('');
    }
  }

  return (
    <div ref={top} className="scroll-mt-6">
      <CaptureSteps step={review ? 2 : 1} />
      {error && (
        <p className="mb-4 rounded-field bg-danger-soft px-4 py-3 text-ui text-danger" role="alert">
          {error}
        </p>
      )}
      {warning && review && (
        <p
          className="mb-4 rounded-field bg-surface-2 px-4 py-3 text-small text-muted"
          role="status"
        >
          {warning}
        </p>
      )}
      {review ? (
        <ReviewStep
          review={review}
          onChange={setReview}
          notes={reviewedNotes}
          person={person}
          mock={demo || mode === 'mock'}
          saving={busy === 'save'}
          onBack={() => {
            setReview(null);
            setError('');
          }}
          onSave={() => void save()}
        />
      ) : (
        <WriteStep
          chat={chat}
          person={person}
          notes={notes}
          setNotes={(v) => setDraft({ notes: v })}
          drafting={busy === 'draft'}
          onDraft={() => void makeDraft()}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- 1 write */

function WriteStep({
  chat,
  person,
  notes,
  setNotes,
  drafting,
  onDraft,
}: {
  chat: Chat;
  person: Person;
  notes: string;
  setNotes: (v: string) => void;
  drafting: boolean;
  onDraft: () => void;
}) {
  const first = person.name.split(' ')[0];
  const area = useRef<HTMLTextAreaElement>(null);
  const [active, setActive] = useState<SignalKind | null>(null);
  const ls = useMemo(() => splitLines(notes), [notes]);
  const found = useMemo(() => findSignals(notes, person.name), [notes, person.name]);
  const kindOf = useMemo(() => {
    const m = new Map<number, SignalKind>();
    for (const s of SIGNALS) for (const i of found[s.id]) if (!m.has(i)) m.set(i, s.id);
    return m;
  }, [found]);
  const words = notes.trim() ? notes.trim().split(/\s+/).length : 0;
  const ready = notes.trim().length >= MIN_CHARS && words >= MIN_WORDS;
  const covered = SIGNALS.filter((s) => found[s.id].length).length;
  const prep = chat.prep_json;

  /** Insert at the caret, on its own line when the caret sits mid-thought. */
  function insert(text: string) {
    const el = area.current;
    const at = el ? el.selectionStart : notes.length;
    const before = notes.slice(0, at);
    const after = notes.slice(at);
    const lead = before && !/\n\s*$/.test(before) ? (/[.!?]\s*$/.test(before) ? ' ' : '\n') : '';
    const next = `${before.replace(/[ \t]+$/, '')}${lead}${text}`;
    setNotes(next + after);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="min-w-0" aria-labelledby="capture-title">
        <div className="card overflow-hidden">
          <div className="px-5 pt-5 md:px-6 md:pt-6">
            <h2 id="capture-title" className="text-section leading-tight">
              What happened with {first}?
            </h2>
            <p className="mt-1 text-ui text-muted">
              Write it the way you’d tell a friend. Fragments and typos are fine.
            </p>
          </div>
          <div
            className="mt-4 flex flex-wrap items-center gap-1.5 border-y border-line bg-surface-2/50 px-4 py-2.5 md:px-5"
            role="toolbar"
            aria-label="Sentence starters"
          >
            <span className="mr-1 text-small font-semibold text-muted">Start with</span>
            {starters(person.name).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => insert(s.text)}
                className="h-8 rounded-full border border-line bg-surface px-3 text-small font-medium text-fg transition-colors hover:border-line-strong hover:bg-surface-2"
              >
                {s.label}
              </button>
            ))}
            <Dictate onText={(t) => insert(t.replace(/^\w/, (c) => c.toUpperCase()))} />
          </div>
          <Editor
            area={area}
            notes={notes}
            setNotes={setNotes}
            ls={ls}
            kindOf={kindOf}
            active={active}
            placeholder={`${first} said the best portfolios show the messy middle…\nWhat surprised me: …\nI’ll send …`}
          />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line px-5 py-2.5 text-small text-muted md:px-6">
            <span className="flex items-center gap-1.5">
              <ShieldCheck size={14} aria-hidden="true" />
              Private to you. Never used to train AI. Leave out health, money or legal details about
              others.
            </span>
            <span className="tabular-nums">
              {words} {words === 1 ? 'word' : 'words'}
            </span>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 rounded-card border border-ai-line bg-ai-mark/40 p-4 sm:flex-row sm:items-center sm:justify-between md:px-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ai-mark text-ai-ink">
              <Sparkles size={16} aria-hidden="true" />
            </span>
            <div className="text-ui">
              <p className="font-semibold">Grid drafts a summary and your next steps.</p>
              <p className="text-muted">
                {ready
                  ? 'You review every line before anything is saved.'
                  : `Write a few more words first: what you learned, or what you agreed to do.`}
              </p>
            </div>
          </div>
          <Button onClick={onDraft} disabled={!ready || drafting} className="sm:shrink-0">
            <Sparkles size={15} aria-hidden="true" />
            {drafting ? 'Drafting…' : 'Draft with Grid'}
          </Button>
        </div>
        {drafting && <DraftingState name={first} />}
      </section>

      <aside
        className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start"
        aria-label="Writing help"
      >
        <section className="rounded-card border border-line bg-surface-2/40 p-4 lg:p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-body font-semibold">What Grid will look for</h3>
            <span className="text-caption tabular-nums text-muted">{covered} of 4 so far</span>
          </div>
          <ul className="mt-3 flex flex-col gap-1">
            {SIGNALS.map((s) => {
              const n = found[s.id].length;
              return (
                <li key={s.id}>
                  <div
                    onMouseEnter={() => setActive(s.id)}
                    onMouseLeave={() => setActive(null)}
                    className={cn(
                      'flex items-start gap-2.5 rounded-field px-2 py-2 transition-colors',
                      active === s.id && n ? 'bg-surface' : '',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full',
                        n
                          ? `${SIG[s.id].dot} text-white`
                          : 'border border-dashed border-line-strong',
                      )}
                      aria-hidden="true"
                    >
                      {n > 0 && <Check size={12} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-ui font-medium">
                        {s.label}
                        {n > 1 && <span className="text-muted"> · {n}</span>}
                        <span className="sr-only">{n ? ' found' : ' not yet'}</span>
                      </span>
                      <span className="block text-small text-muted">
                        {n ? quote(ls, found[s.id][0]) : s.empty}
                      </span>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 border-t border-line pt-3 text-caption text-muted">
            None of these are required. Underlines show what Grid spotted; point at a row to see it.
          </p>
        </section>

        {prep && (
          <section className="rounded-card border border-line p-4 lg:p-5">
            <h3 className="text-body font-semibold">From your prep</h3>
            <p className="mt-1 text-small text-muted">
              Jog your memory. Add a question to your notes, then write what {first} said.
            </p>
            <ul className="mt-3 flex flex-col gap-1.5">
              {prep.questions.map((q) => {
                const asked = chat.checked_questions.includes(q.text);
                return (
                  <li key={q.text}>
                    <button
                      type="button"
                      onClick={() => insert(`Asked: “${q.text}” ${first} said `)}
                      className="group flex w-full items-start gap-2.5 rounded-field px-2 py-2 text-left transition-colors hover:bg-surface-2"
                    >
                      <Plus
                        size={15}
                        className="mt-0.5 shrink-0 text-muted group-hover:text-fg"
                        aria-hidden="true"
                      />
                      <span className="text-ui leading-snug">
                        {q.text}
                        {asked && (
                          <span className="ml-1.5 whitespace-nowrap text-caption font-semibold text-success">
                            asked
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 border-t border-line pt-3 text-small text-muted">
              <span className="font-semibold text-fg">You planned to close with:</span>{' '}
              {prep.close_with_ask}
            </p>
          </section>
        )}
      </aside>
    </div>
  );
}

const quote = (ls: Line[], i: number) => {
  const t = ls[i]?.text || '';
  return `“${t.length > 70 ? `${t.slice(0, 68).trimEnd()}…` : t}”`;
};

/** A textarea over a mirror that underlines what Grid spotted. Both share one grid cell. */
function Editor({
  area,
  notes,
  setNotes,
  ls,
  kindOf,
  active,
  placeholder,
}: {
  area: React.RefObject<HTMLTextAreaElement | null>;
  notes: string;
  setNotes: (v: string) => void;
  ls: Line[];
  kindOf: Map<number, SignalKind>;
  active: SignalKind | null;
  placeholder: string;
}) {
  const type =
    'col-start-1 row-start-1 whitespace-pre-wrap break-words px-5 py-4 text-body leading-[1.75] md:px-6';
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const l of ls) {
    if (l.start > at) parts.push(notes.slice(at, l.start));
    const k = kindOf.get(l.i);
    parts.push(
      k ? (
        <span
          key={l.i}
          className={cn(
            'underline decoration-2 underline-offset-[5px] transition-colors',
            SIG[k].line,
            active === k && 'rounded-[3px] bg-ai-mark',
          )}
        >
          {notes.slice(l.start, l.end)}
        </span>
      ) : (
        notes.slice(l.start, l.end)
      ),
    );
    at = l.end;
  }
  parts.push(notes.slice(at));
  return (
    <div className="grid">
      <div aria-hidden="true" className={cn(type, 'pointer-events-none text-transparent')}>
        {parts}
        {'​'}
      </div>
      <label htmlFor="capture-notes" className="sr-only">
        Your notes
      </label>
      <textarea
        id="capture-notes"
        ref={area}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder={placeholder}
        maxLength={100000}
        className={cn(
          type,
          'min-h-[300px] resize-none overflow-hidden bg-transparent text-fg caret-accent outline-none placeholder:text-faint [field-sizing:content] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]',
        )}
      />
    </div>
  );
}

/** Speak your notes. The browser turns speech into text; Grid never receives audio. */
function Dictate({ onText }: { onText: (t: string) => void }) {
  const hear = useHearing();
  const [supported, setSupported] = useState(false);
  useEffect(() => queueMicrotask(() => setSupported(canHear())), []);
  useEffect(() => {
    if (hear.state !== 'heard' || !hear.text) return;
    const t = hear.text;
    queueMicrotask(() => {
      onText(t.endsWith('.') ? `${t} ` : `${t}. `);
      hear.cancel();
    });
  }, [hear, onText]);
  if (!supported) return null;
  const on = hear.state === 'listening' || hear.state === 'starting';
  return (
    <div className="ml-auto flex min-w-0 items-center gap-2">
      {on && (
        <span className="max-w-[260px] truncate text-small italic text-muted" aria-live="polite">
          {hear.interim || 'Listening…'}
        </span>
      )}
      {hear.problem === 'blocked' && (
        <span className="text-small text-danger">Microphone is blocked in your browser.</span>
      )}
      <button
        type="button"
        onClick={() => (on ? hear.finish() : hear.start())}
        aria-pressed={on}
        className={cn(
          'flex h-8 items-center gap-1.5 rounded-full px-3 text-small font-semibold transition-colors',
          on ? 'bg-danger text-white' : 'border border-line bg-surface hover:bg-surface-2',
        )}
      >
        {on ? (
          <Square size={11} fill="currentColor" aria-hidden="true" />
        ) : (
          <Mic size={14} aria-hidden="true" />
        )}
        {on ? 'Stop' : 'Dictate'}
      </button>
    </div>
  );
}

function DraftingState({ name }: { name: string }) {
  const steps = [
    'Reading your notes, line by line',
    `Pulling out what you learned and what you promised ${name}`,
    'Linking each point back to your words',
  ];
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => Math.min(x + 1, steps.length - 1)), 1400);
    return () => clearInterval(t);
  }, [steps.length]);
  return (
    <div className="card-insight mt-4 p-5" role="status" aria-live="polite">
      <AIBadge state="working" />
      <ul className="mt-3 flex flex-col gap-2 text-ui">
        {steps.map((s, n) => (
          <li
            key={s}
            className={cn(
              'flex items-center gap-2.5',
              n > i ? 'text-faint' : n < i ? 'text-muted' : 'font-semibold text-ai-ink',
            )}
          >
            {n < i ? (
              <Check size={14} aria-hidden="true" />
            ) : (
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  n === i ? 'animate-pulse bg-ai-ink' : 'bg-line-strong',
                )}
              />
            )}
            {s}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------------- 2 review */

export function ReviewStep({
  review,
  onChange,
  notes,
  person,
  mock,
  saving,
  onBack,
  onSave,
}: {
  review: Review;
  onChange: (r: Review) => void;
  notes: string;
  person: Person;
  mock: boolean;
  saving: boolean;
  onBack: () => void;
  onSave: () => void;
}) {
  const first = person.name.split(' ')[0];
  const ls = useMemo(() => splitLines(notes), [notes]);
  const [active, setActive] = useState<number | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const src = (t: string) => cite(t, ls, person.name);
  const keptT = review.takeaways.filter((x) => x.keep).length;
  const mine = review.actions.filter((x) => x.keep && x.owner === 'me').length;
  const theirs = review.actions.filter((x) => x.keep && x.owner === 'them').length;
  const unsupported = [...review.takeaways, ...review.actions].filter(
    (x) => x.keep && x.origin === 'ai' && src(x.text) === null,
  ).length;
  const t = touched(review);

  useEffect(() => {
    if (active === null) return;
    panel.current
      ?.querySelector<HTMLElement>(`[data-line="${active}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }, [active, reduce]);

  const set = (patch: Partial<Review>) => onChange({ ...review, ...patch });
  const edit = <T extends ReviewText>(x: T, text: string): T => ({ ...x, text, origin: 'edited' });

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
      <section className="min-w-0" aria-labelledby="review-title">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="review-title" className="text-section leading-tight">
              Check Grid’s draft
            </h2>
            <p className="mt-1 max-w-xl text-ui text-muted">
              Every line points back to your notes. Fix anything Grid got wrong and remove what you
              don’t want kept. Nothing is saved yet.
            </p>
          </div>
          <AIBadge />
        </div>

        <div className="card-insight divide-y divide-ai-line/60">
          <Section title="Summary" origin={review.summary.origin}>
            <Grow
              label="Summary"
              value={review.summary.text}
              onChange={(v) => set({ summary: edit(review.summary, v) })}
              className="text-title leading-[1.65]"
            />
          </Section>

          <Section title="What you learned" count={`${keptT} of ${review.takeaways.length} kept`}>
            {review.takeaways.length ? (
              <ul className="flex flex-col gap-1">
                {review.takeaways.map((x, i) => (
                  <Row
                    key={x.key}
                    item={x}
                    source={src(x.text)}
                    ls={ls}
                    onHover={setActive}
                    onText={(v) =>
                      set({ takeaways: review.takeaways.map((y, j) => (j === i ? edit(y, v) : y)) })
                    }
                    onKeep={(keep) =>
                      set({
                        takeaways: review.takeaways.map((y, j) => (j === i ? { ...y, keep } : y)),
                      })
                    }
                  />
                ))}
              </ul>
            ) : (
              <Empty>Grid didn’t find a takeaway. Add one to your notes if something stuck.</Empty>
            )}
          </Section>

          <Section title="Next steps" count={`${mine} yours · ${theirs} ${first}’s`}>
            {review.actions.length ? (
              <ul className="flex flex-col gap-1">
                {review.actions.map((x, i) => (
                  <Row
                    key={x.key}
                    item={x}
                    source={src(x.text)}
                    ls={ls}
                    onHover={setActive}
                    onText={(v) =>
                      set({ actions: review.actions.map((y, j) => (j === i ? edit(y, v) : y)) })
                    }
                    onKeep={(keep) =>
                      set({ actions: review.actions.map((y, j) => (j === i ? { ...y, keep } : y)) })
                    }
                  >
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <div
                        role="radiogroup"
                        aria-label={`Whose step: ${x.text}`}
                        className="inline-flex rounded-full border border-line bg-surface p-0.5"
                      >
                        {(['me', 'them'] as const).map((o) => (
                          <button
                            key={o}
                            type="button"
                            role="radio"
                            aria-checked={x.owner === o}
                            disabled={!x.keep}
                            onClick={() =>
                              set({
                                actions: review.actions.map((y, j) =>
                                  j === i ? { ...y, owner: o, origin: 'edited' } : y,
                                ),
                              })
                            }
                            className={cn(
                              'h-6 rounded-full px-2.5 text-caption font-semibold transition-colors',
                              x.owner === o ? 'bg-fg text-bg' : 'text-muted hover:text-fg',
                            )}
                          >
                            {o === 'me' ? 'Yours' : `${first}’s`}
                          </button>
                        ))}
                      </div>
                      {x.due_hint && (
                        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-caption text-muted">
                          {x.due_hint}
                        </span>
                      )}
                    </div>
                  </Row>
                ))}
              </ul>
            ) : (
              <Empty>
                No promises found. If you agreed to do something, add “I’ll …” to your notes.
              </Empty>
            )}
          </Section>

          <Section title="A thread for next time" origin={review.thread.origin}>
            {review.thread.text ? (
              <Grow
                label="A thread for next time"
                value={review.thread.text}
                onChange={(v) => set({ thread: edit(review.thread, v) })}
                className="text-body"
              />
            ) : (
              <Empty>Nothing yet. You can add one later from {first}’s page.</Empty>
            )}
          </Section>
        </div>
        <AIFooter
          mock={mock}
          text="Drafted by Grid from your notes only. It can miss or misread things."
        />

        <div className="sticky bottom-[calc(84px+env(safe-area-inset-bottom))] z-10 mt-5 lg:bottom-3 flex flex-col gap-3 rounded-card border border-line bg-surface/95 p-4 shadow-[var(--shadow-float)] backdrop-blur sm:flex-row sm:items-center sm:justify-between md:px-5">
          <div className="text-small">
            <p className="font-semibold">
              Saving adds {mine} next step{mine === 1 ? '' : 's'} and updates {first}’s story.
            </p>
            <p className="text-muted">
              {unsupported > 0 ? (
                <span className="inline-flex items-center gap-1 text-[#8a5a00] dark:text-[#e0b44c]">
                  <CircleAlert size={13} aria-hidden="true" />
                  {unsupported} line{unsupported === 1 ? '' : 's'} not found in your notes. Check{' '}
                  {unsupported === 1 ? 'it' : 'them'}.
                </span>
              ) : t.edited || t.removed ? (
                `You edited ${t.edited} and removed ${t.removed}. The rest is as Grid drafted it.`
              ) : (
                'Your follow-up is written from what you keep here.'
              )}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="ghost" onClick={onBack} disabled={saving}>
              <ArrowLeft size={15} aria-hidden="true" /> Edit notes
            </Button>
            <Button onClick={onSave} disabled={saving}>
              {saving ? 'Saving…' : `Save to ${first}’s story`}
              {!saving && <ArrowRight size={15} aria-hidden="true" />}
            </Button>
          </div>
        </div>
      </section>

      <aside
        className="max-lg:order-first lg:sticky lg:top-6 lg:self-start"
        aria-label="Your notes"
      >
        <div className="rounded-card border border-line bg-surface p-4 lg:p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-body font-semibold">Your notes</h3>
            <span className="text-caption text-muted">Your words, unchanged</span>
          </div>
          <div
            ref={panel}
            className="mt-3 max-h-[60vh] overflow-y-auto pr-1 text-ui leading-[1.7] max-lg:max-h-48"
          >
            {ls.map((l) => (
              <motion.p
                key={l.i}
                data-line={l.i}
                animate={{ opacity: active === null || active === l.i ? 1 : 0.45 }}
                transition={{ duration: 0.15, ease: EASE_OUT }}
                className={cn(
                  'rounded-[6px] px-1.5 py-0.5 -mx-1.5',
                  active === l.i && 'bg-ai-mark ring-1 ring-ai-line',
                )}
              >
                {l.text}
              </motion.p>
            ))}
          </div>
          <p className="mt-3 border-t border-line pt-3 text-caption text-muted">
            Point at a line in the draft to see where it came from.
          </p>
        </div>
      </aside>
    </div>
  );
}

function Section({
  title,
  count,
  origin,
  children,
}: {
  title: string;
  count?: string;
  origin?: 'ai' | 'edited';
  children: React.ReactNode;
}) {
  return (
    <section className="px-5 py-4 md:px-6 md:py-5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-small font-semibold text-muted">{title}</h3>
        {origin === 'edited' ? (
          <AIBadge state="edited" />
        ) : count ? (
          <span className="text-caption tabular-nums text-muted">{count}</span>
        ) : null}
      </div>
      {children}
    </section>
  );
}
const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="text-ui text-muted">{children}</p>
);

/** One drafted line: keep it, fix it, see where it came from. */
function Row({
  item,
  source,
  ls,
  onHover,
  onText,
  onKeep,
  children,
}: {
  item: ReviewText;
  source: number | null;
  ls: Line[];
  onHover: (i: number | null) => void;
  onText: (v: string) => void;
  onKeep: (keep: boolean) => void;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li
      onMouseEnter={() => onHover(source)}
      onMouseLeave={() => onHover(null)}
      onFocusCapture={() => onHover(source)}
      onBlurCapture={() => onHover(null)}
      className={cn(
        'group -mx-2 flex items-start gap-2.5 rounded-field px-2 py-1.5 transition-colors',
        item.keep ? 'hover:bg-surface/60' : 'opacity-60',
      )}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={item.keep}
        aria-label={item.keep ? `Remove: ${item.text}` : `Keep: ${item.text}`}
        onClick={() => onKeep(!item.keep)}
        className={cn(
          'mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border transition-colors',
          item.keep ? 'border-fg bg-fg text-bg' : 'border-line-strong bg-surface',
        )}
      >
        {item.keep && <Check size={13} strokeWidth={3} aria-hidden="true" />}
      </button>
      <div className="min-w-0 flex-1">
        <Grow
          label={item.text}
          value={item.text}
          onChange={onText}
          disabled={!item.keep}
          className={cn('text-body', !item.keep && 'line-through')}
        />
        {children}
        <div className="mt-0.5 flex flex-wrap items-center gap-2">
          {source !== null ? (
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              className="inline-flex h-6 items-center gap-1 rounded-full px-1.5 text-caption font-medium text-ai-ink hover:bg-ai-mark"
            >
              <Quote size={11} aria-hidden="true" /> From your notes
            </button>
          ) : item.origin === 'edited' ? null : (
            <span className="inline-flex h-6 items-center gap-1 rounded-full bg-warn-soft px-2 text-caption font-semibold text-warn">
              <CircleAlert size={12} aria-hidden="true" /> Not found in your notes
            </span>
          )}
          {item.origin === 'edited' && <AIBadge state="edited" className="h-5 text-caption" />}
        </div>
        <AnimatePresence initial={false}>
          {open && source !== null && (
            <motion.blockquote
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <p className="mt-1.5 border-l-2 border-ai-line pl-3 text-ui text-muted">
                {ls[source]?.text}
              </p>
            </motion.blockquote>
          )}
        </AnimatePresence>
      </div>
      {item.keep && (
        <button
          type="button"
          onClick={() => onKeep(false)}
          aria-label={`Remove: ${item.text}`}
          className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted opacity-100 transition-opacity hover:bg-surface hover:text-fg md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

/** A borderless text field that grows with its text: the draft reads like a document, edits in place. */
function Grow({
  label,
  value,
  onChange,
  disabled,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <textarea
      aria-label={label}
      value={value}
      disabled={disabled}
      rows={1}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'block w-full resize-none rounded-[6px] bg-transparent px-1 -mx-1 py-0.5 leading-[1.55] text-fg outline-none [field-sizing:content] hover:bg-surface/60 focus:bg-surface focus:shadow-[0_0_0_2px_var(--accent)] disabled:hover:bg-transparent',
        className,
      )}
    />
  );
}

/* ---------------------------------------------------------------- saved record */

export function CaptureRecord({ chat, person }: { chat: Chat; person: Person }) {
  const { state, demo } = useWorkspace();
  const d = chat.debrief_json!;
  const first = person.name.split(' ')[0];
  const ls = useMemo(() => splitLines(chat.notes_raw || ''), [chat.notes_raw]);
  const [showNotes, setShowNotes] = useState(false);
  const mine = state.action_items.filter((a) => a.chat_id === chat.id);
  // Their side of the next step: what they offered. Shown, not checked off (it's theirs to do).
  const theirs = [
    ...mine.filter((a) => a.owner === 'them').map((a) => a.text),
    ...d.action_items
      .filter((a) => a.owner === 'them')
      .map((a) => a.text)
      .filter((t) => !mine.some((m) => m.text === t)),
  ];
  const yours = mine.filter((a) => a.owner !== 'them');
  // The summary repeats lines shown below; keep only what is new, so nothing is read twice.
  const norm = (t: string) =>
    t
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, '')
      .trim();
  const shown = new Set([...d.takeaways, ...d.action_items.map((a) => a.text)].map(norm));
  const lead = (d.summary.match(/[^.!?]+[.!?]+/g) || [d.summary])
    .map((x) => x.trim())
    .filter((x) => x && !shown.has(norm(x)))
    .join(' ');
  const mock = demo || chat.ai_mode === 'mock';
  return (
    <div className="grid gap-4">
      <section className="card overflow-hidden" aria-labelledby="record-title">
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 md:px-6">
          <div className="min-w-0">
            <h2 id="record-title" className="text-section">
              What you took away
            </h2>
            {lead && <p className="mt-1 max-w-[62ch] text-body text-muted">{lead}</p>}
          </div>
          <AIBadge
            label={mock ? 'Sample draft from your notes' : 'Drafted by Grid from your notes'}
          />
        </header>

        <div className="grid gap-5 px-5 pb-4 pt-5 md:grid-cols-[1.4fr_1fr] md:px-6">
          <div>
            <h3 className="mb-2.5 text-small font-semibold text-muted">What you learned</h3>
            {d.takeaways.length ? (
              <ol className="flex flex-col gap-3">
                {d.takeaways.map((t, i) => (
                  <Learned
                    key={i}
                    n={d.takeaways.length > 1 ? i + 1 : 0}
                    text={t}
                    line={ls[cite(t, ls, person.name) ?? -1]?.text}
                  />
                ))}
              </ol>
            ) : (
              <Empty>No takeaways saved.</Empty>
            )}
          </div>
          {d.relationship_note && (
            <aside className="self-start rounded-[14px] bg-surface-2 p-4">
              <p className="flex items-center gap-1.5 text-small font-semibold text-ai-ink">
                <MessageCircle size={14} aria-hidden="true" /> Bring up next time
              </p>
              <p className="mt-1.5 text-body leading-snug">{d.relationship_note}</p>
            </aside>
          )}
        </div>

        <div className="px-5 pb-5 md:px-6">
          <button
            type="button"
            onClick={() => setShowNotes((s) => !s)}
            aria-expanded={showNotes}
            className="inline-flex min-h-8 items-center gap-1.5 text-small font-semibold text-muted hover:text-fg"
          >
            <Quote size={13} aria-hidden="true" />
            {showNotes ? 'Hide your original notes' : 'Show your original notes'}
          </button>
          <AnimatePresence initial={false}>
            {showNotes && (
              <motion.p
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                className="overflow-hidden whitespace-pre-wrap text-ui text-muted"
              >
                <span className="mb-1 mt-2 block border-l-2 border-line-strong pl-3">
                  {chat.notes_raw}
                </span>
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </section>

      <section className="card p-5 md:px-6" aria-labelledby="next-title">
        <h2 id="next-title" className="text-title">
          Next steps
        </h2>
        <div className="mt-3 grid gap-5 md:grid-cols-2">
          <div>
            <h3 className="mb-1 text-small font-semibold text-muted">You said you’d</h3>
            {yours.length ? (
              <ul className="flex flex-col gap-1">
                {yours.map((a) => (
                  <Commitment key={a.id} item={a} saidAt={chat.debriefed_at || chat.scheduled_at} />
                ))}
              </ul>
            ) : (
              <Empty>Nothing you promised in these notes.</Empty>
            )}
          </div>
          <div>
            <h3 className="mb-1 text-small font-semibold text-muted">{first} offered</h3>
            {theirs.length ? (
              <ul className="flex flex-col gap-1">
                {theirs.map((t) => (
                  <li key={t} className="flex items-start gap-3 py-2">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
                      <Hourglass size={11} aria-hidden="true" />
                    </span>
                    <span className="text-ui">{t}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>Nothing from {first} yet.</Empty>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

/** "next week" → a real date, so a hint becomes one tap instead of a blank date field. */
const shortDate = (d: Date) =>
  new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric' }).format(d);

/** One thing you promised: a check, the words, and a due date as a chip rather than a raw field. */
function Commitment({ item: a, saidAt }: { item: ActionItem; saidAt?: string | null }) {
  const { command } = useWorkspace();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const [now] = useState(() => Date.now());
  // Same reading as Home's Grid Insights: a set date, else the words they used ("this week"),
  // counted from the day they said them. One rule, so both screens show the same date.
  const resolved = dueOf(a, saidAt ? Date.parse(saidAt) : now);
  const due = resolved ? new Date(resolved.at) : null;
  const fromWords = resolved?.source === 'due_hint';
  const overdue = !a.done && urgencyOf(resolved, now) === 'overdue';
  async function save(patch: { done?: boolean; due_at?: string | null }) {
    setBusy(true);
    try {
      await command({ action: 'action', payload: { id: a.id, done: a.done, ...patch } });
    } catch (e) {
      toast({ text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  const pick = () => {
    const el = picker.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
    }
  };
  return (
    <motion.li layout className="flex items-start gap-3 py-2">
      <button
        type="button"
        role="checkbox"
        aria-checked={a.done}
        aria-label={`${a.done ? 'Mark open' : 'Mark done'}: ${a.text}`}
        disabled={busy}
        onClick={() => void save({ done: !a.done })}
        className={cn(
          'mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border-[1.5px] transition-colors',
          a.done
            ? 'border-success bg-success text-white'
            : 'border-line-strong hover:border-accent',
        )}
      >
        {a.done && <Check size={13} strokeWidth={3} aria-hidden="true" />}
      </button>
      <div className="relative min-w-0 flex-1">
        <p className={cn('text-ui', a.done && 'text-muted line-through')}>{a.text}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {due ? (
            <button
              type="button"
              onClick={pick}
              className={cn(
                'inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-caption font-semibold',
                overdue ? 'bg-danger-soft text-danger' : 'bg-surface-2 text-fg hover:bg-line',
              )}
            >
              <CalendarDays size={12} aria-hidden="true" />
              {overdue ? 'Was due ' : 'Due '}
              {shortDate(due)}
              {fromWords && <span className="font-normal opacity-80">({a.due_hint})</span>}
            </button>
          ) : (
            <button
              type="button"
              onClick={pick}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-line-strong px-2.5 text-caption font-medium text-muted hover:border-accent hover:text-fg"
            >
              <CalendarDays size={12} aria-hidden="true" /> Add a date
            </button>
          )}
        </div>
        <input
          ref={picker}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute h-0 w-0 opacity-0"
          value={a.due_at?.slice(0, 10) || ''}
          onChange={(e) =>
            void save({
              due_at: e.target.value ? new Date(`${e.target.value}T12:00:00`).toISOString() : null,
            })
          }
        />
      </div>
    </motion.li>
  );
}

function Learned({ n, text, line }: { n: number; text: string; line?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex gap-3">
      <span
        aria-hidden="true"
        className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent-soft text-caption font-bold text-accent"
      >
        {n || <Lightbulb size={13} />}
      </span>
      <div className="min-w-0 pt-0.5">
        <p className="text-body leading-snug">{text}</p>
        {line && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="mt-1 inline-flex items-center gap-1 text-caption font-semibold text-muted hover:text-ai-ink"
          >
            <Quote size={11} aria-hidden="true" /> {open ? 'Hide your words' : 'From your notes'}
          </button>
        )}
        {open && line && (
          <p className="mt-1.5 border-l-2 border-ai-line pl-3 text-small text-muted">{line}</p>
        )}
      </div>
    </li>
  );
}
