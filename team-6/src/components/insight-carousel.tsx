'use client';
import { recHistoryKey } from '@/lib/rec-history';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  EyeOff,
  MoreHorizontal,
} from 'lucide-react';
import { AskGridMark } from './ask-grid';
import { useWorkspace } from './workspace';
import { Faces, useToast } from './ui/kit';
import {
  REC_LABEL,
  recommend,
  recordEvent,
  type Evidence,
  type GroupedItem,
  type RecEvent,
  type RecKind,
  type RecHistory,
} from '@/lib/recommend';
import { useExposure } from './use-exposure';
import { cn, EASE_OUT, firstName } from '@/lib/utils';

type Item = {
  id: string;
  label: string;
  title: string;
  /** Recommendations carry their reasons and can be snoozed or hidden. */
  why?: string;
  whyNow?: string;
  rec?: boolean;
  action: { label: string; href: string };
  people?: string[];
  step?: number;
  /** Other open promises folded into this one (G9). */
  more?: GroupedItem[];
  /** Hiding this hides the underlying rhythm or intention (G10, G11). */
  dismissKey?: string;
  /** What kind of recommendation, its deadline and the records it rests on: for timing and sources. */
  kind?: RecKind;
  deadline?: number;
  /** 1 = today, 2 = in the next two days, 3 = when you can. */
  tier?: number;
  evidence?: Evidence[];
};

const WEEK = 7 * 86400000;
/** How long each insight stays before the card moves on. */
const EVERY = 6000;

/**
 * Next up: what Grid recommends now, strongest first. The first item carries its full reasoning
 * and the main action; the rest are quieter rows whose reasons open on request. At most three
 * (the recommender's own cap). When nothing clears the bar, Grid says so on purpose.
 */
