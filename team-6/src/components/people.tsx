'use client';
/*
 * People: who needs you, and what's next with each person.
 *   List     "Needs you" first, then everyone, filterable; one clear next step per person.
 *   Add      paste what you know and Grid fills the fields; you check them. Or just type a name.
 *   Person   what's next with them, the story so far (marked as Grid's draft or your words),
 *            the timeline, the little things to remember, and intros Grid suggests.
 * "Next" comes from one helper (lib/people.ts) so every screen agrees.
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  ChevronDown,
  CircleAlert,
  Gift,
  MessageSquareText,
  NotebookPen,
  Plus,
  RefreshCw,
  Search,
  Send,
  Linkedin,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { useWorkspace, jsonRequest } from './workspace';
import { TheirBackground } from './their-background';
import { AskForChat, personPayload } from './ask-for-chat';
import { askedPeople } from '@/lib/ask';
import { FromLinkedIn, LinkedInIntake } from './linkedin-intake';
import { currentRole, type Read } from '@/lib/linkedin';
import { AIBadge } from './app-parts';
import { Button } from './ui/button';
import { AnimatedTitle, Chip, Face, Faces, Field, EmptyState, useToast } from './ui/kit';
import { Feed, MomentComposer } from './moments';
import { INTERESTS, introIdeas, lastTogether, orbit, since } from '@/lib/circle';
import { canCreate } from '@/lib/entitlements';
import {
  filterOf,
  matches,
  nextFor,
  nextForAll,
  type ContactDraft,
  type Next,
  type NextKind,
  type PeopleFilter,
} from '@/lib/people';
import { sameName } from '@/lib/plan';
import { logRecEvent } from '@/lib/rec-history';
import { cn } from '@/lib/utils';
import type { MomentKind, Person } from '@/lib/types';

const KIND: Record<NextKind, { icon: typeof Send; cls: string }> = {
  chat: { icon: CalendarClock, cls: 'bg-surface-2 text-fg' },
  capture: { icon: NotebookPen, cls: 'tint-yellow bg-[var(--tb)] text-[color:var(--t)]' },
  follow_up: { icon: Send, cls: 'tint-yellow bg-[var(--tb)] text-[color:var(--t)]' },
  owe: { icon: CircleAlert, cls: 'tint-yellow bg-[var(--tb)] text-[color:var(--t)]' },
  rhythm: { icon: RefreshCw, cls: 'tint-yellow bg-[var(--tb)] text-[color:var(--t)]' },
  offer: { icon: Gift, cls: 'tint-green bg-[var(--tb)] text-[color:var(--t)]' },
  new: { icon: UserRound, cls: 'bg-surface-2 text-muted' },
  ask: { icon: Send, cls: 'tint-yellow bg-[var(--tb)] text-[color:var(--t)]' },
  reflect: { icon: NotebookPen, cls: 'bg-surface-2 text-muted' },
  intro: { icon: Sparkles, cls: 'bg-surface-2 text-muted' },
  new_role: { icon: Linkedin, cls: 'bg-surface-2 text-muted' },
  practice: { icon: MessageSquareText, cls: 'bg-surface-2 text-muted' },
};
const SUMMARY: {
  id: Exclude<PeopleFilter, 'all'>;
  label: string;
  icon: typeof CircleAlert;
  cls: string;
  on: string;
  iconCls: string;
  text: string;
}[] = [
  {
    id: 'needs',
    label: 'Need you',
    icon: CircleAlert,
    cls: 'border-card-line bg-surface',
    on: 'border-danger/40 bg-danger-soft ring-2 ring-danger/15',
    iconCls: 'bg-danger/10 text-danger',
    text: 'text-danger',
  },
  {
    id: 'upcoming',
    label: 'Upcoming chats',
    icon: CalendarClock,
    cls: 'border-card-line bg-surface',
    on: 'border-warn-line bg-warn-soft ring-2 ring-warn-mark/20',
    iconCls: 'bg-warn-mark/15 text-warn',
    text: 'text-warn',
  },
  {
    id: 'new',
    label: 'No chat yet',
    icon: UserRound,
    cls: 'border-card-line bg-surface',
    on: 'border-line-strong bg-surface-2 ring-2 ring-fg/10',
    iconCls: 'bg-surface-2 text-muted',
    text: 'text-muted',
  },
];

function NextChip({ n, className }: { n: Next; className?: string }) {
  const I = KIND[n.kind].icon;
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-small font-semibold',
        KIND[n.kind].cls,
        className,
      )}
    >
      <I size={12} aria-hidden="true" />
      {n.label}
    </span>
  );
}

/* ================================================================ list */

