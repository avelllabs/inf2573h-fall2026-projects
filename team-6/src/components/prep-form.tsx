'use client';
/*
 * Plan a chat. Three short steps on the left, and on the right a live preview of the plan Grid
 * will draft from them, so every input shows what it is for.
 *   1 Who      pick someone (with what your records say about them) or add someone new
 *   2 Why      the kind of conversation, your goal in your words, anything on your mind
 *   3 When     a date and how long you have
 * "Already had the chat?" uses the same steps, then Capture's review: Grid drafts, you check,
 * nothing is saved until you do.
 */
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  CircleAlert,
  Plus,
  Quote,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { AIBadge, Generation, formatDate, useDraft } from './app-parts';
import { Face, Field, PageHeader, useToast } from './ui/kit';
import { ReviewStep } from './capture';
import { TheirBackground } from './their-background';
import { canCreate, monthlyCycles } from '@/lib/entitlements';
import { chatSuggestions, isDismissed } from '@/lib/insights';
import { intentionKey, intentions } from '@/lib/recommend';
import { fromReview, toReview, type Review } from '@/lib/capture';
import { timePlan } from '@/lib/prep';
import { latestMove } from '@/lib/linkedin';
import {
  DEFAULT_MINUTES,
  KIND_HINT,
  NERVES,
  datePresets,
  goalCheck,
  goalIdeas,
  personContext,
  sameName,
} from '@/lib/plan';
import { CHAT_KIND_LABEL, chatKinds, type ChatKind, type Person } from '@/lib/types';
import { cn } from '@/lib/utils';

type Form = {
  person_id: string;
  chat_kind: ChatKind;
  goal: string;
  duration: number;
  /** True once the person picks a length themselves; then the kind no longer changes it. */
  duration_set?: boolean;
  nerves: string;
  scheduled_at: string;
  name: string;
  role: string;
  company: string;
  met: string;
  notes: string;
  raw_notes: string;
};
const LIMIT = 3;
const chip = (on: boolean) =>
  cn(
    'rounded-full border transition-colors',
    on ? 'border-fg bg-fg text-bg' : 'border-line bg-surface text-fg hover:border-line-strong',
  );

