'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  BookmarkCheck,
  CalendarClock,
  Check,
  Mic,
  PenLine,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useWorkspace } from './workspace';
import { ProgressPeek } from './your-progress';
import { ScenarioArt } from './scenario-art';
import { formatDate } from './app-parts';
import { Button } from './ui/button';
import { Face, PageHeader, Segmented, useToast } from './ui/kit';
import { SkillRadar } from './skill-radar';
import { learnModel, practiceHref, sessionScenario, type NowItem } from '@/lib/learn';
import { SCENARIOS, type Scenario } from '@/lib/practice';
import { intentionKey, intentions, type Intention } from '@/lib/recommend';
import { isDismissed } from '@/lib/insights';
import { cn, EASE_OUT } from '@/lib/utils';
import type { PracticeSession } from '@/lib/types';

/*
 * Learn, as a place your practice accumulates. Four layers, in order of how much they matter today:
 *   1. Now       what is worth working on, and the reason, from your own records. Can be empty.
 *   2. Continue  your last kept session and what you took from it.
 *   3. Explore   every practice, as two modes: say it out loud, or write it.
 *   4. History   what you have practised and kept over time. Counts, never scores.
 * The rail opens with Your progress: what all of it adds up to, shown as evidence, never points.
 * A first visit gets a different page: what Learn is, the two modes, and a place to begin.
 */

const MODE = {
  spoken: {
    label: 'Say it out loud',
    short: 'Spoken',
    icon: Mic,
    tint: 'indigo',
    line: 'A practice partner replies. Captions are always on, and you can type instead.',
  },
  written: {
    label: 'Write it',
    short: 'Written',
    icon: PenLine,
    tint: 'orange',
    line: 'Draft the message you would send, then see how it lands.',
  },
} as const;

const FEELING: Record<string, string> = {
  rough: 'Felt rough',
  okay: 'Felt okay',
  good: 'Felt good',
};
const DAY = 86400000;

function when(iso: string, now: number, tz: string) {
  const days = Math.round((new Date(iso).getTime() - now) / DAY);
  const date = formatDate(iso, tz);
  if (days <= 0) return `Today · ${date}`;
  if (days === 1) return `Tomorrow · ${date}`;
  return `In ${days} days · ${date}`;
}

/** One line of what your practice amounts to, in words: what you've kept and what's open. */
function summary(m: ReturnType<typeof learnModel>) {
  const kept = m.history.flatMap((h) => h.sessions).length;
  const notes = m.notes.length;
  const a = kept
    ? `You’ve kept ${kept} ${kept === 1 ? 'rehearsal' : 'rehearsals'}`
    : 'No rehearsals kept yet';
  return notes
    ? `${a}, and you’re working on ${notes} ${notes === 1 ? 'note' : 'notes'} from them.`
    : `${a}.`;
}