export function PeopleList({
  actions,
}: {
  embedded?: boolean;
  actions?: React.ReactNode;
  hideAdd?: boolean;
}) {
  const { state } = useWorkspace();
  const reduce = useReducedMotion();
  const params = useSearchParams();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [now] = useState(() => Date.now());
  const adding = params.get('add') === '1';
  const closeAdd = () => {
    const sp = new URLSearchParams(params.toString());
    sp.delete('add');
    router.replace(`/app/connect${sp.toString() ? `?${sp}` : ''}`, { scroll: false });
  };
  const [filter, setFilter] = useState<PeopleFilter>(() =>
    params.get('sort') === 'drifting' ? 'needs' : 'all',
  );
  const [sort, setSort] = useState<'next' | 'recent' | 'name'>('next');
  // One run of the queue for the whole list: the same order and wording as Home.
  const next = useMemo(() => nextForAll(state, now), [state, now]);
  const counts = useMemo(() => {
    const c: Record<PeopleFilter, number> = { all: 0, needs: 0, upcoming: 0, new: 0 };
    for (const p of state.people)
      for (const f of filterOf(state, p.id, now, next.get(p.id))) c[f]++;
    return c;
  }, [state, now, next]);
  const lastOf = (id: string) => lastTogether(id, state, now) || '';
  const people = state.people
    .filter((p) => matches(p, query) && filterOf(state, p.id, now, next.get(p.id)).includes(filter))
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name)
        : sort === 'recent'
          ? lastOf(b.id).localeCompare(lastOf(a.id))
          : (next.get(b.id)?.[0]?.weight || 0) - (next.get(a.id)?.[0]?.weight || 0) ||
            lastOf(b.id).localeCompare(lastOf(a.id)),
    );

  return (
    <>
      {actions && <div className="mb-4">{actions}</div>}
      <AnimatePresence initial={false}>
        {adding && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="card mb-6 p-5 md:p-6" data-tour="person-form">
              <PersonForm onDone={closeAdd} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Three summary cards. Everyone shows by default; a card narrows the list, and clicking it
          again shows everyone. Colour says how soon: red needs you now, amber is coming up. */}
      <div className="mb-8 grid gap-4 sm:grid-cols-3" role="group" aria-label="Show">
        {SUMMARY.map((f) => {
          const on = filter === f.id;
          const I = f.icon;
          const names = state.people
            .filter((p) => filterOf(state, p.id, now, next.get(p.id)).includes(f.id))
            .map((p) => p.name);
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter(on ? 'all' : f.id)}
              className={cn(
                'flex min-h-[112px] items-center gap-4 rounded-card border px-5 py-6 text-left transition-[border-color,box-shadow,transform] duration-150 active:scale-[0.98]',
                f.cls,
                on ? f.on : 'hover:shadow-[0_4px_14px_rgb(15_23_42/0.06)]',
              )}
            >
              <span
                className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-full', f.iconCls)}
              >
                <I size={20} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-page font-semibold tabular-nums leading-none">
                  {counts[f.id]}
                </span>
                <span className={cn('mt-1.5 block text-small font-semibold', f.text)}>
                  {f.label}
                </span>
              </span>
              {names.length > 0 && <Faces names={names.slice(0, 3)} size={30} />}
            </button>
          );
        })}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <label className="flex h-11 w-full min-w-[220px] max-w-[420px] flex-1 items-center gap-2.5 rounded-full border border-chip-line bg-chip px-4 focus-within:border-accent focus-within:ring-[3px] focus-within:ring-accent/20">
          <Search size={16} className="text-muted" aria-hidden="true" />
          <span className="sr-only">Search your people</span>
          <input
            className="flex-1 bg-transparent text-ui outline-none placeholder:text-faint"
            placeholder="Search names, companies, or what they can help with"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>
              <X size={15} className="text-muted" />
            </button>
          )}
        </label>
        <label className="sr-only" htmlFor="people-sort">
          Sort
        </label>
        <select
          id="people-sort"
          className="field h-11 w-auto rounded-full border-chip-line bg-chip py-0 pr-9 text-ui"
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
        >
          <option value="next">What’s next first</option>
          <option value="recent">Most recent first</option>
          <option value="name">Name A to Z</option>
        </select>
      </div>
      {filter !== 'all' && (
        <p className="mb-3 flex items-center gap-2 text-small text-muted">
          Showing {SUMMARY.find((f) => f.id === filter)?.label.toLowerCase()}
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="font-semibold text-accent hover:underline"
          >
            Show everyone
          </button>
        </p>
      )}

      {people.length ? (
        <div>
          {/* A table: who, what they can help with, what's next, and when you last talked. */}
          <div
            className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_120px] xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.3fr)_120px] gap-x-6 px-5 pb-3 text-caption font-semibold uppercase tracking-wide text-faint"
            aria-hidden="true"
          >
            <span>Person</span>
            <span className="hidden xl:block">Can help with</span>
            <span className="hidden md:block">What’s next</span>
            <span className="text-right">Last talked</span>
          </div>
          <motion.ul layout className="flex flex-col gap-3">
            <AnimatePresence initial={!reduce}>
              {people.map((p) => {
                const n = next.get(p.id)?.[0];
                return (
                  <motion.li
                    key={p.id}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="min-w-0"
                  >
                    <Link
                      href={`/app/people/${p.id}`}
                      data-tour={p.id === state.people[0]?.id ? 'first-person' : undefined}
                      className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_120px] xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.3fr)_120px] items-center gap-x-6 rounded-card border border-card-line bg-surface px-5 py-5 shadow-[var(--shadow-card)] transition-[box-shadow,transform] hover:-translate-y-px hover:shadow-[0_6px_18px_rgb(15_23_42/0.07)]"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Face name={p.name} size={40} />
                        <span className="min-w-0">
                          <span className="block truncate text-ui font-semibold">{p.name}</span>
                          <span className="block truncate text-small text-muted">
                            {[p.role, p.company].filter(Boolean).join(' · ') || 'No role added'}
                          </span>
                        </span>
                      </span>
                      <span className="hidden min-w-0 text-small text-fg/80 xl:block">
                        <span className="line-clamp-2">{p.can_help_with || '—'}</span>
                      </span>
                      <span className="hidden min-w-0 flex-col items-start gap-1 md:flex">
                        {n ? (
                          <>
                            <NextChip n={n} />
                            <span className="max-w-full truncate text-small text-muted">
                              {n.detail}
                            </span>
                          </>
                        ) : (
                          <span className="text-small text-faint">Nothing due</span>
                        )}
                      </span>
                      <span
                        className={`orbit-${orbit(p.id, state, now)} flex items-center justify-end gap-1.5 text-small text-muted`}
                        title="Last recorded conversation or moment"
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ background: 'var(--o)' }}
                          aria-hidden="true"
                        />
                        {since(lastTogether(p.id, state, now), now)}
                      </span>
                    </Link>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </motion.ul>
        </div>
      ) : query ? (
        <p className="py-10 text-center text-ui text-muted">
          No one matches “{query}”. Search also looks at what people can help with and your notes.
        </p>
      ) : filter !== 'all' ? (
        <p className="py-10 text-center text-ui text-muted">
          {filter === 'needs'
            ? 'Nothing needs you right now. A little breathing room.'
            : filter === 'upcoming'
              ? 'No chats planned. Plan one from someone’s page.'
              : 'You’ve had a chat with everyone you added.'}
        </p>
      ) : (
        <EmptyState
          title="No people yet"
          description="Add someone you talk to about work. A name is enough to start."
          label="Add a person"
          href="/app/connect?add=1"
        />
      )}
    </>
  );
}