export function PrepForm() {
  const { state, generate, command, draftDebrief, demo } = useWorkspace();
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [draft, setDraft, clear, draftLoaded] = useDraft<Form>(`grid:prep:${state.profile.id}`, {
    person_id: params.get('person') || '',
    chat_kind: 'coffee',
    goal: '',
    duration: 30,
    nerves: '',
    scheduled_at: '',
    name: '',
    role: '',
    company: '',
    met: '',
    notes: '',
    raw_notes: '',
  });
  const [mode, setMode] = useState<'prep' | 'debrief'>(
    params.get('mode') === 'debrief' ? 'debrief' : 'prep',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [reviewMock, setReviewMock] = useState(true);
  const [saving, setSaving] = useState(false);
  const wanted = params.get('person');
  useEffect(() => {
    if (draftLoaded && wanted && state.people.some((p) => p.id === wanted))
      setDraft((d) => (d.person_id === wanted ? d : { ...d, person_id: wanted }));
  }, [draftLoaded, wanted, state.people, setDraft]);

  const update = <K extends keyof Form>(key: K, value: Form[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const person = state.people.find((p) => p.id === draft.person_id) || null;
  const adding = draft.person_id === 'new';
  const name = person?.name || (adding ? draft.name.trim() : '');
  const first = name.split(' ')[0];
  const used = monthlyCycles(state.chat_usage || state.chats);
  const limited = !canCreate(state.subscription.plan, 'cycles', used);
  const left = state.subscription.plan === 'pro' ? null : Math.max(0, LIMIT - used);
  const dup = adding ? sameName(state, draft.name) : null;
  const check = goalCheck(draft.goal);

  const missing = {
    person: !person && !(adding && draft.name.trim()) ? 'Choose who you’re meeting.' : '',
    goal:
      mode === 'prep' && draft.goal.trim().length < 8
        ? 'Add a goal in a few words. Grid plans the questions around it.'
        : '',
    notes:
      mode === 'debrief' && draft.raw_notes.trim().split(/\s+/).length < 8
        ? 'Write a few sentences about what you talked about or agreed to.'
        : '',
  };
  const ready = !missing.person && !missing.goal && !missing.notes;

  async function ensurePerson(): Promise<Pick<Person, 'id' | 'name'>> {
    if (person) return person;
    if (!canCreate(state.subscription.plan, 'people', state.people.length))
      throw new Error('Your people limit is reached. Choose someone already in your people.');
    const id = crypto.randomUUID();
    const p = {
      id,
      name: draft.name.trim(),
      role: draft.role,
      company: draft.company,
      met: draft.met,
      notes: draft.notes,
    };
    await command({ action: 'person', payload: p });
    update('person_id', id);
    return p;
  }
  const payload = (personId: string) => ({
    chat_kind: draft.chat_kind,
    person_id: personId,
    goal: draft.goal,
    duration: Number(draft.duration),
    nerves: draft.nerves,
    scheduled_at: draft.scheduled_at ? new Date(draft.scheduled_at).toISOString() : null,
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!ready) {
      document
        .getElementById(missing.person ? 'step-1' : 'step-2')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (limited) return;
    setBusy(true);
    setError('');
    try {
      const p = await ensurePerson();
      if (mode === 'prep') {
        const b = await generate({ kind: 'prep', ...payload(p.id) });
        clear();
        router.push(`/app/chats/${b.chat.id}?tab=prep`);
      } else {
        const r = await draftDebrief({ ...payload(p.id), notes: draft.raw_notes });
        setReview(toReview(r.draft));
        setReviewMock(demo || r.mode === 'mock');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function saveReviewed() {
    if (!review || !person) return;
    setSaving(true);
    setError('');
    try {
      const b = await generate({
        kind: 'debrief',
        ...payload(person.id),
        notes: draft.raw_notes,
        reviewed: fromReview(review),
      });
      clear();
      toast({ text: `Saved to ${first}’s story.` });
      router.push(`/app/chats/${b.chat.id}?tab=reflect`);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  if (review && person)
    return (
      <>
        <button
          type="button"
          onClick={() => setReview(null)}
          className="mb-4 inline-flex h-9 items-center gap-1.5 text-small font-semibold text-muted hover:text-fg"
        >
          <ArrowLeft size={14} aria-hidden="true" /> Back to your notes
        </button>
        <PageHeader title={`Chat with ${first}`} />
        {error && <Alert>{error}</Alert>}
        <ReviewStep
          review={review}
          onChange={setReview}
          notes={draft.raw_notes}
          person={person}
          mock={reviewMock}
          saving={saving}
          onBack={() => setReview(null)}
          onSave={() => void saveReviewed()}
        />
      </>
    );

  return (
    <>
      <Link
        className="mb-4 inline-flex h-9 items-center gap-1.5 text-small font-semibold text-muted hover:text-fg"
        href="/app/engage"
      >
        <ArrowLeft size={14} aria-hidden="true" /> Conversations
      </Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <PageHeader
          title={mode === 'prep' ? 'Plan a chat' : 'Add notes from a chat you already had'}
          description={
            mode === 'prep'
              ? 'Three quick answers. Grid drafts a plan you can change.'
              : 'Tell Grid who it was with and what happened. You check the draft before it’s saved.'
          }
        />
        <button
          type="button"
          onClick={() => {
            setMode(mode === 'prep' ? 'debrief' : 'prep');
            setTried(false);
            setError('');
          }}
          className="mb-1 text-ui font-semibold text-accent hover:underline"
        >
          {mode === 'prep'
            ? 'Already had the chat? Add notes instead'
            : 'Plan an upcoming chat instead'}
        </button>
      </div>

      <form
        onSubmit={submit}
        noValidate
        className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8"
        data-tour="prep-form"
      >
        <div className="flex min-w-0 flex-col gap-4">
          {/* 1 Who */}
          <StepCard n={1} title="Who are you meeting?" done={!missing.person}>
            <PersonPicker
              value={draft.person_id}
              onChange={(id, kind) =>
                setDraft((d) => ({
                  ...d,
                  person_id: id,
                  ...(kind
                    ? {
                        chat_kind: kind,
                        duration: d.duration_set ? d.duration : DEFAULT_MINUTES[kind],
                      }
                    : {}),
                }))
              }
            />
            {adding && (
              <div className="mt-4 grid gap-4 rounded-card border border-line bg-surface-2/40 p-4 sm:grid-cols-2">
                <Field
                  label="Their name"
                  error={tried && !draft.name.trim() ? 'Add their name.' : undefined}
                >
                  {(fid) => (
                    <input
                      id={fid}
                      className="field"
                      maxLength={120}
                      value={draft.name}
                      onChange={(e) => update('name', e.target.value)}
                      placeholder="Sam Kim"
                    />
                  )}
                </Field>
                <Field label="Role" optional>
                  {(fid) => (
                    <input
                      id={fid}
                      className="field"
                      maxLength={200}
                      value={draft.role}
                      onChange={(e) => update('role', e.target.value)}
                      placeholder="Product designer"
                    />
                  )}
                </Field>
                <Field label="Company" optional>
                  {(fid) => (
                    <input
                      id={fid}
                      className="field"
                      maxLength={200}
                      value={draft.company}
                      onChange={(e) => update('company', e.target.value)}
                      placeholder="Fable Studio"
                    />
                  )}
                </Field>
                <Field label="How you met" optional>
                  {(fid) => (
                    <input
                      id={fid}
                      className="field"
                      maxLength={500}
                      value={draft.met}
                      onChange={(e) => update('met', e.target.value)}
                      placeholder="Alumni event, a friend’s intro…"
                    />
                  )}
                </Field>
                {dup && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-field bg-warn-soft px-3.5 py-2.5 text-ui text-warn sm:col-span-2">
                    <span className="flex items-center gap-1.5">
                      <CircleAlert size={14} aria-hidden="true" />
                      {dup.name}
                      {dup.company ? ` (${dup.company})` : ''} is already in your people.
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => update('person_id', dup.id)}
                    >
                      Use {dup.name.split(' ')[0]}
                    </Button>
                  </div>
                )}
                <p className="text-small text-muted sm:col-span-2">
                  Only what you know. Grid never looks anyone up.
                </p>
              </div>
            )}
            {person && <PersonContext person={person} />}
            {person && mode === 'prep' && <TheirBackground person={person} compact />}
            {tried && missing.person && <Inline>{missing.person}</Inline>}
          </StepCard>

          {/* 2 Why */}
          <StepCard
            n={2}
            title={mode === 'prep' ? 'What do you want from it?' : 'What happened?'}
            done={mode === 'prep' ? !missing.goal && check.state === 'ok' : !missing.notes}
          >
            <p className="mb-2 text-ui font-medium">Kind of conversation</p>
            <div
              className="flex flex-wrap gap-1.5"
              role="radiogroup"
              aria-label="Kind of conversation"
            >
              {chatKinds.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={draft.chat_kind === k}
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      chat_kind: k,
                      duration: d.duration_set ? d.duration : DEFAULT_MINUTES[k],
                    }))
                  }
                  className={cn('h-9 px-3.5 text-ui font-medium', chip(draft.chat_kind === k))}
                >
                  {CHAT_KIND_LABEL[k]}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-small text-muted">{KIND_HINT[draft.chat_kind]}.</p>

            {mode === 'prep' ? (
              <GoalField
                goal={draft.goal}
                onChange={(v) => update('goal', v)}
                kind={draft.chat_kind}
                person={person}
                name={name}
                role={person?.role || draft.role}
                error={tried ? missing.goal : ''}
                check={check}
              />
            ) : (
              <div className="mt-8 flex flex-col gap-6">
                <Field
                  label="Your notes from the chat"
                  error={tried ? missing.notes || undefined : undefined}
                  hint="Rough is fine. Next, Grid drafts a summary and next steps for you to check."
                >
                  {(fid) => (
                    <textarea
                      id={fid}
                      className="field min-h-40"
                      value={draft.raw_notes}
                      maxLength={100000}
                      onChange={(e) => update('raw_notes', e.target.value)}
                      placeholder={`${first || 'They'} said… What surprised me… I’ll…`}
                    />
                  )}
                </Field>
                <Field label="What it was about" optional>
                  {(fid) => (
                    <input
                      id={fid}
                      className="field"
                      maxLength={1500}
                      value={draft.goal}
                      onChange={(e) => update('goal', e.target.value)}
                      placeholder="Portfolio feedback"
                    />
                  )}
                </Field>
              </div>
            )}

            {mode === 'prep' && (
              <div className="mt-8">
                <p className="text-ui font-medium">
                  Anything on your mind? <span className="font-normal text-muted">· Optional</span>
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {NERVES.map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={draft.nerves === n}
                      onClick={() => update('nerves', draft.nerves === n ? '' : n)}
                      className={cn('h-8 px-3 text-small', chip(draft.nerves === n))}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <input
                  aria-label="Anything on your mind, in your words"
                  className="field mt-2"
                  maxLength={2000}
                  value={draft.nerves}
                  onChange={(e) => update('nerves', e.target.value)}
                  placeholder="Or in your words: I’m nervous about asking basic questions…"
                />
                <p className="mt-1.5 text-small text-muted">
                  Grid keeps the opener simple and shows this again before you meet. Private to you.
                </p>
              </div>
            )}
          </StepCard>

          {/* 3 When */}
          <StepCard n={3} title={mode === 'prep' ? 'When, and for how long?' : 'When was it?'} done>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-ui font-medium">
                  Date <span className="font-normal text-muted">· Optional</span>
                </p>
                {mode === 'prep' && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {datePresets().map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={draft.scheduled_at === p.value}
                        onClick={() => update('scheduled_at', p.value)}
                        className={cn('h-8 px-3 text-small', chip(draft.scheduled_at === p.value))}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}
                <input
                  aria-label="Date and time"
                  type="datetime-local"
                  className="field"
                  value={draft.scheduled_at}
                  onChange={(e) => update('scheduled_at', e.target.value)}
                />
                <p className="mt-1.5 text-small text-muted">
                  {mode === 'prep'
                    ? 'With a date, Grid asks for your notes on Home afterwards.'
                    : 'Your device time.'}
                </p>
              </div>
              <div>
                <p className="mb-2 text-ui font-medium">How long</p>
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="How long">
                  {[15, 20, 30, 45, 60].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={draft.duration === n}
                      onClick={() => setDraft((d) => ({ ...d, duration: n, duration_set: true }))}
                      className={cn(
                        'h-9 min-w-12 px-3 text-ui font-medium tabular-nums',
                        chip(draft.duration === n),
                      )}
                    >
                      {n} min
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-small text-muted">
                  {draft.duration_set
                    ? 'Grid sizes the plan to fit.'
                    : `A usual length for a ${CHAT_KIND_LABEL[draft.chat_kind].toLowerCase()}.`}
                </p>
              </div>
            </div>
          </StepCard>
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
          {mode === 'prep' ? (
            <PlanPreview
              name={first}
              goal={draft.goal}
              duration={draft.duration}
              nerves={draft.nerves}
              when={draft.scheduled_at}
              person={person}
            />
          ) : (
            <section className="rounded-card border border-line bg-surface-2/40 p-4 lg:p-5">
              <h3 className="text-body font-semibold">What happens next</h3>
              <ol className="mt-3 flex flex-col gap-2.5 text-ui">
                {[
                  'Grid drafts a summary and next steps from your notes',
                  'You check every line against your notes',
                  'You save it to their story',
                ].map((t, i) => (
                  <li key={t} className="flex gap-2.5">
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-line-strong text-caption font-semibold">
                      {i + 1}
                    </span>
                    {t}
                  </li>
                ))}
              </ol>
            </section>
          )}

          <div className="rounded-card border border-line bg-surface p-4">
            {error && <Alert>{error}</Alert>}
            {busy && mode === 'prep' && <Generation name={first || 'them'} kind="prep" />}
            {limited ? (
              <p className="rounded-field bg-accent-soft p-3 text-small text-accent">
                You’ve used this month’s {LIMIT} plans. Your answers stay here; your other
                conversations are still available.
              </p>
            ) : (
              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={busy}
                data-tour="prep-submit"
              >
                <Sparkles size={16} aria-hidden="true" />
                {busy
                  ? 'Drafting…'
                  : mode === 'prep'
                    ? first
                      ? `Draft my plan for ${first}`
                      : 'Draft my plan'
                    : 'Draft from my notes'}
              </Button>
            )}
            {tried && !ready && (
              <p className="mt-2 text-small font-medium text-danger" role="alert">
                {missing.person || missing.goal || missing.notes}
              </p>
            )}
            <p className="mt-3 flex items-start gap-1.5 text-caption text-muted">
              <ShieldCheck size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              Grid uses only what’s on this page and your own notes. It never looks people up or
              sends anything.
            </p>
            {left !== null && !limited && (
              <p className="mt-2 text-caption text-muted">
                {left} of {LIMIT} free plans left this month.
              </p>
            )}
          </div>
        </aside>
      </form>
    </>
  );
}

/* ---------------------------------------------------------------- pieces */

const Alert = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-3 rounded-field bg-danger-soft px-3.5 py-2.5 text-ui text-danger" role="alert">
    {children}
  </p>
);
const Inline = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-2 text-small font-medium text-danger" role="alert">
    {children}
  </p>
);

function StepCard({
  n,
  title,
  done,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="card p-5 md:p-6" aria-labelledby={`step-${n}`}>
      <div className="mb-4 flex items-center gap-3">
        <span
          className={cn(
            'grid h-7 w-7 shrink-0 place-items-center rounded-full text-small font-semibold transition-colors',
            done ? 'bg-success text-white' : 'bg-fg text-bg',
          )}
          aria-hidden="true"
        >
          {done ? <Check size={14} strokeWidth={3} /> : n}
        </span>
        <h2 id={`step-${n}`} className="text-section leading-tight">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

/** Choose a person: Grid's suggestions first, then search; or add someone new. */
function PersonPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string, kind?: ChatKind) => void;
}) {
  const { state } = useWorkspace();
  const [now] = useState(() => Date.now());
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const suggested = useMemo(() => chatSuggestions(state, now).slice(0, 3), [state, now]);
  const picked = state.people.find((p) => p.id === value);
  const query = q.trim().toLowerCase();
  const list = state.people
    .filter((p) => query || !suggested.some((s) => s.person.id === p.id))
    .filter((p) =>
      query ? `${p.name} ${p.company} ${p.role}`.toLowerCase().includes(query) : true,
    )
    .slice(0, query ? 12 : 6);

  if (picked && !open)
    return (
      <div
        className="flex items-center gap-3 rounded-card border border-fg/70 bg-surface p-3"
        data-tour="prep-person"
        data-value={picked.id}
      >
        <Face name={picked.name} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-body font-semibold">{picked.name}</p>
          <p className="truncate text-small text-muted">
            {[picked.role, picked.company].filter(Boolean).join(' · ') || 'No role added'}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)}>
          Change
        </Button>
      </div>
    );

  /** The specific open item beats a generic reason: "You said you’d: Send Sam the two projects". */
  const reason = (id: string, why: string) => {
    const c = personContext(state, id);
    if (c.owed[0]) return `You said you’d: ${c.owed[0].text.replace(/^i (will|’ll|'ll)\s+/i, '')}`;
    if (c.offers[0]) return `They offered: ${c.offers[0].text}`;
    return why;
  };
  const choose = (id: string, kind?: ChatKind) => {
    onChange(id, kind);
    setOpen(false);
    setQ('');
  };
  return (
    <div data-tour="prep-person" data-value={value}>
      {suggested.length > 0 && !query && (
        <div className="mb-6">
          <p className="mb-2 flex items-center gap-1.5 text-small font-semibold text-ai-ink">
            <Sparkles size={12} aria-hidden="true" /> Suggested by Grid, from your records
          </p>
          <ul className="grid gap-3 sm:grid-cols-3">
            {suggested.map((s) => (
              <li key={s.person.id}>
                <button
                  type="button"
                  onClick={() =>
                    choose(
                      s.person.id,
                      personContext(state, s.person.id).chats ? 'check_in' : s.kind,
                    )
                  }
                  className="flex h-full w-full flex-col gap-2 rounded-card border border-ai-line bg-ai-mark/40 p-3 text-left transition-colors hover:bg-ai-mark"
                >
                  <span className="flex items-center gap-2">
                    <Face name={s.person.name} size={28} />
                    <span className="min-w-0">
                      <span className="block truncate text-ui font-semibold">{s.person.name}</span>
                      <span className="block text-caption font-semibold text-ai-ink">
                        {s.label.charAt(0) + s.label.slice(1).toLowerCase()}
                      </span>
                    </span>
                  </span>
                  <span className="line-clamp-2 text-small leading-snug text-muted">
                    {reason(s.person.id, s.why)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <label className="flex items-center gap-2 rounded-field border border-field-line bg-surface px-3 focus-within:border-accent focus-within:ring-[3px] focus-within:ring-accent/20">
        <Search size={15} className="shrink-0 text-muted" aria-hidden="true" />
        <span className="sr-only">Search your people</span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Search your ${state.people.length} people`}
          className="h-11 min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-faint"
        />
        {q && (
          <button type="button" aria-label="Clear search" onClick={() => setQ('')}>
            <X size={15} className="text-muted" />
          </button>
        )}
      </label>
      <ul className="mt-4 flex flex-wrap gap-2">
        {list.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => choose(p.id)}
              aria-pressed={value === p.id}
              className={cn(
                'flex h-10 items-center gap-2 py-1 pl-1 pr-3 text-ui',
                chip(value === p.id),
              )}
            >
              <Face name={p.name} size={28} />
              <span className="font-medium">{p.name}</span>
              {p.company && <span className="text-muted">· {p.company}</span>}
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={() => choose('new')}
            aria-pressed={value === 'new'}
            className={cn(
              'flex h-10 items-center gap-1.5 rounded-full border border-dashed px-3.5 text-ui font-semibold transition-colors',
              value === 'new' ? 'border-fg bg-fg text-bg' : 'border-line-strong hover:bg-surface-2',
            )}
          >
            <Plus size={15} aria-hidden="true" /> Someone new
          </button>
        </li>
      </ul>
      {query && !list.length && (
        <p className="mt-2 text-small text-muted">
          No one called “{q.trim()}” yet. Add them as someone new.
        </p>
      )}
      {picked && (
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="mt-2 text-small font-semibold text-muted hover:text-fg"
        >
          Keep {picked.name.split(' ')[0]}
        </button>
      )}
    </div>
  );
}

/** What your own records say about them, at the moment you choose them. */
function PersonContext({ person }: { person: Person }) {
  const { state } = useWorkspace();
  const ctx = personContext(state, person.id);
  const first = person.name.split(' ')[0];
  const rows: { k: string; v: string; warn?: boolean }[] = [];
  if (ctx.last)
    rows.push({
      k: `Last talked ${formatDate(ctx.last.at, state.profile.timezone)}`,
      v: ctx.last.note || `${ctx.chats} conversation${ctx.chats === 1 ? '' : 's'} so far`,
    });
  else
    rows.push({
      k: 'First conversation',
      v: person.met ? `You met: ${person.met}` : 'No chats recorded yet',
    });
  for (const a of ctx.owed.slice(0, 2)) rows.push({ k: 'You still owe', v: a.text, warn: true });
  for (const a of ctx.offers.slice(0, 1)) rows.push({ k: `${first} offered`, v: a.text });
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className="mt-3 rounded-card bg-surface-2/60 px-4 py-3"
    >
      <p className="mb-1.5 flex items-center gap-1.5 text-caption font-semibold text-muted">
        <Quote size={12} aria-hidden="true" /> From your notes
      </p>
      <dl className="flex flex-col gap-1.5 text-ui">
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap gap-x-2">
            <dt className={cn('font-semibold', r.warn ? 'text-warn' : 'text-fg')}>{r.k}:</dt>
            <dd className="text-muted">{r.v}</dd>
          </div>
        ))}
      </dl>
      {ctx.owed.length > 0 && (
        <p className="mt-2 text-small text-muted">
          Your plan lists this under “Before you meet”, so you can do it first.
        </p>
      )}
    </motion.div>
  );
}

function GoalField({
  goal,
  onChange,
  kind,
  person,
  name,
  role,
  error,
  check,
}: {
  goal: string;
  onChange: (v: string) => void;
  kind: ChatKind;
  person: Person | null;
  name: string;
  role: string;
  error: string;
  check: ReturnType<typeof goalCheck>;
}) {
  const { state } = useWorkspace();
  const ctx = person ? personContext(state, person.id) : null;
  const ideas = goalIdeas(kind, {
    name,
    role,
    careerGoal: state.profile.goal,
    owed: ctx?.owed[0]?.text,
    offer: ctx?.offers[0]?.text,
  });
  const focus = intentions(state).filter(
    (i) => !i.done && !isDismissed(state, intentionKey(i.text)),
  );
  return (
    <div className="mt-8" data-tour="prep-goal">
      <Field label="Your goal, in your words" error={error || undefined}>
        {(fid) => (
          <textarea
            id={fid}
            className="field min-h-20 text-title"
            data-tour="prep-goal-input"
            maxLength={1500}
            value={goal}
            onChange={(e) => onChange(e.target.value)}
            placeholder="What do you want to leave the chat with?"
          />
        )}
      </Field>
      {check.state === 'vague' && !error && (
        <p className="mt-1.5 text-small text-warn">{check.tip}</p>
      )}
      <div className="mt-4">
        <p className="mb-2 flex items-center gap-1.5 text-small font-semibold text-ai-ink">
          <Sparkles size={12} aria-hidden="true" /> Ideas from Grid. Tap one, then make it yours.
        </p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Goal ideas">
          {ideas.map((g) => {
            const on = goal.trim() === g;
            return (
              <button
                key={g}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? '' : g)}
                className={cn(
                  'min-h-8 rounded-[14px] border px-3 py-1.5 text-left text-small leading-snug transition-colors',
                  on
                    ? 'border-ai-ink bg-ai-mark text-fg'
                    : 'border-ai-line bg-surface text-fg hover:bg-ai-mark/60',
                )}
              >
                {g}
              </button>
            );
          })}
        </div>
      </div>
      {focus.length > 0 && (
        <p className="mt-5 text-small text-muted">
          <span className="font-semibold text-fg">Your focus from last time:</span>{' '}
          {focus[0].text.replace(/[.!?]+$/, '')}. It’s in your plan too.
        </p>
      )}
    </div>
  );
}

/** The plan Grid will draft, filling in live as you answer. Nothing here is AI yet. */
function PlanPreview({
  name,
  goal,
  duration,
  nerves,
  when,
  person,
}: {
  name: string;
  goal: string;
  duration: number;
  nerves: string;
  when: string;
  person: Person | null;
}) {
  const { state } = useWorkspace();
  const t = timePlan(duration, 3);
  const ctx = person ? personContext(state, person.id) : null;
  const g = goal.trim();
  const rows = [
    {
      on: !!name,
      label: name ? `Why ${name}` : 'Why this person',
      text: name ? 'From what you’ve added about them' : 'Choose who you’re meeting',
    },
    {
      on: g.length >= 8 && goalCheck(g).state === 'ok',
      label: 'Questions for your goal',
      text: !g
        ? 'Add a goal'
        : goalCheck(g).state === 'vague'
          ? 'Say what you want to leave with'
          : `“${g.length > 60 ? `${g.slice(0, 58).trimEnd()}…` : g}”`,
    },
    ...(person?.background?.length
      ? [
          {
            on: true,
            label: 'Their path',
            text: latestMove(person.background)
              ? 'A question from the profile you pasted'
              : 'From the profile you pasted',
          },
        ]
      : []),
    {
      on: !!ctx?.last,
      label: 'Pick up the thread',
      text: ctx?.last ? 'From your last chat' : 'After your first chat',
    },
    {
      on: !!ctx?.owed.length,
      label: 'Before you meet',
      text: ctx?.owed.length
        ? `${ctx.owed.length} promise${ctx.owed.length === 1 ? '' : 's'} to keep`
        : 'Nothing you owe them',
    },
    {
      on: !!nerves.trim(),
      label: 'On your mind',
      text: nerves.trim() ? 'A simpler opener' : 'Optional',
    },
  ];
  const date = when ? new Date(when) : null;
  return (
    <section className="card-insight p-4 lg:p-5" aria-label="What Grid will draft">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-body font-semibold">Your plan{name ? ` for ${name}` : ''}</h3>
        <AIBadge label="Grid drafts this" className="h-5 text-caption" />
      </div>
      <p className="mt-1 text-small text-muted">
        {duration} min
        {date && !Number.isNaN(date.getTime())
          ? ` · ${formatDate(date.toISOString(), state.profile.timezone)}`
          : ''}
      </p>
      <div className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        <span
          className="rounded-l-full bg-ai-ink/45"
          style={{ width: `${(t.open / duration) * 100}%` }}
        />
        <span className="bg-ai-ink" style={{ width: `${(t.ask / duration) * 100}%` }} />
        <span
          className="rounded-r-full bg-ai-ink/30"
          style={{ width: `${(t.close / duration) * 100}%` }}
        />
      </div>
      <div className="mt-1.5 flex justify-between text-caption tabular-nums text-muted">
        <span>Open {t.open} min</span>
        <span>Ask {t.ask} min</span>
        <span>Close {t.close} min</span>
      </div>
      <ul className="mt-4 flex flex-col gap-2.5">
        {rows.map((r) => (
          <li key={r.label} className="flex items-start gap-2.5">
            <span
              className={cn(
                'mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full transition-colors',
                r.on ? 'bg-ai-ink text-bg' : 'border border-dashed border-ai-line',
              )}
              aria-hidden="true"
            >
              {r.on && <Check size={11} strokeWidth={3} />}
            </span>
            <span className="min-w-0 text-ui leading-snug">
              <span className={cn('block font-medium', !r.on && 'text-muted')}>
                {r.label}
                <span className="sr-only">{r.on ? ', ready' : ', not yet'}</span>
              </span>
              <span className="block truncate text-small text-muted">{r.text}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-ai-line/60 pt-3 text-caption text-muted">
        After it’s drafted you can edit every line, swap questions and add your own.
      </p>
    </section>
  );
}