export function NextUp() {
  const { state, command } = useWorkspace();
  const toast = useToast();
  const [now] = useState(() => Date.now());
  const [history, logEvent, restoreHistory] = useRecHistory(state.profile.id);
  // Rank against history as it was when the page opened, so items do not reshuffle mid-visit.
  const [rankHistory] = useState(history);
  const items = useMemo<Item[]>(() => {
    // Getting started: until there is a person, a planned chat and a prep, the next step is
    // onboarding, one at a time. These are the same steps the walk-through points at.
    const firstPerson = state.people[0];
    const firstChat = state.chats.find((c) => c.status !== 'debriefed') || state.chats[0];
    const prepped = state.chats.some((c) => !!c.prep_json);
    // A chat that already happened needs notes, not prep: hand over to the recommender.
    const happened = !!firstChat?.scheduled_at && new Date(firstChat.scheduled_at).getTime() < now;
    if (!firstPerson || !firstChat || (!prepped && !happened)) {
      const me = firstName(state.profile.name || 'you');
      if (!firstPerson)
        return [
          {
            id: 'start-person',
            label: 'Getting started · 1 of 3',
            title: `Add your first person, ${me}`,
            why: 'Someone you talk to about work. One is enough to begin.',
            action: { label: 'Add a person', href: '/app/connect?add=1' },
            step: 0,
          },
        ];
      if (!firstChat)
        return [
          {
            id: 'start-chat',
            label: 'Getting started · 2 of 3',
            title: `Plan a chat with ${firstName(firstPerson.name)}`,
            why: 'Pick one thing you want to learn from them. Grid builds the prep.',
            action: {
              label: 'Plan the chat',
              href: `/app/chats/new?mode=prep&person=${firstPerson.id}`,
            },
            people: [firstPerson.name],
            step: 1,
          },
        ];
      return [
        {
          id: 'start-prep',
          label: 'Getting started · 3 of 3',
          title: `Prepare for your chat with ${firstName(firstPerson.name)}`,
          why: 'Grid turns your goal and notes into an opener, questions and a clear ask.',
          action: { label: 'Open the chat', href: `/app/chats/${firstChat.id}` },
          people: [firstPerson.name],
          step: 2,
        },
      ];
    }
    const muted = state.profile.engagement?.mutedKinds || [];
    return recommend(state, { now, history: rankHistory })
      .shown.filter((r) => !muted.includes(r.kind))
      .map((r) => ({
        id: r.key,
        label: REC_LABEL[r.kind],
        title: r.title,
        why: r.why,
        whyNow: r.whyNow,
        rec: true,
        action: r.action,
        people: r.people,
        more: r.more,
        dismissKey: r.dismissKey,
        kind: r.kind,
        deadline: r.deadline,
        tier: r.tier,
        evidence: r.evidence,
      }));
  }, [state, now, rankHistory]);
  // "Shown" means seen: half on screen for a second, tab visible, once per tab session. Loading Home
  // is not an impression (src/lib/exposure.ts). Getting-started steps are not recommendations.
  const track = useExposure(state.profile.id, (key) => {
    if (items.some((x) => x.id === key && x.rec)) logEvent(key, 'shown');
  });

  const put = (x: Item, kind: 'snooze' | 'hide') => {
    logEvent(x.id, kind === 'snooze' ? 'snoozed' : 'dismissed');
    // Not now snoozes this instance; Hide retires the intent behind it (a rhythm, an intention).
    const id = kind === 'hide' ? (x.dismissKey ?? x.id) : x.id;
    void command({
      action: 'dismiss',
      payload: {
        id,
        until: kind === 'snooze' ? new Date(now + WEEK).toISOString() : 'never',
      },
    });
    toast({
      text: kind === 'snooze' ? 'Snoozed for a week' : 'Hidden. Grid won’t suggest it again',
      undo: () => command({ action: 'dismiss', payload: { id, until: null } }),
    });
  };

  // A promise you made can be finished right here (Todoist-style), and that counts as acting on it.
  const completable = (x: Item) =>
    x.rec && (x.kind === 'commitment' || x.kind === 'follow_up')
      ? (x.evidence || [])
          .filter((e) => e.source === 'action')
          .map((e) => e.id)
          .filter((id) => state.action_items.some((a) => a.id === id && !a.done))
      : [];
  const complete = (x: Item, ids: string[]) => {
    const before = history[x.id];
    logEvent(x.id, 'acted');
    ids.forEach((id) => void command({ action: 'action', payload: { id, done: true } }));
    toast({
      text: 'Marked done.',
      // Undo takes back the event too, so the ranker's history doesn't record an action that
      // didn't stick.
      undo: () => {
        restoreHistory(x.id, before);
        ids.forEach((id) => void command({ action: 'action', payload: { id, done: false } }));
      },
    });
  };
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  // Bumps every time the slide changes so the progress fill restarts from zero.
  const [tick, setTick] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || reduce || items.length < 2) return;
    const t = setInterval(() => {
      setI((n) => (n + 1) % items.length);
      setTick((k) => k + 1);
    }, EVERY);
    return () => clearInterval(t);
  }, [paused, reduce, items.length]);
  const go = (n: number) => {
    setI((n + items.length) % items.length);
    setTick((k) => k + 1);
  };
  const s = items[Math.min(i, Math.max(0, items.length - 1))];
  const done = s ? completable(s) : [];
  const t = s ? timing(s, now) : null;
  // Grid Insights: V2's blue card, with V3's recommendations. Eyebrow, title, one line of context,
  // then the footer: who it's about on the left, actions on the right with the primary last.
  return (
    <section
      aria-labelledby="insights-title"
      aria-roledescription="carousel"
      data-tour="insights"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setPaused(false)}
      className="relative flex h-[380px] flex-col overflow-hidden rounded-card bg-brand p-5 text-brand-fg shadow-[0_18px_40px_-20px_var(--brand)]"
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id="insights-title"
          className="flex items-center gap-2 text-body font-semibold text-white"
        >
          <AskGridMark size={15} className="text-white" /> Grid Insights
        </h2>
      </div>
      {!s ? (
        <div className="mt-auto">
          <h3 className="text-section font-semibold text-white">Nothing needs you right now</h3>
          <p className="mt-1 max-w-[52ch] text-ui text-white/80">
            Grid speaks up when a conversation, note or promise gives it a reason.
          </p>
          <div className="mt-5 flex justify-end">
            <Link
              href="/app/chats/new"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-ui font-semibold text-brand"
            >
              Plan a chat <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.article
            key={s.id}
            ref={s.rec ? track(s.id) : undefined}
            data-rec={s.rec ? s.id : undefined}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -6, transition: { duration: 0.15 } }}
            transition={{ duration: 0.35, ease: EASE_OUT }}
            className="mt-6 flex flex-1 flex-col"
            aria-live="polite"
          >
            {/* V1's three slots: eyebrow, a big visual, then the title. */}
            <p className="truncate text-small font-semibold uppercase tracking-wide text-white/90">
              {s.label}
              {t && !statOf(s, now) && <span className="text-white/75">{` · ${t.text}`}</span>}
            </p>
            <div className="mt-3 flex h-[88px] items-center text-white">
              <Visual s={s} now={now} reduce={!!reduce} />
            </div>
            <h3 className="mt-3 line-clamp-2 min-h-[48px] text-title font-semibold leading-snug text-white">
              {s.title}
            </h3>
            {/* Footer, as in V2: who it's about on the left; actions on the right, primary last. */}
            <div className="mt-auto flex items-center justify-between gap-3 pt-3">
              <Link
                href={s.action.href}
                onClick={() => s.rec && logEvent(s.id, 'opened')}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-ui font-semibold text-brand transition-colors hover:bg-accent-soft"
              >
                {s.action.label} <ArrowRight size={14} aria-hidden="true" />
              </Link>
              {s.rec && (
                <div className="relative">
                  <MoreMenu
                    onSnooze={() => put(s, 'snooze')}
                    onHide={() => put(s, 'hide')}
                    onDone={done.length ? () => complete(s, done) : undefined}
                  />
                </div>
              )}
            </div>
          </motion.article>
        </AnimatePresence>
      )}
      {items.length > 1 && (
        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            aria-label="Previous insight"
            onClick={() => go(i - 1)}
            className="rounded-full p-1 text-white/70 hover:bg-white/15 hover:text-white"
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <div className="flex flex-1 gap-1.5" role="tablist" aria-label="Insights">
            {items.map((x, n) => (
              <button
                key={x.id}
                type="button"
                role="tab"
                aria-selected={n === i}
                aria-label={`${n + 1} of ${items.length}: ${x.title}`}
                onClick={() => go(n)}
                className="relative h-6 flex-1 before:absolute before:inset-x-0 before:top-1/2 before:h-1 before:-translate-y-1/2 before:rounded-full before:bg-white/30"
              >
                {n === i && (
                  <span
                    key={`${x.id}-${tick}`}
                    className="absolute left-0 top-1/2 block h-1 -translate-y-1/2 rounded-full bg-white"
                    style={{
                      animation: reduce ? 'none' : `insight-fill ${EVERY}ms linear forwards`,
                      animationPlayState: paused ? 'paused' : 'running',
                      width: reduce ? '100%' : undefined,
                    }}
                  />
                )}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label="Next insight"
            onClick={() => go(i + 1)}
            className="rounded-full p-1 text-white/70 hover:bg-white/15 hover:text-white"
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}

/** Secondary actions in one menu, so the card has a single visible primary. */
function MoreMenu({
  onSnooze,
  onHide,
  onDone,
}: {
  onSnooze: () => void;
  onHide: () => void;
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', off);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', off);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  const item =
    'flex w-full items-center gap-2 rounded-[var(--radius-control)] px-3 py-2 text-left text-ui text-fg hover:bg-surface-2';
  const pick = (f: () => void) => () => {
    setOpen(false);
    f();
  };
  return (
    // Positioned against the actions row, so the menu lines up with the card edge on phones.
    <div ref={box}>
      <button
        type="button"
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="grid h-10 w-10 place-items-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
      >
        <MoreHorizontal size={16} aria-hidden="true" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute bottom-full right-0 z-20 mb-2 w-52 rounded-card border border-line bg-surface p-1 shadow-float"
        >
          {onDone && (
            <button type="button" role="menuitem" className={item} onClick={pick(onDone)}>
              <Check size={14} aria-hidden="true" /> Mark done
            </button>
          )}
          <button type="button" role="menuitem" className={item} onClick={pick(onSnooze)}>
            <Clock size={14} aria-hidden="true" /> Not now (a week)
          </button>
          <button type="button" role="menuitem" className={item} onClick={pick(onHide)}>
            <EyeOff size={14} aria-hidden="true" /> Don’t suggest this again
          </button>
        </div>
      )}
    </div>
  );
}
/** The V2 name for the same card. */
export const InsightCarousel = NextUp;

type Timing = { text: string; tone: 'late' | 'soon' | 'calm' };
/**
 * When, in a few words, from the recommendation's own deadline. Only a promise can be overdue; a
 * past chat to reflect on is just "5 days ago".
 */
function timing(x: Item, now: number): Timing | null {
  if (!x.deadline) {
    // No date of its own: say how soon the recommender thinks it matters.
    if (x.tier === 1) return { text: 'Today', tone: 'soon' };
    if (x.tier === 2) return { text: 'Next 2 days', tone: 'soon' };
    return x.rec ? { text: 'When you can', tone: 'calm' } : null;
  }
  const DAY = 86400000;
  const promise = x.kind === 'commitment' || x.kind === 'follow_up';
  if (x.deadline < now) {
    const n = Math.max(1, Math.round((now - x.deadline) / DAY));
    return promise
      ? { text: n === 1 ? '1 day overdue' : `${n} days overdue`, tone: 'late' }
      : { text: n === 1 ? 'Yesterday' : `${n} days ago`, tone: 'calm' };
  }
  const d = Math.round((x.deadline - now) / DAY);
  if (d === 0) return { text: 'Today', tone: 'soon' };
  if (d === 1) return { text: 'Tomorrow', tone: 'soon' };
  return { text: `In ${d} days`, tone: d <= 2 ? 'soon' : 'calm' };
}

/** The big number for a slide, when its timing has one: "4 days overdue", "2 days to go". */
function statOf(x: Item, now: number): { big: string; small: string } | null {
  if (!x.deadline) return null;
  const DAY = 86400000;
  const promise = x.kind === 'commitment' || x.kind === 'follow_up';
  if (x.deadline < now) {
    if (!promise) return null;
    const n = Math.max(1, Math.round((now - x.deadline) / DAY));
    return { big: String(n), small: n === 1 ? 'day overdue' : 'days overdue' };
  }
  const d = Math.round((x.deadline - now) / DAY);
  if (d <= 0) return { big: 'Today', small: '' };
  return { big: String(d), small: d === 1 ? 'day to go' : 'days to go' };
}

/** The slide's picture: getting-started steps, a big number, the people it's about, or a rising line. */
function Visual({ s, now, reduce }: { s: Item; now: number; reduce: boolean }) {
  if (s.step !== undefined) return <StepDots step={s.step} onBrand />;
  const stat = statOf(s, now);
  const faces = s.people?.length ? <Faces names={s.people.slice(0, 3)} size={52} /> : null;
  if (stat)
    return (
      <div className="flex w-full items-end justify-between gap-4">
        <p className="flex items-baseline gap-2">
          <span className="display-num text-display leading-none text-white">{stat.big}</span>
          {stat.small && (
            <span className="text-body font-semibold text-white/85">{stat.small}</span>
          )}
        </p>
        {faces ? <span className="pb-1">{faces}</span> : <RiseArrow reduce={reduce} />}
      </div>
    );
  return faces || <RiseArrow reduce={reduce} />;
}

/** V1's single bold curve sweeping up and to the right, drawn on when the slide appears. */
function RiseArrow({ reduce }: { reduce: boolean }) {
  return (
    <svg
      viewBox="0 0 140 64"
      className="block h-[56px] w-[150px] shrink-0 opacity-90"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <motion.path
        d="M4 60 C 50 58, 86 48, 122 14"
        strokeWidth={5}
        initial={reduce ? false : { pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.9, ease: EASE_OUT }}
      />
      <motion.path
        d="M108 10 L 126 10 L 122 27"
        strokeWidth={5}
        fill="currentColor"
        initial={reduce ? false : { opacity: 0, scale: 0.6 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3, delay: 0.75, ease: EASE_OUT }}
        style={{ transformOrigin: '122px 14px' }}
      />
    </svg>
  );
}

/** Three steps for getting started: done, current, upcoming. */
function StepDots({ step, onBrand = false }: { step: number; onBrand?: boolean }) {
  return (
    <ol className="mt-3 flex flex-wrap items-center gap-2 text-small" aria-label="Getting started">
      {['Add a person', 'Plan a chat', 'Rehearse'].map((label, k) => (
        <li key={label} className="flex items-center gap-2">
          <span
            className={cn(
              'flex h-6 w-6 items-center justify-center rounded-full text-caption font-bold',
              onBrand
                ? k < step
                  ? 'bg-white text-brand'
                  : k === step
                    ? 'bg-white/90 text-brand ring-4 ring-white/30'
                    : 'bg-white/20 text-white/80'
                : k < step
                  ? 'bg-accent text-accent-fg'
                  : k === step
                    ? 'bg-accent-soft text-accent ring-2 ring-accent'
                    : 'bg-surface-2 text-muted',
            )}
            aria-hidden="true"
          >
            {k < step ? '✓' : k + 1}
          </span>
          <span
            className={cn(
              onBrand
                ? k === step
                  ? 'font-semibold text-white'
                  : 'text-white/75'
                : k === step
                  ? 'font-semibold text-fg'
                  : 'text-muted',
            )}
          >
            {label}
            {k < step && <span className="sr-only"> (done)</span>}
            {k === step && <span className="sr-only"> (current)</span>}
          </span>
          {k < 2 && (
            <span
              className={cn('h-px w-4', onBrand ? 'bg-white/40' : 'bg-line-strong')}
              aria-hidden="true"
            />
          )}
        </li>
      ))}
    </ol>
  );
}

/** What the user did with each recommendation, kept in this browser so the ranker can avoid repeats.
   (Supabase event logging replaces this for real accounts.) */
function useRecHistory(profileId: string) {
  const key = recHistoryKey(profileId);
  const [history, setHistory] = useState<RecHistory>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || '{}') as RecHistory;
    } catch {
      return {};
    }
  });
  const log = (id: string, event: RecEvent) => {
    // Snooze and dismiss are kept on the profile; history only tracks exposure and response.
    if (event === 'snoozed' || event === 'dismissed') return;
    setHistory((h) => {
      const next = recordEvent(h, id, event);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* History is a convenience; ranking still works without it. */
      }
      return next;
    });
  };
  /** Put one entry back as it was (used by Undo). */
  const restore = (id: string, entry: RecHistory[string] | undefined) =>
    setHistory((h) => {
      const next = { ...h };
      if (entry) next[id] = entry;
      else delete next[id];
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* History is a convenience. */
      }
      return next;
    });
  return [history, log, restore] as const;
}