/** The one action for a "next" item. Promises tick off in place; the rest go where it happens. */
function NextAction({ n, className }: { n: Next; className?: string }) {
  const { state, command } = useWorkspace();
  const toast = useToast();
  // Items from the shared queue are logged like Home's, so acting here counts there too.
  const log = (event: 'opened' | 'acted') => n.key && logRecEvent(state.profile.id, n.key, event);
  const markDone = async () => {
    log('acted');
    await command({ action: 'action', payload: { id: n.actionId!, done: true } });
    toast({
      text: 'Marked done.',
      undo: () => command({ action: 'action', payload: { id: n.actionId!, done: false } }),
    });
  };
  // A promise whose follow-up isn't sent: keep it in that message, as Home does, or tick it off.
  if (n.kind === 'owe' && n.actionId && n.href.includes('tab=follow-up'))
    return (
      <span className={cn('flex flex-wrap items-center gap-2', className)}>
        <Button size="sm" variant="secondary" asChild>
          <Link href={n.href} onClick={() => log('opened')}>
            Write your follow-up <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void markDone()}>
          <Check size={14} aria-hidden="true" /> Mark done
        </Button>
      </span>
    );
  if (n.kind === 'owe' && n.actionId)
    return (
      <Button size="sm" variant="secondary" className={className} onClick={() => void markDone()}>
        <Check size={14} aria-hidden="true" /> Mark done
      </Button>
    );
  return (
    <Button size="sm" variant="secondary" className={className} asChild>
      <Link href={n.href} onClick={() => log('opened')}>
        {n.cta} <ArrowRight size={13} aria-hidden="true" />
      </Link>
    </Button>
  );
}

/* ================================================================ add / edit */

type FormState = {
  name: string;
  role: string;
  company: string;
  met: string;
  notes: string;
  looking_for: string;
  can_help_with: string;
};
const LABEL: Record<keyof FormState, string> = {
  name: 'Their name',
  role: 'Role',
  company: 'Company',
  met: 'How you met',
  notes: 'Your notes',
  looking_for: 'They’re looking for',
  can_help_with: 'They can help with',
};
const HOLDER: Record<keyof FormState, string> = {
  name: 'Sam Kim',
  role: 'Product designer',
  company: 'Fable Studio',
  met: 'Alumni event, a friend’s intro…',
  notes: 'Anything you want to remember',
  looking_for: 'A design internship, a co-founder…',
  can_help_with: 'Portfolio feedback, intros to PMs…',
};