export function LearnHome({
  onReview,
  tabs,
  only,
}: {
  onReview: (s: PracticeSession) => void;
  /** The Skills · Practice · Growth bar, under the header. */
  tabs?: React.ReactNode;
  /** On the other tabs, render just the header and the bar. */
  only?: 'header';
}) {
  const { state } = useWorkspace();
  const [now] = useState(() => Date.now());
  const m = useMemo(() => learnModel(state, now), [state, now]);
  const tz = state.profile.timezone;

  return (
    <>
      <PageHeader
        title="Learn"
        description={
          m.newcomer
            ? 'Rehearse conversations before they happen. What you keep from each one collects here.'
            : summary(m)
        }
      >
        {/* Phones stack the rail below a tall rehearsal card, so progress also gets a way in here. */}
        {!m.newcomer && (
          <Link
            href="/app/learn?tab=progress"
            className="chip-surface inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-ui font-semibold text-accent hover:border-accent lg:hidden"
          >
            <Check size={14} strokeWidth={2.6} aria-hidden="true" /> Your progress
          </Link>
        )}
      </PageHeader>
      {tabs}
      {only === 'header' ? null : m.newcomer ? (
        <div className="flex flex-col gap-12 pb-8">
          <NowLayer items={m.now} newcomer={m.newcomer} now={now} tz={tz} />
          <FirstSteps />
          <ExploreLayer done={m.done} newcomer={m.newcomer} />
        </div>
      ) : (
        // Same frame as Home and People: what to do in the main column, your record in the rail.
        <div className="grid grid-cols-1 gap-x-10 gap-y-10 pb-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* Below lg both columns dissolve so phones read: Now, Progress, Continue, Explore, History, Topics. */}
          <div className="flex min-w-0 flex-col gap-10 max-lg:contents">
            <div className="min-w-0 max-lg:order-1">
              <NowLayer items={m.now} newcomer={m.newcomer} now={now} tz={tz} />
            </div>
            {/* What your practice adds up to: the payoff, with proof. */}
            <div className="min-w-0 max-lg:order-3">
              <ProgressPeek />
            </div>
            <div className="min-w-0 max-lg:order-4">
              <ExploreLayer done={m.done} newcomer={m.newcomer} />
            </div>
          </div>
          <aside className="flex flex-col gap-6 max-lg:contents lg:sticky lg:top-6 lg:self-start">
            {/* V1's skills radar, in the rail; tap it to flip to bars. */}
            <div className="min-w-0 max-lg:order-2">
              <SkillRadar />
            </div>
            <div className="min-w-0 max-lg:order-5">
              <HistoryLayer model={m} tz={tz} onReview={onReview} />
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

/* ---------- 1. Now ---------- */

function NowLayer({
  items,
  newcomer,
  now,
  tz,
}: {
  items: NowItem[];
  newcomer: boolean;
  now: number;
  tz: string;
}) {
  if (!items.length) {
    // A newcomer gets First steps instead. A returning learner with nothing pending gets a calm
    // line, not a filler recommendation.
    if (newcomer) return null;
    return (
      <section aria-labelledby="now-title">
        <h2 id="now-title" className="sr-only">
          Worth working on now
        </h2>
        <p className="rounded-card border border-dashed border-line px-5 py-4 text-body text-muted">
          Nothing is waiting on you. When you plan a conversation, or keep a note after practising,
          it will show up here.
        </p>
      </section>
    );
  }
  // One lead. Other chats coming up live on Home and Conversations, and other notes in Practice
  // history, so Learn doesn't keep a second "what's next" list of its own.
  const [lead] = items;
  return (
    <section aria-labelledby="now-title">
      {/* The hero carries its own label; a separate heading above it only competed with it. */}
      <h2 id="now-title" className="sr-only">
        Worth working on now
      </h2>
      <div className="@container">
        <Rise className="card overflow-hidden">
          {lead.kind === 'upcoming' ? (
            <RehearsalLead item={lead} now={now} tz={tz} />
          ) : (
            <Lead item={lead} now={now} tz={tz} />
          )}
        </Rise>
      </div>
    </section>
  );
}

/**
 * The hero when a chat is coming up: a rehearsal plan, not a portrait.
 *
 * Read in order: who and when (once), what to do, what the rehearsal covers (the three moments of
 * the conversation, from your own prep, like a roleplay's task list), the one thing you'll bring
 * to it (your own notes, as a choice, so they shape the rehearsal instead of competing with it),
 * then one button with how long it takes.
 */
function RehearsalLead({
  item,
  now,
  tz,
}: {
  item: Extract<NowItem, { kind: 'upcoming' }>;
  now: number;
  tz: string;
}) {
  const { state } = useWorkspace();
  const p = state.people.find((x) => x.id === item.personId)!;
  const first = p.name.split(' ')[0];
  const chat = state.chats.find((c) => c.id === item.chatId);
  const prep = chat?.prep_json ?? null;
  // Notes about this person first, then your other open notes, newest first. Three at most.
  const options = useMemo(() => {
    const own = intentions(state)
      .filter((i) => !i.done && !isDismissed(state, intentionKey(i.text)))
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((i) => i.text);
    const tied = item.notes.map((n) => n.text);
    return [...new Set([...tied, ...own])].slice(0, 3);
  }, [state, item.notes]);
  const [focus, setFocus] = useState<string | null>(options[0] ?? null);
  const days = Math.round((new Date(item.when).getTime() - now) / DAY);
  const date = new Intl.DateTimeFormat('en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: tz,
  }).format(new Date(item.when));
  const relative = days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
  const href = practiceHref(`chat:${p.id}`, item.chatId, focus ? intentionKey(focus) : null);
  const goal = item.goal ? lower(item.goal) : null;
  return (
    <article className="grid grid-cols-1 @min-[640px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="flex flex-col p-6 @min-[720px]:p-7">
        {/* Who, when and how long, said once. */}
        <div className="flex items-center gap-3">
          <Face name={p.name} size={40} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-body leading-tight">
              <span className="font-semibold">{p.name}</span>
              {(p.role || p.company) && (
                <span className="text-muted">
                  {' · '}
                  {[p.role, p.company].filter(Boolean).join(' at ')}
                </span>
              )}
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-small font-semibold text-accent-strong dark:text-accent">
              <CalendarClock size={13} aria-hidden="true" />
              {date} · {relative}
              <span className="font-normal text-muted">· About 5 minutes</span>
            </p>
          </div>
        </div>

        {/* What to do. */}
        <h3 className="mt-5 text-balance text-page/[1.15] font-semibold tracking-[-0.015em] @min-[720px]:text-page/[1.12]">
          Rehearse your chat with {first}
        </h3>
        {goal && (
          <p className="mt-2 max-w-[48ch] text-body/[1.5] text-muted">
            <span className="font-semibold text-fg">Your goal:</span> {goal}
          </p>
        )}

        {/* The one thing you'll bring to it: your own notes, as a choice. */}
        {options.length > 0 && (
          <fieldset className="mt-5 min-w-0">
            <legend className="text-small font-semibold text-muted">
              Pick one thing to work on
            </legend>
            <div className="mt-2 flex min-w-0 flex-wrap gap-1.5">
              {options.map((o) => {
                const on = focus === o;
                return (
                  <button
                    key={o}
                    type="button"
                    // One at a time, and optional: pressing the chosen one clears it.
                    aria-pressed={on}
                    onClick={() => setFocus(on ? null : o)}
                    className={cn(
                      'inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 text-left text-small transition-colors',
                      on
                        ? 'border-accent bg-accent-soft font-semibold text-accent-strong dark:text-accent'
                        : 'border-line-strong text-fg hover:border-field-line hover:bg-surface-2',
                    )}
                  >
                    {on ? (
                      <Check size={13} strokeWidth={3} aria-hidden="true" className="shrink-0" />
                    ) : (
                      <BookmarkCheck size={13} aria-hidden="true" className="shrink-0 text-muted" />
                    )}
                    <span className="min-w-0 truncate">{o}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
      </div>

      {/* Two speech bubbles: the conversation you're about to have. */}
      <div className="flex items-center justify-center px-6 pb-2 pt-6 @min-[640px]:py-7 @min-[640px]:pr-7">
        <ChatIllustration />
      </div>
      {/* Actions span the card, on its right edge. */}
      <div className="col-span-full flex flex-wrap items-center justify-end gap-2 px-6 pb-6 @min-[720px]:px-7 @min-[720px]:pb-7">
        <Button asChild variant="secondary" size="lg">
          <Link href={`/app/chats/${item.chatId}?tab=prep`}>
            {prep ? 'Open your plan' : 'Make a plan'}
          </Link>
        </Button>
        <Button asChild size="lg">
          <Link href={href} scroll={false}>
            <Mic size={16} aria-hidden="true" /> Start rehearsal
          </Link>
        </Button>
      </div>
    </article>
  );
}

const PANEL: Record<NowItem['kind'], string> = {
  upcoming: 'bg-accent-soft',
  resume: 'tint-orange bg-[var(--tb)]',
  note: 'tint-green bg-[var(--tb)]',
  goal: 'tint-purple bg-[var(--tb)]',
};

/**
 * The one thing to do first. Weight comes from composition: the largest type on the page, the only
 * large filled button, and a picture of what it is about (the person you're meeting, or the
 * practice) on a panel in the kind's colour.
 */
function Lead({ item, now, tz }: { item: NowItem; now: number; tz: string }) {
  const { state } = useWorkspace();
  const v = describe(item, state, now, tz);
  return (
    <article className="grid grid-cols-1 @min-[560px]:grid-cols-[minmax(0,1fr)_minmax(200px,0.7fr)]">
      <div className="flex flex-col p-6 @min-[720px]:p-8">
        <p className={cn('flex items-center gap-1.5 text-small font-semibold', v.toneClass)}>
          <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', v.dot)} />
          {v.eyebrow}
        </p>
        <h3 className="mt-2 text-balance text-page/[1.15] font-semibold tracking-[-0.015em] @min-[720px]:text-page/[1.12]">
          {v.title}
        </h3>
        <p className="mt-2.5 max-w-[46ch] text-body/[1.55] text-muted">{v.why}</p>
        {v.notes.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Your notes for this">
            {v.notes.map((n) => (
              <li
                key={n}
                className="tint-green inline-flex items-center gap-1.5 rounded-full bg-[var(--tb)] px-2.5 py-1 text-small text-[var(--t)]"
              >
                <BookmarkCheck size={12} aria-hidden="true" />
                {n}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
          {v.href ? (
            <Button asChild size="lg">
              <Link href={v.href} scroll={false}>
                <v.ActionIcon size={16} aria-hidden="true" /> {v.action}
              </Link>
            </Button>
          ) : null}
          {v.secondary}
        </div>
      </div>
      <div
        aria-hidden="true"
        className={cn(
          'relative hidden items-center justify-center overflow-hidden p-6 @min-[560px]:flex',
          PANEL[item.kind],
        )}
      >
        {v.hero}
      </div>
    </article>
  );
}

/** The others: same reasons, quieter. One action each, as the row itself. */
type View = {
  eyebrow: string;
  title: string;
  why: string;
  notes: string[];
  action: string;
  ActionIcon: typeof Play;
  href: string | null;
  toneClass: string;
  dot: string;
  visual: (size: 'sm' | 'md' | 'lg') => React.ReactNode;
  /** The large picture on the hero's panel. */
  hero: React.ReactNode;
  secondary?: React.ReactNode;
};

function sourceOf(n: Intention, state: ReturnType<typeof useWorkspace>['state'], tz: string) {
  if (n.sourceKind === 'practice') {
    const s = (state.practice_sessions || []).find((x) => x.id === n.sourceId);
    const sc = s && sessionScenario(s);
    return `You kept this after ${sc ? `“${sc.title}”` : 'a practice'} on ${formatDate(n.date, tz)}.`;
  }
  const chat = state.chats.find((c) => c.id === n.sourceId);
  const p = chat && state.people.find((x) => x.id === chat.person_id);
  return p
    ? `You wrote this after your chat with ${p.name.split(' ')[0]} on ${formatDate(n.date, tz)}.`
    : `You wrote this in a reflection on ${formatDate(n.date, tz)}.`;
}

function art(sc: Scenario | null, size: 'sm' | 'md' | 'lg') {
  return sc ? (
    <ScenarioArt
      id={sc.id}
      tint={sc.tint}
      className={
        size === 'lg' ? 'h-[84px] w-[152px]' : size === 'md' ? 'h-[54px] w-[96px]' : 'h-8 w-[58px]'
      }
    />
  ) : null;
}

/** A practice's illustration at hero size, framed on the panel. */
function bigArt(sc: Scenario | null) {
  return sc ? (
    <ScenarioArt
      id={sc.id}
      tint={sc.tint}
      className="aspect-[200/110] w-full max-w-[280px] rounded-[14px] bg-surface"
    />
  ) : null;
}

function describe(
  item: NowItem,
  state: ReturnType<typeof useWorkspace>['state'],
  now: number,
  tz: string,
): View {
  switch (item.kind) {
    case 'resume': {
      const sc = item.scenario;
      const title = sc?.title || 'Your rehearsal';
      return {
        eyebrow: 'Unfinished',
        title,
        why: `You stopped after ${item.turns} ${item.turns === 1 ? 'turn' : 'turns'} on ${formatDate(item.session.created_at, tz)}. It picks up where you left off.`,
        notes: [],
        action: 'Resume',
        ActionIcon: Play,
        href: item.href,
        toneClass: 'text-[color:var(--t)] tint-orange',
        dot: 'bg-warn-mark',
        visual: (s) => art(sc, s),
        hero: bigArt(sc),
      };
    }
    case 'upcoming': {
      const p = state.people.find((x) => x.id === item.personId)!;
      return {
        eyebrow: `Coming up · ${when(item.when, now, tz)}`,
        title: `Your chat with ${p.name}`,
        why: item.goal ? `You planned to ${lower(item.goal)}` : 'You planned this conversation.',
        notes: item.notes.map((n) => n.text),
        action: 'Rehearse it',
        ActionIcon: Mic,
        href: item.href,
        toneClass: 'text-accent-strong dark:text-accent',
        dot: 'bg-accent',
        visual: (s) => <Face name={p.name} size={s === 'sm' ? 32 : 48} />,
        // Who you're meeting, and when: the two facts the rehearsal is for.
        hero: (
          <div className="flex flex-col items-center gap-3 text-center">
            {/* The two people in the conversation you're rehearsing: them, and you. */}
            <span className="relative">
              <span className="block rounded-full bg-surface p-1.5">
                <Face name={p.name} size={88} />
              </span>
              <span className="absolute -bottom-1 -right-3 rounded-full bg-surface p-1">
                <Face name={state.profile.name || 'You'} size={40} />
              </span>
            </span>
            <span className="rounded-full bg-surface px-3 py-1 text-small font-semibold text-accent-strong dark:text-accent">
              {new Intl.DateTimeFormat('en', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                timeZone: tz,
              }).format(new Date(item.when))}
            </span>
          </div>
        ),
      };
    }
    case 'note':
      return {
        eyebrow: 'You said you’d try',
        title: item.note.text,
        why: sourceOf(item.note, state, tz),
        notes: [],
        action: 'Practise it again',
        ActionIcon: RotateCcw,
        href: item.href,
        toneClass: 'text-[color:var(--t)] tint-green',
        dot: 'bg-[#1f8a5b]',
        // A note always looks like a note. Illustrations stand for practices, so two notes from the
        // same practice don't look identical.
        visual: (s) => (
          <span
            className={cn(
              'tint-green flex items-center justify-center rounded-field bg-[var(--tb)] text-[var(--t)]',
              s === 'sm' ? 'h-8 w-8' : 'h-12 w-12',
            )}
            aria-hidden="true"
          >
            <BookmarkCheck size={s === 'sm' ? 14 : 20} />
          </span>
        ),
        hero: (
          <span className="flex h-24 w-24 items-center justify-center rounded-[22px] bg-surface text-[var(--t)]">
            <BookmarkCheck size={40} strokeWidth={1.75} />
          </span>
        ),
        secondary: <SetAside text={item.note.text} />,
      };
    case 'goal':
      return {
        eyebrow: 'You chose to work on',
        title: item.title,
        why: item.done
          ? `“${item.scenario.title}” practises it. You’ve done it ${item.done}×.`
          : `“${item.scenario.title}” practises it.`,
        notes: [],
        action: item.done ? 'Try it again' : 'Start',
        ActionIcon: item.done ? RotateCcw : Play,
        href: item.href,
        // The user's own choice: neutral ink, because violet means "Grid wrote this".
        toneClass: 'text-muted',
        dot: 'bg-line-strong',
        visual: (s) => art(item.scenario, s),
        hero: bigArt(item.scenario),
      };
  }
}
const lower = (t: string) => {
  const s = t.trim().replace(/\.$/, '');
  return `${s.charAt(0).toLowerCase()}${s.slice(1)}.`;
};

/** Hide a note from Learn and Home, with undo. The same key Home uses, so they agree. */
function SetAside({ text }: { text: string }) {
  const { command } = useWorkspace();
  const toast = useToast();
  const id = intentionKey(text);
  return (
    <button
      type="button"
      className="text-ui font-semibold text-muted hover:text-fg"
      onClick={() => {
        void command({ action: 'dismiss', payload: { id, until: 'never' } });
        toast({
          text: 'Set aside. It won’t come back unless you write it again.',
          undo: () => command({ action: 'dismiss', payload: { id, until: null } }),
        });
      }}
    >
      Set aside
    </button>
  );
}

/* ---------- First visit ---------- */

function FirstSteps() {
  const starts: Record<'spoken' | 'written', string> = {
    spoken: 'introduce-yourself',
    written: 'follow-up-after-meeting',
  };
  return (
    <section aria-labelledby="first-title" className="flex flex-col gap-6">
      <div>
        <h2 id="first-title" className="text-section">
          How practice works here
        </h2>
        <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            ['Rehearse', 'A short conversation or message with a practice partner. A few minutes.'],
            [
              'Look back',
              'See your own words. Nothing is scored, and you can say a note doesn’t fit.',
            ],
            [
              'Keep what helps',
              'Only what you choose is kept. It comes back before your real conversations.',
            ],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span
                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-small font-bold text-accent-strong dark:text-accent"
                aria-hidden="true"
              >
                {i + 1}
              </span>
              <span>
                <span className="block text-body font-semibold">{t}</span>
                <span className="block text-ui text-muted">{d}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {(['spoken', 'written'] as const).map((mode, i) => {
          const M = MODE[mode];
          const sc = SCENARIOS.find((s) => s.id === starts[mode])!;
          return (
            <Rise key={mode} delay={0.05 * i}>
              <Link
                href={practiceHref(sc.id)}
                scroll={false}
                className="card interactive group flex h-full flex-col gap-4 p-5"
              >
                <ScenarioArt id={sc.id} tint={sc.tint} className="h-[120px] w-full" />
                <span className="flex items-center gap-2">
                  <ModeBadge mode={mode} />
                  <span className="text-title font-semibold">{M.label}</span>
                </span>
                <span className="text-ui text-muted">{M.line}</span>
                <span className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-3">
                  <span className="min-w-0 text-ui">
                    <span className="text-muted">A good first one: </span>
                    <span className="font-semibold">{sc.title}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-ui font-semibold text-accent">
                    Start
                    <ArrowRight
                      size={15}
                      aria-hidden="true"
                      className="transition-transform group-hover:translate-x-0.5"
                    />
                  </span>
                </span>
              </Link>
            </Rise>
          );
        })}
      </div>
    </section>
  );
}

function ModeBadge({ mode, size = 'md' }: { mode: 'spoken' | 'written'; size?: 'sm' | 'md' }) {
  const M = MODE[mode];
  return (
    <span
      className={cn(
        `tint-${M.tint} inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--tb)] text-[var(--t)]`,
        size === 'sm' ? 'h-6 w-6' : 'h-8 w-8',
      )}
      aria-hidden="true"
    >
      <M.icon size={size === 'sm' ? 13 : 16} />
    </span>
  );
}

/* ---------- 2. Continue ---------- */

/**
 * Every practice as a gallery: the illustration says what the moment is faster than a sentence, so
 * each tile is a picture, a title and one line. The two modes are a filter, not two text-heavy
 * panels; a small mark on each picture says which mode it is.
 */
function ExploreLayer({
  done,
  newcomer,
}: {
  done: ReturnType<typeof learnModel>['done'];
  newcomer: boolean;
}) {
  const [mode, setMode] = useState<'all' | 'spoken' | 'written'>('all');
  const list = SCENARIOS.filter((s) => mode === 'all' || s.mode === mode);
  return (
    <section aria-labelledby="explore-title">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div>
          <h2 id="explore-title" className="text-section">
            {newcomer ? 'Or pick any of these' : 'Explore practice'}
          </h2>
          <p className="text-ui text-muted">
            {mode === 'all'
              ? `${SCENARIOS.length} short practices, a few minutes each`
              : MODE[mode].line}
          </p>
        </div>
        <Segmented
          label="Show practices"
          value={mode}
          onChange={(v) => setMode(v)}
          options={[
            { value: 'all', label: 'All' },
            { value: 'spoken', label: 'Say it' },
            { value: 'written', label: 'Write it' },
          ]}
        />
      </div>
      <div className="@container mt-4">
        <ul className="grid grid-cols-1 gap-4 @min-[560px]:grid-cols-2 @min-[900px]:grid-cols-3">
          {list.map((s) => (
            <ScenarioCard key={s.id} s={s} state={done[s.id]} />
          ))}
        </ul>
      </div>
    </section>
  );
}

/** V1's scenario card: an illustration, the title and skill, and one Start button. */
function ScenarioCard({
  s,
  state,
}: {
  s: Scenario;
  state: ReturnType<typeof learnModel>['done'][string];
}) {
  const reduce = useReducedMotion();
  const verb = state.active ? 'Resume' : state.n ? 'Again' : 'Start';
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.4, ease: EASE_OUT }}
      className="card flex min-w-0 flex-col p-4"
    >
      <div className="relative">
        <ScenarioArt id={s.id} tint={s.tint} className="aspect-[2/1.1] w-full" />
        {(state.n > 0 || state.active) && (
          <span className="absolute right-2 top-2 rounded-full bg-surface/90 px-2 py-0.5 text-caption font-semibold text-muted">
            {state.active ? 'Unfinished' : `${state.n}× practised`}
          </span>
        )}
      </div>
      <h3 className="mt-4 text-body font-semibold">{s.title}</h3>
      <p className="mt-1 flex-1 text-small font-medium text-accent-strong dark:text-accent">
        {s.skill}
      </p>
      <div className="mt-4 flex items-center justify-between gap-2">
        <Button size="sm" variant="secondary" asChild>
          <Link href={practiceHref(s.id)} scroll={false} aria-label={`${verb}: ${s.title}`}>
            <Mic size={13} aria-hidden="true" /> {verb} · {s.turns + 1} min
          </Link>
        </Button>
        <span className="flex gap-1" aria-hidden="true">
          {Array.from({ length: s.turns }).map((_, i) => (
            <span key={i} className="h-1.5 w-4 rounded-full bg-surface-2" />
          ))}
        </span>
      </div>
    </motion.li>
  );
}


/* ---------- 4. History ---------- */

function HistoryLayer({
  model,
  tz,
  onReview,
}: {
  model: ReturnType<typeof learnModel>;
  tz: string;
  onReview: (s: PracticeSession) => void;
}) {
  const all = model.history.flatMap((h) => h.sessions);
  const firstDate = all.at(-1);
  const month = (key: string) =>
    new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
      new Date(`${key}-01T00:00:00Z`),
    );
  return (
    <section aria-labelledby="history-title">
      <div className="mb-3 px-1">
        <h2 id="history-title" className="text-section">
          Practice history
        </h2>
        {firstDate && (
          <p className="mt-0.5 text-small text-muted">
            {all.length} kept {all.length === 1 ? 'session' : 'sessions'} since{' '}
            {formatDate(firstDate.completed_at || firstDate.created_at, tz)}
          </p>
        )}
      </div>
      <div className="card flex flex-col gap-4 p-5">
        <div>
          {model.history.map((h) => (
            <div key={h.month} className="mb-4">
              <h3 className="eyebrow mb-1.5">{month(h.month)}</h3>
              <ol className="relative ml-2 border-l border-line">
                {h.sessions.map((s) => {
                  const sc = sessionScenario(s);
                  const kept = s.feedback?.self?.keep || [];
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => onReview(s)}
                        className="group relative -ml-px flex w-full items-start gap-3 rounded-r-field py-2 pl-4 pr-2 text-left transition-colors hover:bg-surface-2"
                      >
                        <span
                          aria-hidden="true"
                          className="absolute -left-[4.5px] top-[15px] h-2 w-2 rounded-full bg-line-strong group-hover:bg-accent"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-ui font-semibold">
                            {sc?.title || 'Rehearsal'}
                          </span>
                          <span className="block truncate text-small text-muted">
                            {formatDate(s.completed_at || s.created_at, tz)}
                            {s.feedback?.self?.feeling
                              ? ` · ${FEELING[s.feedback.self.feeling]}`
                              : ''}
                            {kept.length ? ` · kept ${kept.length}` : ''}
                          </span>
                        </span>
                        <span className="shrink-0 self-center text-small font-semibold text-accent opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                          Review
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </div>
        <div className="flex justify-end">
          <Link
            href="/app/learn?tab=growth"
            className="group inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-small font-semibold text-accent transition-colors hover:bg-accent-soft hover:text-accent-strong"
          >
            What your notes show
            <ArrowRight
              size={14}
              aria-hidden="true"
              className="transition-transform group-hover:translate-x-0.5"
            />
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ---------- motion ---------- */

function Rise({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  );
}

/** Two speech bubbles, one from you and one from them. Flat, in Grid's palette; decorative. */
function ChatIllustration() {
  return (
    <svg viewBox="0 0 300 200" className="w-full max-w-[300px]" aria-hidden="true">
      {/* Yours: what you'll say. */}
      <rect x="10" y="14" width="176" height="92" rx="26" fill="var(--accent)" />
      <path d="M58 104 l-10 30 l38 -30z" fill="var(--accent)" />
      <rect x="38" y="42" width="112" height="10" rx="5" fill="white" opacity="0.95" />
      <rect x="38" y="64" width="78" height="10" rx="5" fill="white" opacity="0.6" />
      {/* Theirs: the reply, mid-thought. */}
      <rect x="140" y="100" width="150" height="80" rx="26" fill="#e8a2b4" />
      <path d="M250 178 l14 22 l-36 -22z" fill="#e8a2b4" />
      <circle cx="184" cy="140" r="8" fill="white" />
      <circle cx="215" cy="140" r="8" fill="white" />
      <circle cx="246" cy="140" r="8" fill="white" />
    </svg>
  );
}
