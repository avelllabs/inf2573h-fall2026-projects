'use client';
/*
 * Prepare: the plan for one conversation.
 *   Main   the conversation in three timed parts (open, ask, close). Grid drafts it; you make it
 *          yours by editing, swapping a question for another angle, or adding your own.
 *   Side   getting ready: when it is, what you promised to do first, rehearsal, your focus.
 *   Cue    a full-screen card for a glance during the chat.
 * Provenance follows the app-wide language: violet = drafted by Grid, pen = edited by you,
 * plain ink = your own words.
 */
import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Circle,
  Plus,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useWorkspace, jsonRequest } from './workspace';
import { Button } from './ui/button';
import { Face, Sheet, useToast } from './ui/kit';
import { AIBadge, AIFooter, formatDate } from './app-parts';
import { originOf, timePlan, whenLabel } from '@/lib/prep';
import { cn } from '@/lib/utils';
import type { Chat, Person, Prep, PrepOrigin } from '@/lib/types';

type Origin = 'ai' | 'edited' | 'yours';

export function PrepPlan({
  chat,
  person,
  onTab,
}: {
  chat: Chat;
  person: Person;
  onTab: (tab: string) => void;
}) {
  const { state, command, demo } = useWorkspace();
  const toast = useToast();
  const prep = chat.prep_json!;
  const origin = originOf(prep, chat.prep_origin);
  const first = person.name.split(' ')[0];
  const plan = timePlan(chat.duration, prep.questions.length);
  const [cue, setCue] = useState(false);
  const [error, setError] = useState('');
  const [swapping, setSwapping] = useState<number | null>(null);
  const skipped = useRef<string[]>([]);
  const mock = demo || chat.ai_mode === 'mock';

  async function save(next: Prep, o: PrepOrigin, checked = chat.checked_questions) {
    setError('');
    try {
      await command({
        action: 'chat',
        payload: { id: chat.id, prep_json: next, prep_origin: o, checked_questions: checked },
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function toggleAsked(text: string) {
    const checked = chat.checked_questions.includes(text)
      ? chat.checked_questions.filter((t) => t !== text)
      : [...chat.checked_questions, text];
    try {
      await command({ action: 'chat', payload: { id: chat.id, checked_questions: checked } });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function editQuestion(i: number, text: string) {
    const old = prep.questions[i];
    if (!text.trim() || text === old.text) return;
    const questions = prep.questions.map((q, j) => (j === i ? { ...q, text: text.trim() } : q));
    const qs = origin.questions.map((o, j) => (j === i && o === 'ai' ? ('edited' as const) : o));
    void save({ ...prep, questions }, { ...origin, questions: qs }, renameChecked(old.text, text));
  }
  function renameChecked(from: string, to: string) {
    return chat.checked_questions.map((t) => (t === from ? to.trim() : t));
  }
  function removeQuestion(i: number) {
    if (prep.questions.length <= 1) return;
    const before = { prep, origin, checked: chat.checked_questions };
    const q = prep.questions[i];
    void save(
      { ...prep, questions: prep.questions.filter((_, j) => j !== i) },
      { ...origin, questions: origin.questions.filter((_, j) => j !== i) },
      chat.checked_questions.filter((t) => t !== q.text),
    );
    toast({
      text: 'Question removed.',
      undo: () => save(before.prep, before.origin, before.checked),
    });
  }
  function addQuestion(text: string) {
    if (!text.trim() || prep.questions.length >= 8) return;
    void save(
      { ...prep, questions: [...prep.questions, { text: text.trim(), why: '' }] },
      { ...origin, questions: [...origin.questions, 'yours'] },
    );
  }
  async function swap(i: number) {
    setSwapping(i);
    setError('');
    const before = { prep, origin, checked: chat.checked_questions };
    try {
      const q: { text: string; why: string } = await jsonRequest('/api/ai/prep-question', {
        chat_id: chat.id,
        have: prep.questions.map((x) => x.text),
        skipped: skipped.current,
        ...(demo ? { demoState: state } : {}),
      });
      skipped.current = [...skipped.current, prep.questions[i].text];
      await save(
        {
          ...prep,
          questions: prep.questions.map((x, j) => (j === i ? { text: q.text, why: q.why } : x)),
        },
        { ...origin, questions: origin.questions.map((o, j) => (j === i ? 'ai' : o)) },
        chat.checked_questions.filter((t) => t !== prep.questions[i].text),
      );
      toast({
        text: 'Grid suggested another angle.',
        undo: () => save(before.prep, before.origin, before.checked),
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSwapping(null);
    }
  }

  const asked = prep.questions.filter((q) => chat.checked_questions.includes(q.text)).length;

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="min-w-0" aria-labelledby="plan-title">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <h2 id="plan-title" className="text-section leading-tight">
              Your plan for {first}
            </h2>
            <Button variant="secondary" onClick={() => setCue(true)}>
              <ScrollText size={15} aria-hidden="true" /> Cue card
            </Button>
          </div>
          {error && (
            <p
              className="mb-4 rounded-field bg-danger-soft px-4 py-3 text-ui text-danger"
              role="alert"
            >
              {error}
            </p>
          )}

          {/* The goal, in the user's words, with Grid's one-line reason underneath. */}
          <div className="card mb-5 px-5 py-4 md:px-6">
            <p className="text-small font-semibold text-muted">Your goal</p>
            <p className="mt-1 text-title font-semibold leading-snug">{chat.goal}</p>
            {prep.why_this_person && (
              <p className="mt-2 text-ui text-muted">{prep.why_this_person}</p>
            )}
          </div>

          <ol className="relative flex flex-col gap-4" aria-label="Conversation plan">
            <Part mark={`0–${plan.marks[1]} min`} title="Open">
              <Editable
                label="Opener"
                value={prep.opener}
                origin={origin.opener}
                big
                onSave={(v) => void save({ ...prep, opener: v }, { ...origin, opener: 'edited' })}
              />
              {prep.callbacks_to_last_chat.length > 0 && (
                <p className="mt-3 text-ui text-muted">
                  <span className="font-semibold text-fg">From last time:</span>{' '}
                  {prep.callbacks_to_last_chat.join(' ')}
                </p>
              )}
            </Part>

            <Part
              mark={`${plan.marks[1]}–${plan.marks[2]} min`}
              title="Ask"
              aside={
                <span className="text-caption tabular-nums text-muted">
                  {asked} of {prep.questions.length} asked
                </span>
              }
            >
              <ul className="-mx-2 flex flex-col">
                <AnimatePresence initial={false}>
                  {prep.questions.map((q, i) => (
                    <QuestionRow
                      key={q.text}
                      text={q.text}
                      why={q.why}
                      origin={origin.questions[i]}
                      asked={chat.checked_questions.includes(q.text)}
                      busy={swapping === i}
                      canRemove={prep.questions.length > 1}
                      onAsked={() => void toggleAsked(q.text)}
                      onEdit={(v) => editQuestion(i, v)}
                      onSwap={() => void swap(i)}
                      onRemove={() => removeQuestion(i)}
                    />
                  ))}
                </AnimatePresence>
              </ul>
              {prep.questions.length < 8 && <AddQuestion name={first} onAdd={addQuestion} />}
            </Part>

            <Part mark={`${plan.marks[2]}–${plan.marks[3]} min`} title="Close">
              <Editable
                label="Your closing ask"
                value={prep.close_with_ask}
                origin={origin.close}
                big
                onSave={(v) =>
                  void save({ ...prep, close_with_ask: v }, { ...origin, close: 'edited' })
                }
              />
              {prep.topics_to_avoid.length > 0 && (
                <div className="mt-3 flex items-start gap-2 text-ui text-muted">
                  <ShieldAlert size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <p>
                    <span className="font-semibold text-fg">Tread lightly:</span>{' '}
                    {prep.topics_to_avoid.join(' ')}
                  </p>
                </div>
              )}
            </Part>
          </ol>
          <AIFooter
            mock={mock}
            text="Drafted by Grid from your goal and notes. Nothing here is sent to anyone."
          />
        </section>

        <GetReady chat={chat} person={person} onTab={onTab} />
      </div>

      <Sheet open={cue} onClose={() => setCue(false)} title={`Cue card · ${first}`} wide>
        <CueCard chat={chat} prep={prep} plan={plan} onAsked={(t) => void toggleAsked(t)} />
      </Sheet>
    </>
  );
}

/* ---------------------------------------------------------------- parts */

function Part({
  mark,
  title,
  aside,
  children,
}: {
  mark: string;
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="card relative p-5 md:p-6">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h3 className="text-title font-semibold">{title}</h3>
          <span className="rounded-full bg-surface px-2 py-0.5 text-caption font-semibold tabular-nums text-muted ring-1 ring-inset ring-line">
            {mark}
          </span>
        </div>
        {aside}
      </div>
      {children}
    </li>
  );
}

function OriginTag({ origin }: { origin: Origin }) {
  if (origin === 'ai') return null;
  if (origin === 'yours')
    return (
      <span className="inline-flex h-5 items-center rounded-full bg-surface-2 px-2 text-caption font-semibold text-fg">
        Yours
      </span>
    );
  return (
    <AIBadge state={origin === 'edited' ? 'edited' : 'drafted'} className="h-5 text-caption" />
  );
}

/** A line you can edit in place. Saves when you leave the field, and only if it changed. */
function Editable({
  label,
  value,
  origin,
  big,
  onSave,
}: {
  label: string;
  value: string;
  origin: Origin;
  big?: boolean;
  onSave: (v: string) => void;
}) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-small font-semibold text-muted">{label}</span>
        <OriginTag origin={origin} />
      </div>
      <textarea
        aria-label={label}
        value={text}
        rows={1}
        maxLength={1500}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const v = text.trim();
          if (v && v !== value) onSave(v);
          else setText(value);
        }}
        className={cn(
          'block w-full resize-none rounded-field bg-surface/70 px-3 py-2 leading-[1.55] text-fg ring-1 ring-inset ring-line outline-none [field-sizing:content] hover:ring-line-strong focus:bg-surface focus:ring-2 focus:ring-accent',
          big ? 'text-title' : 'text-body',
        )}
      />
    </div>
  );
}

function QuestionRow({
  text,
  why,
  origin,
  asked,
  busy,
  canRemove,
  onAsked,
  onEdit,
  onSwap,
  onRemove,
}: {
  text: string;
  /** Grid's one-line reason for suggesting this question, from the user's goal and notes. */
  why?: string;
  origin: Origin;
  asked: boolean;
  busy: boolean;
  canRemove: boolean;
  onAsked: () => void;
  onEdit: (v: string) => void;
  onSwap: () => void;
  onRemove: () => void;
}) {
  const [value, setValue] = useState(text);
  const [showWhy, setShowWhy] = useState(false);
  const [seen, setSeen] = useState(text);
  if (text !== seen) {
    setSeen(text);
    setValue(text);
  }
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      className="group flex items-start gap-3 rounded-field px-2 py-2.5 hover:bg-surface/60"
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={asked}
        aria-label={asked ? `Mark not asked: ${text}` : `Mark asked: ${text}`}
        onClick={onAsked}
        className={cn(
          'mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-colors',
          asked ? 'border-success bg-success text-white' : 'border-line-strong bg-surface',
        )}
      >
        {asked && <Check size={12} strokeWidth={3} aria-hidden="true" />}
      </button>
      <div className="min-w-0 flex-1">
        <textarea
          aria-label="Question"
          value={value}
          rows={1}
          maxLength={1000}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => (value.trim() && value !== text ? onEdit(value) : setValue(text))}
          className={cn(
            '-mx-1 block w-full resize-none rounded-[6px] bg-transparent px-1 py-0.5 text-body font-semibold leading-snug outline-none [field-sizing:content] hover:bg-surface/70 focus:bg-surface focus:shadow-[0_0_0_2px_var(--accent)]',
            asked && 'text-muted line-through decoration-1',
          )}
        />
        {origin !== 'ai' && (
          <div className="mt-1">
            <OriginTag origin={origin} />
          </div>
        )}
        {why && origin !== 'yours' && (
          <div className="mt-1">
            <button
              type="button"
              aria-expanded={showWhy}
              onClick={() => setShowWhy((v) => !v)}
              className="text-small font-semibold text-ai-ink hover:underline"
            >
              Why this?
            </button>
            {showWhy && (
              <p className="mt-1 rounded-[8px] bg-ai-mark px-2.5 py-1.5 text-small text-muted">
                {why} Not right? Edit it, or ask for another angle.
              </p>
            )}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
        {origin !== 'yours' && (
          <button
            type="button"
            onClick={onSwap}
            disabled={busy}
            aria-label={`Ask Grid for another angle on: ${text}`}
            title="Another angle"
            className="flex h-8 items-center gap-1 rounded-full px-2.5 text-small font-semibold text-ai-ink hover:bg-ai-mark disabled:opacity-60"
          >
            <RefreshCw size={13} className={busy ? 'animate-spin' : ''} aria-hidden="true" />
            <span className="max-sm:sr-only">{busy ? 'Thinking…' : 'Another angle'}</span>
          </button>
        )}
        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove: ${text}`}
            className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-surface hover:text-fg"
          >
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>
    </motion.li>
  );
}

function AddQuestion({ name, onAdd }: { name: string; onAdd: (t: string) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    if (!text.trim()) return;
    onAdd(text);
    setText('');
  };
  return (
    <form
      className="mt-2 flex items-center gap-2 rounded-field border border-dashed border-line-strong bg-surface/60 py-1 pl-3 pr-1 focus-within:border-accent"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <Plus size={15} className="shrink-0 text-muted" aria-hidden="true" />
      <input
        aria-label="Add your own question"
        value={text}
        maxLength={1000}
        onChange={(e) => setText(e.target.value)}
        placeholder={`Add your own question for ${name}`}
        className="h-9 min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-faint"
      />
      <Button size="sm" variant="secondary" disabled={!text.trim()}>
        Add
      </Button>
    </form>
  );
}

/* ---------------------------------------------------------------- get ready */

function GetReady({
  chat,
  person,
  onTab,
}: {
  chat: Chat;
  person: Person;
  onTab: (tab: string) => void;
}) {
  const { state, command } = useWorkspace();
  const first = person.name.split(' ')[0];
  const [now] = useState(() => Date.now());
  const when = whenLabel(chat.scheduled_at, now, state.profile.timezone);
  const promises = state.action_items.filter(
    (a) => a.person_id === person.id && a.owner === 'me' && !a.done,
  );
  const rehearsed = (state.practice_sessions || []).some(
    (s) => s.chat_id === chat.id && s.status === 'completed',
  );
  const done = promises.length === 0 ? 1 : 0;
  const total = 1 + 1;
  const ready = done + (rehearsed ? 1 : 0);

  return (
    <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start" aria-label="Get ready">
      <section className="rounded-card border border-line bg-surface-2/40 p-4 lg:p-5">
        <p className="text-small font-semibold text-muted">{when.past ? 'You met' : 'You meet'}</p>
        <p className={cn('text-section font-semibold leading-tight', when.soon && 'text-accent')}>
          {when.label}
        </p>
        <p className="text-small text-muted">
          {formatDate(chat.scheduled_at, state.profile.timezone)} · {chat.duration} min
        </p>

        {when.past ? (
          <div className="mt-4 border-t border-line pt-4">
            <p className="text-ui">How did it go? Capture it while it’s fresh.</p>
            <Button className="mt-3 w-full" onClick={() => onTab('reflect')}>
              Add notes <ArrowRight size={15} aria-hidden="true" />
            </Button>
          </div>
        ) : (
          <>
            <div className="mt-4 flex items-baseline justify-between border-t border-line pt-4">
              <h3 className="text-body font-semibold">Before you meet</h3>
              <span className="text-caption tabular-nums text-muted">
                {ready} of {total} done
              </span>
            </div>
            <ul className="mt-2 flex flex-col gap-1">
              {promises.length ? (
                promises.map((a) => (
                  <li key={a.id}>
                    <label className="flex cursor-pointer items-start gap-2.5 rounded-field px-2 py-2 hover:bg-surface">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4.5 w-4.5 accent-accent"
                        checked={a.done}
                        onChange={() =>
                          void command({ action: 'action', payload: { id: a.id, done: true } })
                        }
                      />
                      <span className="text-ui leading-snug">{a.text}</span>
                    </label>
                  </li>
                ))
              ) : (
                <Step done label={`No open promises to ${first}`} />
              )}
              <li>
                {rehearsed ? (
                  <Step done label="Rehearsed the opening" />
                ) : (
                  <button
                    type="button"
                    onClick={() => onTab('practice')}
                    className="flex w-full items-start gap-2.5 rounded-field px-2 py-2 text-left hover:bg-surface"
                  >
                    <Circle
                      size={18}
                      className="mt-0.5 shrink-0 text-line-strong"
                      aria-hidden="true"
                    />
                    <span className="text-ui leading-snug">Rehearse the first few minutes</span>
                  </button>
                )}
              </li>
            </ul>
          </>
        )}
      </section>

      <section className="rounded-card border border-line p-4 lg:p-5">
        <div className="flex items-center gap-3">
          <Face name={person.name} size={36} />
          <div className="min-w-0">
            <p className="truncate text-body font-semibold">{person.name}</p>
            <p className="truncate text-small text-muted">
              {[person.role, person.company].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        <Link
          href={`/app/people/${person.id}`}
          className="mt-3 inline-flex items-center gap-1 text-small font-semibold text-accent hover:underline"
        >
          {person.name.split(' ')[0]}’s page <ArrowRight size={13} aria-hidden="true" />
        </Link>
      </section>
    </aside>
  );
}

function Step({ done, label }: { done?: boolean; label: string }) {
  return (
    <li className="flex items-start gap-2.5 px-2 py-2 text-ui text-muted">
      <span
        className={cn(
          'mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full',
          done ? 'bg-success text-white' : 'border border-line-strong',
        )}
      >
        {done && <Check size={11} strokeWidth={3} aria-hidden="true" />}
      </span>
      {label}
    </li>
  );
}

/* ---------------------------------------------------------------- cue card */

function CueCard({
  chat,
  prep,
  plan,
  onAsked,
}: {
  chat: Chat;
  prep: Prep;
  plan: ReturnType<typeof timePlan>;
  onAsked: (text: string) => void;
}) {
  const parts = useMemo(
    () => [
      { t: 'Open', m: `0–${plan.marks[1]} min` },
      { t: 'Ask', m: `${plan.marks[1]}–${plan.marks[2]} min` },
      { t: 'Close', m: `${plan.marks[2]}–${plan.marks[3]} min` },
    ],
    [plan.marks],
  );
  const head = (i: number) => (
    <p className="mb-2 flex items-baseline gap-2 text-small font-semibold text-muted">
      {parts[i].t} <span className="font-normal tabular-nums">{parts[i].m}</span>
    </p>
  );
  return (
    <div className="flex flex-col gap-7">
      <p className="text-body text-muted">
        Goal: <span className="font-semibold text-fg">{chat.goal}</span>
      </p>
      <section>
        {head(0)}
        <p className="text-page font-semibold leading-snug md:text-page">{prep.opener}</p>
      </section>
      <section>
        {head(1)}
        <ul className="flex flex-col gap-2">
          {prep.questions.map((q) => {
            const on = chat.checked_questions.includes(q.text);
            return (
              <li key={q.text}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => onAsked(q.text)}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-card px-3 py-3 text-left transition-colors',
                    on ? 'bg-surface-2 text-muted' : 'hover:bg-surface-2',
                  )}
                >
                  <span
                    className={cn(
                      'mt-1.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2',
                      on ? 'border-success bg-success text-white' : 'border-line-strong',
                    )}
                  >
                    {on && <Check size={14} strokeWidth={3} aria-hidden="true" />}
                  </span>
                  <span
                    className={cn(
                      'text-section font-semibold leading-snug md:text-section',
                      on && 'line-through decoration-2',
                    )}
                  >
                    {q.text}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        {head(2)}
        <p className="text-page font-semibold leading-snug md:text-page">{prep.close_with_ask}</p>
      </section>
      <p className="border-t border-line pt-4 text-small text-muted">
        Tap a question once you’ve asked it. It’s saved to your notes for later.
      </p>
    </div>
  );
}