function PersonForm({ person, onDone }: { person?: Person; onDone: () => void }) {
  const { state, command, demo } = useWorkspace();
  const router = useRouter();
  const [form, setForm] = useState<FormState>({
    name: person?.name || '',
    role: person?.role || '',
    company: person?.company || '',
    met: person?.met || '',
    notes: person?.notes || '',
    looking_for: person?.looking_for || '',
    can_help_with: person?.can_help_with || '',
  });
  const [fromGrid, setFromGrid] = useState<Set<keyof FormState>>(new Set());
  // LinkedIn: the first way in, since most people are added right after finding them there.
  const [source, setSource] = useState<'linkedin' | 'paste'>('linkedin');
  const [li, setLi] = useState<Read | null>(null);
  const [liKeep, setLiKeep] = useState<Set<number>>(new Set());
  const [liUrl, setLiUrl] = useState(true);
  const [liReview, setLiReview] = useState(false);
  const [fromLinkedIn, setFromLinkedIn] = useState<Set<keyof FormState>>(new Set());
  const [interests, setInterests] = useState<string[]>(person?.interests || []);
  const [rhythm, setRhythm] = useState<number | null>(
    person?.rhythm_days === undefined ? 45 : person.rhythm_days,
  );
  const [more, setMore] = useState(!!person);
  const [paste, setPaste] = useState('');
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dup = person ? null : sameName(state, form.name);
  const mergeTarget =
    person &&
    state.people.find(
      (p) =>
        p.id !== person.id &&
        p.name.trim().toLowerCase() === form.name.trim().toLowerCase() &&
        p.company.trim().toLowerCase() === form.company.trim().toLowerCase(),
    );

  const set = (k: keyof FormState, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setFromLinkedIn((s) => {
      if (!s.has(k)) return s;
      const n = new Set(s);
      n.delete(k);
      return n;
    });
    setFromGrid((s) => {
      if (!s.has(k)) return s;
      const n = new Set(s);
      n.delete(k);
      return n;
    });
  };
  async function fill() {
    setReading(true);
    setError('');
    try {
      const r: { draft: ContactDraft } = await jsonRequest('/api/ai/person', {
        text: paste,
        ...(demo ? { demoState: state } : {}),
      });
      const got = new Set<keyof FormState>();
      const nextForm = { ...form };
      for (const [k, v] of Object.entries(r.draft) as [keyof ContactDraft, string][])
        if (v && !form[k]?.trim()) {
          nextForm[k] = v;
          got.add(k);
        }
      setForm(nextForm);
      setFromGrid(got);
      if (got.has('looking_for') || got.has('can_help_with')) setMore(true);
      if (!got.size)
        setError('Grid didn’t find anything it could fill. Type the details in instead.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading(false);
    }
  }
  function fromProfile(r: Read) {
    const { role, company } = currentRole(r.facts);
    const next = { ...form };
    const got = new Set<keyof FormState>();
    const put = (k: keyof FormState, v: string | null) => {
      if (v && !form[k].trim()) {
        next[k] = v;
        got.add(k);
      }
    };
    put('name', r.name);
    put('role', role);
    put('company', company);
    setForm(next);
    setFromLinkedIn(got);
    setLi(r);
    setLiKeep(new Set(r.facts.map((_, i) => i)));
    setLiUrl(!!r.url);
    setError('');
  }
  async function save() {
    if (!form.name.trim()) {
      setError('Add their name.');
      return;
    }
    if (dup) return;
    setBusy(true);
    setError('');
    try {
      if (!person && !canCreate(state.subscription.plan, 'people', state.people.length))
        throw new Error('You’ve reached the limit for people on your plan.');
      if (mergeTarget) throw new Error('This looks like someone you already have.');
      const id = person?.id || crypto.randomUUID();
      const at = new Date().toISOString();
      const background =
        li && !person
          ? li.facts
              .filter((_, i) => liKeep.has(i))
              .map((f) => ({ ...f, id: crypto.randomUUID(), added_at: at }))
          : undefined;
      await command({
        action: 'person',
        payload: {
          id,
          ...form,
          name: form.name.trim(),
          interests,
          rhythm_days: rhythm,
          ...(background ? { background } : {}),
          ...(li && !person && liUrl && li.url ? { linkedin_url: li.url } : {}),
        },
      });
      onDone();
      if (!person) router.push(`/app/people/${id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const text = (k: keyof FormState, max = 200, area = false) => (
    <Field
      key={k}
      label={LABEL[k]}
      optional={k !== 'name'}
      className={area ? 'sm:col-span-2' : undefined}
    >
      {(fid) => (
        <div className="relative">
          {area ? (
            <textarea
              id={fid}
              className={cn('field min-h-20', fromGrid.has(k) && 'border-ai-line bg-ai-mark/40')}
              value={form[k]}
              maxLength={max}
              placeholder={HOLDER[k]}
              onChange={(e) => set(k, e.target.value)}
            />
          ) : (
            <input
              id={fid}
              className={cn(
                'field',
                fromGrid.has(k) && 'border-ai-line bg-ai-mark/40 pr-24',
                fromLinkedIn.has(k) && 'pr-28',
              )}
              value={form[k]}
              maxLength={max}
              placeholder={HOLDER[k]}
              data-tour={k === 'name' ? 'person-name' : undefined}
              onChange={(e) => set(k, e.target.value)}
            />
          )}
          {fromGrid.has(k) && (
            <span className="pointer-events-none absolute right-2.5 top-2.5 inline-flex items-center gap-1 text-caption font-semibold text-ai-ink">
              <Sparkles size={11} aria-hidden="true" /> From Grid
            </span>
          )}
          {fromLinkedIn.has(k) && (
            <span className="pointer-events-none absolute right-2.5 top-2.5">
              <FromLinkedIn />
            </span>
          )}
        </div>
      )}
    </Field>
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="flex flex-col gap-5"
      noValidate
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-section">{person ? 'Edit details' : 'Add a person'}</h2>
          {!person && (
            <p className="mt-0.5 text-ui text-muted">
              A name is enough. Add what you know, and Grid uses it to prepare you.
            </p>
          )}
        </div>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" onClick={onDone}>
          <X size={16} />
        </Button>
      </div>

      {!person && (
        <div className="flex flex-col gap-3">
          <div
            role="tablist"
            aria-label="Start from"
            className="inline-flex w-fit gap-1 rounded-full bg-surface-2 p-1 text-small font-semibold"
          >
            {(
              [
                ['linkedin', 'From their LinkedIn'],
                ['paste', 'Paste anything else'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={source === id}
                onClick={() => setSource(id)}
                className={cn(
                  'rounded-full px-3.5 py-1.5 transition-colors',
                  source === id
                    ? 'bg-surface text-fg shadow-[0_1px_2px_rgb(11_21_38/0.08)]'
                    : 'text-muted hover:text-fg',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {source === 'linkedin' ? (
            <div className="rounded-card border border-line bg-surface-2/50 p-4">
              {!li ? (
                <LinkedInIntake onRead={fromProfile} />
              ) : (
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-ui">
                      <Linkedin
                        size={15}
                        className="text-[#0a66c2] dark:text-[#70b5f9]"
                        aria-hidden="true"
                      />
                      <span>
                        Read {li.name ? `${li.name}’s` : 'their'} profile.{' '}
                        <span className="text-muted">
                          {liKeep.size} of {li.facts.length} detail
                          {li.facts.length === 1 ? '' : 's'} will be saved as their background.
                        </span>
                      </span>
                    </p>
                    <span className="flex gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setLiReview((v) => !v)}
                      >
                        {liReview ? 'Hide details' : 'Review'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setLi(null);
                          setFromLinkedIn(new Set());
                        }}
                      >
                        Start over
                      </Button>
                    </span>
                  </div>
                  {liReview && (
                    <ul className="flex flex-col rounded-field bg-surface px-1 py-1">
                      {li.facts.map((f, i) => (
                        <li key={i}>
                          <label className="flex cursor-pointer items-start gap-2.5 rounded-field px-2 py-1.5 text-small hover:bg-surface-2">
                            <input
                              type="checkbox"
                              className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                              checked={liKeep.has(i)}
                              onChange={() =>
                                setLiKeep((s) => {
                                  const n = new Set(s);
                                  if (n.has(i)) n.delete(i);
                                  else n.add(i);
                                  return n;
                                })
                              }
                            />
                            <span>
                              <span className="text-muted">
                                {
                                  {
                                    headline: 'Headline',
                                    role: 'Role',
                                    education: 'School',
                                    skill: 'Skill',
                                  }[f.kind]
                                }
                                :
                              </span>{' '}
                              {f.kind === 'role'
                                ? [f.text, f.org].filter(Boolean).join(' at ')
                                : f.kind === 'education'
                                  ? [f.org, f.text !== 'Studied' ? f.text : '']
                                      .filter(Boolean)
                                      .join(', ')
                                  : f.text}
                              {f.years && <span className="text-muted"> · {f.years}</span>}
                            </span>
                          </label>
                        </li>
                      ))}
                      {li.url && (
                        <li>
                          <label className="flex cursor-pointer items-start gap-2.5 rounded-field px-2 py-1.5 text-small hover:bg-surface-2">
                            <input
                              type="checkbox"
                              className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                              checked={liUrl}
                              onChange={() => setLiUrl((v) => !v)}
                            />
                            <span>
                              <span className="text-muted">Profile link:</span> {li.url}
                            </span>
                          </label>
                        </li>
                      )}
                    </ul>
                  )}
                  <p className="text-caption text-muted">
                    Check the fields below. Anything marked From LinkedIn came from what you gave
                    Grid.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-card border border-ai-line bg-ai-mark/30 p-4">
              <label
                htmlFor="paste-contact"
                className="flex items-center gap-1.5 text-ui font-semibold"
              >
                <Sparkles size={14} className="text-ai-ink" aria-hidden="true" /> Paste what you
                know
                <span className="font-normal text-muted">· Optional</span>
              </label>
              <p className="mt-0.5 text-small text-muted">
                A LinkedIn headline, an email signature, or your notes. Grid fills the fields below
                and you check them. Nothing is looked up.
              </p>
              <textarea
                id="paste-contact"
                className="field mt-2 min-h-20 bg-surface"
                maxLength={4000}
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
                placeholder={
                  'Lena Park\nUX Researcher at Wealthsimple\nMet at the Design Systems meetup. Can help with research ops.'
                }
              />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={paste.trim().length < 3 || reading}
                  onClick={() => void fill()}
                >
                  <Sparkles size={14} className="text-ai-ink" aria-hidden="true" />
                  {reading ? 'Reading…' : 'Fill with Grid'}
                </Button>
                {fromGrid.size > 0 && (
                  <AIBadge
                    label={`Filled ${fromGrid.size} field${fromGrid.size === 1 ? '' : 's'}. Check them below.`}
                    className="h-auto py-1"
                  />
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {text('name', 120)}
        {text('role')}
        {text('company')}
        {text('met', 500)}
      </div>
      {dup && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-field bg-warn-soft px-3.5 py-2.5 text-ui text-warn">
          <span className="flex items-center gap-1.5">
            <CircleAlert size={14} aria-hidden="true" />
            {dup.name}
            {dup.company ? ` (${dup.company})` : ''} is already in your people.
          </span>
          <Button type="button" size="sm" variant="secondary" asChild>
            <Link href={`/app/people/${dup.id}`}>Open {dup.name.split(' ')[0]}</Link>
          </Button>
        </div>
      )}

      <div className="border-t border-line pt-4">
        <button
          type="button"
          onClick={() => setMore((m) => !m)}
          aria-expanded={more}
          className="flex items-center gap-1.5 text-ui font-semibold"
        >
          <ChevronDown
            size={16}
            className={cn('transition-transform', more ? 'rotate-0' : '-rotate-90')}
            aria-hidden="true"
          />
          More about them
          <span className="font-normal text-muted">
            · what they’re looking for, how they can help, your notes, check-ins
          </span>
        </button>
        <AnimatePresence initial={false}>
          {more && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="grid gap-4 pt-4 sm:grid-cols-2">
                {text('looking_for', 600)}
                {text('can_help_with', 600)}
                {text('notes', 6000, true)}
                <fieldset className="sm:col-span-2">
                  <legend className="mb-2 text-ui font-medium">
                    What they’re into <span className="font-normal text-muted">· Optional</span>
                  </legend>
                  <div className="flex flex-wrap gap-1.5">
                    {INTERESTS.map((b) => (
                      <Chip
                        key={b.id}
                        label={b.label}
                        icon={b.icon}
                        tint={b.tint}
                        size="sm"
                        pressed={interests.includes(b.label)}
                        onToggle={() =>
                          setInterests((s) =>
                            s.includes(b.label)
                              ? s.filter((x) => x !== b.label)
                              : [...s, b.label].slice(-12),
                          )
                        }
                      />
                    ))}
                  </div>
                </fieldset>
                <Field label="Remind me to check in">
                  {(fid) => (
                    <select
                      id={fid}
                      className="field"
                      value={rhythm === null ? 'off' : String(rhythm)}
                      onChange={(e) =>
                        setRhythm(e.target.value === 'off' ? null : Number(e.target.value))
                      }
                    >
                      <option value="14">Every 2 weeks</option>
                      <option value="30">Every month</option>
                      <option value="45">Every 6 weeks</option>
                      <option value="90">Every 3 months</option>
                      <option value="180">Every 6 months</option>
                      <option value="off">Don’t remind me</option>
                    </select>
                  )}
                </Field>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {error && (
        <p className="text-small font-medium text-danger" role="alert">
          {error}
        </p>
      )}
      {mergeTarget && person && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" asChild>
            <Link href={`/app/people/${mergeTarget.id}`}>Open {mergeTarget.name}</Link>
          </Button>
          <Button
            type="button"
            onClick={async () => {
              await command({
                action: 'merge',
                payload: { source: person.id, target: mergeTarget.id },
              });
              router.push(`/app/people/${mergeTarget.id}`);
            }}
          >
            Merge into existing profile
          </Button>
        </div>
      )}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button disabled={busy || !!dup} data-tour="person-save">
          {person ? 'Save changes' : 'Save person'}
        </Button>
      </div>
    </form>
  );
}

/* ================================================================ person */

export function PersonDetail({ id }: { id: string }) {
  const { state, command } = useWorkspace();
  const router = useRouter();
  const toast = useToast();
  const person = state.people.find((p) => p.id === id);
  const memory = state.person_memory.find((m) => m.person_id === id);
  const search = useSearchParams();
  const [editing, setEditing] = useState(search.get('edit') === '1');
  const [memoryEditing, setMemoryEditing] = useState(false);
  const [summary, setSummary] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [composer, setComposer] = useState<{ kind: MomentKind; person_ids: string[] } | null>(
    search.get('compose') === 'check_in' ? { kind: 'check_in', person_ids: [id] } : null,
  );
  const [now] = useState(() => Date.now());
  const [asking, setAsking] = useState<'ask' | 'nudge' | null>(
    search.get('ask') === 'nudge' ? 'nudge' : search.get('ask') ? 'ask' : null,
  );
  if (!person)
    return (
      <EmptyState
        title="Person not found"
        description="This person may have been removed or merged into another profile."
        href="/app/connect"
        label="Back to People"
      />
    );
  const first = person.name.split(' ')[0];
  const asked = askedPeople(state, now).find((a) => a.person.id === id) || null;
  const neverChatted = !state.chats.some((c) => c.person_id === id);
  const canAsk = neverChatted && !asked;
  const setAsk = (status: 'yes' | 'declined') =>
    command({
      action: 'person',
      payload: { ...personPayload(person), ask: { ...person.ask!, status } },
    });
  const next = nextFor(state, id, now);
  const top = next[0];
  const captured = state.chats.filter((c) => c.person_id === id && c.status === 'debriefed');
  const intros = introIdeas(state, 20)
    .filter((i) => i.a.id === id || i.b.id === id)
    .slice(0, 2);
  const last = lastTogether(id, state, now);
  const rhythm =
    person.rhythm_days === null
      ? 'No check-in reminders'
      : `Check in every ${
          {
            14: '2 weeks',
            30: 'month',
            45: '6 weeks',
            90: '3 months',
            180: '6 months',
          }[person.rhythm_days ?? 45] || `${person.rhythm_days} days`
        }`;
  async function saveMemory() {
    setBusy(true);
    try {
      await command({ action: 'memory', payload: { person_id: id, summary } });
      setMemoryEditing(false);
      toast({ text: 'Saved in your words. Grid won’t overwrite it.' });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const primary =
    top && top.kind !== 'owe' ? (
      <Button asChild>
        <Link href={top.href}>{top.cta}</Link>
      </Button>
    ) : (
      <Button asChild>
        <Link href={`/app/chats/new?person=${id}`}>
          <Plus size={15} aria-hidden="true" /> Plan a chat
        </Link>
      </Button>
    );

  return (
    <>
      <Link
        href="/app/connect"
        className="mb-4 inline-flex h-9 items-center gap-1.5 text-small font-semibold text-muted hover:text-fg"
      >
        <ArrowLeft size={14} aria-hidden="true" /> People
      </Link>

      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <Face name={person.name} size={64} />
          <div className="min-w-0">
            <AnimatedTitle text={person.name} className="text-page leading-tight md:text-page-lg" />
            <p className="mt-0.5 text-body text-muted">
              {[person.role, person.company].filter(Boolean).join(' · ') || 'No role added'}
            </p>
            <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-small text-muted">
              {person.met && <span>Met: {person.met}</span>}
              {captured.length > 0 && (
                <span>
                  {captured.length} chat{captured.length === 1 ? '' : 's'} with notes
                </span>
              )}
              <span className={`orbit-${orbit(id, state, now)} inline-flex items-center gap-1.5`}>
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: 'var(--o)' }}
                  aria-hidden="true"
                />
                {last ? `Last in touch ${since(last, now).toLowerCase()}` : 'No chats yet'}
              </span>
            </p>
          </div>
        </div>
        {/* Quiet actions first; the primary is last, at the right. */}
        <div className="flex flex-wrap justify-end gap-2">
          {/* A second "Plan a chat" only when none is planned; otherwise the primary covers it. */}
          {top &&
            top.kind !== 'owe' &&
            !top.href.startsWith('/app/chats/new') &&
            !state.chats.some((c) => c.person_id === id && c.status !== 'debriefed') && (
              <Button variant="secondary" asChild>
                <Link href={`/app/chats/new?person=${id}`}>Plan a chat</Link>
              </Button>
            )}
          {canAsk && (
            <Button variant="secondary" onClick={() => setAsking('ask')}>
              <Send size={15} aria-hidden="true" /> Ask for a chat
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={() => setComposer({ kind: 'check_in', person_ids: [id] })}
          >
            <Plus size={15} aria-hidden="true" /> Log a moment
          </Button>
          <Button variant="ghost" onClick={() => setEditing((e) => !e)}>
            Edit
          </Button>
          {primary}
        </div>
      </header>

      {asked && (
        <div
          className={cn(
            'mb-6 flex flex-wrap items-center justify-between gap-3 rounded-card border px-4 py-3',
            asked.stage === 'nudge'
              ? 'border-warn-line/60 bg-warn-soft'
              : asked.stage === 'yes'
                ? 'border-success/30 bg-success/10'
                : 'border-line bg-surface',
          )}
          role="status"
        >
          <p className="flex items-center gap-2 text-ui">
            <Send size={15} aria-hidden="true" className="shrink-0 text-muted" />
            <span>
              {asked.stage === 'yes' ? (
                <>
                  <b className="font-semibold">{first} said yes.</b> Plan the chat while it’s fresh.
                </>
              ) : asked.stage === 'nudge' ? (
                <>
                  <b className="font-semibold">No reply in {asked.days} days.</b> One short nudge is
                  normal and polite.
                </>
              ) : (
                <>
                  You asked {first} for a chat{' '}
                  {asked.days === 0
                    ? 'today'
                    : asked.days === 1
                      ? 'yesterday'
                      : `${asked.days} days ago`}
                  . <span className="text-muted">Waiting to hear back.</span>
                </>
              )}
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            {asked.stage === 'yes' ? (
              <Button size="sm" asChild>
                <Link href={`/app/chats/new?person=${id}`}>Plan the chat</Link>
              </Button>
            ) : (
              <>
                {asked.stage === 'nudge' && (
                  <Button size="sm" onClick={() => setAsking('nudge')}>
                    Draft a nudge
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => void setAsk('yes')}>
                  They said yes
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void setAsk('declined')}>
                  {asked.stage === 'nudge' ? 'Stop waiting' : 'They said no'}
                </Button>
              </>
            )}
          </div>
        </div>
      )}
      <AnimatePresence initial={false}>
        {editing && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="card mb-6 p-5 md:p-6">
              <PersonForm person={person} onDone={() => setEditing(false)} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {error && (
        <p className="mb-4 text-small text-danger" role="alert">
          {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
        <div className="flex min-w-0 flex-col gap-6">
          {/* What's next: the reason you opened this page, most of the time. */}
          <section className="card p-5 md:p-6" aria-labelledby="next-title">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 id="next-title" className="text-section">
                Next with {first}
              </h2>
              <span className="text-caption text-muted">From your records</span>
            </div>
            {next.length ? (
              <ul className="divide-y divide-line">
                {next.map((n, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1 basis-[240px]">
                      <NextChip n={n} />
                      <p className="mt-1 text-body leading-snug">{n.detail}</p>
                    </div>
                    <NextAction n={n} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ui text-muted">
                Nothing open with {first}. A little breathing room. Plan a chat when you’re ready.
              </p>
            )}
          </section>

          {/* The story is Grid's draft from your captured chats, unless you've rewritten it. */}
          <section
            className={cn(
              'p-5 md:p-6',
              memory?.summary && !memory.edited ? 'card-insight' : 'card',
            )}
            aria-labelledby="story-title"
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 id="story-title" className="text-section">
                The story so far
              </h2>
              <div className="flex items-center gap-2">
                {memory?.summary &&
                  (memory.edited ? (
                    <AIBadge state="edited" label="Your words" />
                  ) : (
                    <AIBadge
                      label={`Drafted by Grid from ${captured.length} chat${captured.length === 1 ? '' : 's'}`}
                    />
                  ))}
                {memory?.summary && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSummary(memory?.summary || '');
                      setMemoryEditing(!memoryEditing);
                    }}
                  >
                    {memoryEditing ? 'Cancel' : 'Edit'}
                  </Button>
                )}
              </div>
            </div>
            {memoryEditing ? (
              <div className="flex flex-col gap-2">
                <label className="sr-only" htmlFor="memory-summary">
                  The story so far
                </label>
                <textarea
                  id="memory-summary"
                  className="field min-h-28"
                  maxLength={2400}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                />
                <p className="text-small text-muted">
                  Once you save your version, Grid stops rewriting it after new chats.
                </p>
                <Button
                  size="sm"
                  className="self-start"
                  disabled={busy}
                  onClick={() => void saveMemory()}
                >
                  Save my version
                </Button>
              </div>
            ) : (
              <p className="memory-text text-body leading-relaxed">
                {memory?.summary ||
                  `After you capture your first chat with ${first}, Grid drafts a short story here from your notes. You can rewrite it any time.`}
              </p>
            )}
          </section>

          <section aria-labelledby="timeline-title">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 id="timeline-title" className="text-section">
                Timeline
              </h2>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setComposer({ kind: 'check_in', person_ids: [id] })}
              >
                <Plus size={14} aria-hidden="true" /> Log a moment
              </Button>
            </div>
            <Feed personId={id} />
          </section>
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
          <section className="rounded-card border border-line bg-surface p-4 lg:p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-title">About {first}</h2>
              <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
                Edit
              </Button>
            </div>
            <dl className="mt-2 flex flex-col gap-3 text-ui">
              {(
                [
                  ['How you met', person.met],
                  ['Looking for', person.looking_for],
                  ['Can help with', person.can_help_with],
                  ['Your notes', person.notes],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-small font-semibold text-muted">{k}</dt>
                  <dd className={cn('mt-0.5 whitespace-pre-wrap', !v && 'text-faint')}>
                    {v || (
                      <button
                        type="button"
                        onClick={() => setEditing(true)}
                        className="text-small text-muted hover:text-fg"
                      >
                        Add
                      </button>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            {(person.interests || []).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(person.interests || []).map((t) => (
                  <Chip key={t} label={t} size="sm" />
                ))}
              </div>
            )}
            <p className="mt-4 flex items-center gap-1.5 border-t border-line pt-3 text-small text-muted">
              <RefreshCw size={13} aria-hidden="true" /> {rhythm}
            </p>
          </section>

          <TheirBackground person={person} />

          {intros.length > 0 && (
            <section className="card-insight p-4 lg:p-5" aria-labelledby="intro-title">
              <h2 id="intro-title" className="text-title">
                Who should {first} meet?
              </h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-caption font-semibold text-ai-ink">
                <Sparkles size={11} aria-hidden="true" /> Suggested by Grid, from what you’ve noted
              </p>
              <ul className="mt-2 divide-y divide-ai-line/60">
                {intros.map((i) => {
                  const other = i.a.id === id ? i.b : i.a;
                  return (
                    <li key={other.id} className="py-3">
                      <div className="flex items-start gap-2.5">
                        <Face name={other.name} size={30} />
                        <div className="min-w-0">
                          <Link
                            href={`/app/people/${other.id}`}
                            className="text-ui font-semibold hover:text-accent"
                          >
                            {other.name}
                          </Link>
                          <p className="text-small leading-snug text-muted">{i.reason}</p>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="mt-2"
                        onClick={() => setComposer({ kind: 'intro', person_ids: [id, other.id] })}
                      >
                        <MessageSquareText size={14} aria-hidden="true" /> Draft the intro
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <div className="px-1">
            <button
              className="text-small font-semibold text-danger"
              onClick={() => setDeleting(!deleting)}
            >
              Remove {first} and their chats
            </button>
            <AnimatePresence>
              {deleting && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="mt-3 flex flex-col gap-3 rounded-card border border-danger/30 bg-danger-soft/50 p-4">
                    <p className="text-small">
                      This permanently removes {person.name} and every related chat, note, action
                      and reflection. Type their full name to continue.
                    </p>
                    <label className="sr-only" htmlFor="delete-person">
                      Confirm person name
                    </label>
                    <input
                      id="delete-person"
                      className="field"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                    />
                    <Button
                      variant="danger"
                      className="self-start"
                      disabled={confirm !== person.name || busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await command({ action: 'deletePerson', payload: { id } });
                          router.push('/app/connect');
                        } catch (e) {
                          setError((e as Error).message);
                          setBusy(false);
                        }
                      }}
                    >
                      Remove permanently
                    </Button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </aside>
      </div>
      <MomentComposer
        open={!!composer}
        onClose={() => setComposer(null)}
        initial={composer || undefined}
      />
      <AskForChat
        person={person}
        // A cold ask is for people you haven't met; a nudge only follows an ask you sent.
        open={asking === 'nudge' ? !!asked : !!asking && neverChatted}
        nudge={asking === 'nudge'}
        onClose={() => setAsking(null)}
      />
    </>
  );
}
