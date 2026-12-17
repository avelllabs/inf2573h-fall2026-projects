'use client';
import { MapPeek } from './network-map';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowUpRight, CalendarClock, Check, Mic, PenLine } from 'lucide-react';
import { useWorkspace } from './workspace';
import { progressEvidence } from '@/lib/habits';
import { EmptyArt } from './empty-art';
import { Button } from './ui/button';
import { Welcome } from './welcome';
import { Face, Faces, IconTile, Reveal } from './ui/kit';
import { MomentComposer } from './moments';
import { InsightCarousel } from './insight-v1';
import { HomeComposer } from './home-composer';
import { SkillsCard } from './skills-card';
import { card as chatCard } from '@/lib/board';
import { recommendSkills } from '@/lib/learning';
import { feed, introIdeas, latestFocus, MOMENT_KINDS, reconnects } from '@/lib/circle';
import { isDismissed } from '@/lib/insights';
import { recommend } from '@/lib/recommend';
import { calendarDays, cn, firstName } from '@/lib/utils';
import { openSteps } from '@/lib/next-steps';
import type { MomentKind, Workspace } from '@/lib/types';

type Prefill = {
  kind?: MomentKind;
  person_ids?: string[];
  note?: string;
  title?: string;
  id?: string;
  happened_at?: string;
  capture?: boolean;
};

const DAY = 86400000;

/**
 * Home is a calm daily view. It answers three questions, each once:
 *   1. What needs me? Next up: one focus and at most two more (the recommender's own cap).
 *   2. What's ahead? This week: your chats on a week strip, each with its next step.
 *   3. Anything to jot down? One line that Grid reads into a moment or sends to Capture.
 * Everything else is quiet context: who's gone quiet, what you chose to practise, what just
 * happened. Nothing is listed twice; open counts live in Conversations, history on People.
 */
export function Dashboard() {
  const { state } = useWorkspace();
  const [now] = useState(() => Date.now());
  const [composer, setComposer] = useState<Prefill | null>(null);
  const params = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    // "Capture what stood out" from Next up (G7): open the existing event to add a note.
    const capture = params.get('capture');
    if (capture) {
      const m = (state.moments || []).find((x) => x.id === capture);
      queueMicrotask(() => {
        if (m)
          setComposer({
            id: m.id,
            kind: m.kind,
            person_ids: m.person_ids,
            title: m.title,
            note: m.note,
            happened_at: m.happened_at,
            capture: true,
          });
        router.replace('/app');
      });
      return;
    }
    const compose = params.get('compose');
    if (!compose) return;
    const people = (params.get('people') || '').split(',').filter(Boolean);
    queueMicrotask(() => {
      const idea =
        compose === 'intro' && people.length === 2
          ? introIdeas(state, 20).find((i) => people.includes(i.a.id) && people.includes(i.b.id))
          : undefined;
      setComposer(
        compose === 'intro' ||
          compose === 'check_in' ||
          compose === 'win' ||
          compose === 'event' ||
          compose === 'help'
          ? { kind: compose, person_ids: people, note: idea?.reason }
          : {},
      );
      router.replace('/app');
    });
  }, [params, router, state]);

  const day = useMemo(
    () =>
      new Intl.DateTimeFormat('en', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        timeZone: state.profile.timezone,
      }).format(new Date(now)),
    [now, state.profile.timezone],
  );
  const status = useMemo(() => statusLine(state, now), [state, now]);
  if (!state.profile.onboarded) return <Welcome />;
  const first = firstName(state.profile.name);

  return (
    <>
      <header className="mb-4">
        <p className="rise text-ui text-muted">{day}</p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="rise text-page-lg leading-[1.05] tracking-[-0.03em] md:text-display">
              {greeting(now, state.profile.timezone)}
              {first ? `, ${first}` : ''}
            </h1>
            <p className="rise mt-2 max-w-[60ch] text-title text-muted [animation-delay:60ms]">
              {status}
            </p>
          </div>
        </div>
      </header>

      {/* Two columns: what you do (log or ask, then what happened) on the left; what Grid
          suggests and your week on the right. Below lg they dissolve into priority order. */}
      <div className="grid grid-cols-1 gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Left: ask, your week, practice, then what happened. */}
        <div className="flex min-w-0 flex-col gap-10 max-lg:contents">
          <div className="max-lg:order-2">
            <HomeComposer
              actions={[
                { label: 'Plan a chat', icon: CalendarClock, href: '/app/chats/new' },
                { label: 'Log a moment', icon: PenLine, onClick: () => setComposer({}) },
              ]}
            />
          </div>
          <Reveal as="section" aria-labelledby="skills-title" className="max-lg:order-3">
            <SkillsCard footer={<PracticeNext />} />
          </Reveal>
          <MyActions />
          <Reveal as="section" aria-labelledby="week-title" delay={0.05} className="max-lg:order-3">
            <ThisWeek now={now} />
          </Reveal>
          <Reveal
            as="section"
            aria-labelledby="recent-title"
            delay={0.15}
            className="max-lg:order-6"
          >
            <Recently />
          </Reveal>
        </div>
        {/* Like V1: Grid's insight and your people stay in view while the left scrolls. */}
        <aside className="flex min-w-0 flex-col gap-10 max-lg:contents lg:sticky lg:top-6 lg:self-start">
          <Reveal className="max-lg:order-1">
            <InsightCarousel />
          </Reveal>
          <Reveal
            as="section"
            aria-labelledby="people-title"
            delay={0.1}
            className="max-lg:order-4"
            data-tour="map"
          >
            <PeopleNow now={now} />
          </Reveal>
        </aside>
      </div>
      <MomentComposer
        open={!!composer}
        onClose={() => setComposer(null)}
        initial={composer || undefined}
      />
    </>
  );
}

/* ------------------------------------------------------------------ header copy */

function greeting(now: number, timeZone?: string) {
  const h = Number(
    new Intl.DateTimeFormat('en', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(
      new Date(now),
    ),
  );
  return h < 5
    ? 'Good evening'
    : h < 12
      ? 'Good morning'
      : h < 18
        ? 'Good afternoon'
        : 'Good evening';
}

const relDay = (iso: string, now: number) => {
  const d = calendarDays(iso, now);
  return d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`;
};

/** One upbeat sentence about the day, from records only: the next chat, then what's left to close. */
export function statusLine(w: Workspace, now: number) {
  const parts: string[] = [];
  const next = w.chats
    .filter(
      (c) =>
        c.status !== 'debriefed' &&
        c.scheduled_at &&
        new Date(c.scheduled_at).getTime() > now - 2 * 3600000,
    )
    .sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!))[0];
  const who = next && w.people.find((p) => p.id === next.person_id);
  if (next && who)
    parts.push(`you’re meeting ${firstName(who.name)} ${relDay(next.scheduled_at!, now)}`);
  // Promises past their deadline, as the recommender dates them (from "this week", "by Friday").
  const overdue = recommend(w, { now, limit: 20 }).shown.filter(
    (r) => (r.kind === 'commitment' || r.kind === 'follow_up') && r.deadline && r.deadline < now,
  ).length;
  if (overdue)
    parts.push(
      overdue === 1
        ? 'one quick follow-up will close the loop'
        : `${overdue} quick follow-ups will close the loop`,
    );
  if (!next || !who) {
    const thanks = w.chats.filter((c) => c.status === 'debriefed' && !c.follow_up_sent).length;
    if (thanks)
      parts.push(
        thanks === 1 ? 'a thank-you is ready to go' : `${thanks} thank-yous are ready to go`,
      );
  }
  if (!parts.length) return 'A clear day. A nice moment to check in with someone.';
  const s = parts.join(', and ');
  return `${s[0].toUpperCase()}${s.slice(1)}.`;
}

/* ------------------------------------------------------------------ quick capture */

/* ------------------------------------------------------------------ this week */

/** Your chats on a week strip, each with the step it's at and the one thing to do next. */
function ThisWeek({ now }: { now: number }) {
  const { state } = useWorkspace();
  const tz = state.profile.timezone;
  const name = (id: string) => state.people.find((p) => p.id === id)?.name || 'Someone';
  const chats = state.chats
    .filter((c) => c.status !== 'debriefed')
    // The week only: chats in the next seven days, and planned chats with no date yet.
    .filter((c) => {
      if (!c.scheduled_at) return true;
      const t = new Date(c.scheduled_at).getTime();
      return t >= now - 2 * 3600000 && t < now + 7 * DAY;
    })
    .sort((a, b) => (a.scheduled_at || '9').localeCompare(b.scheduled_at || '9'))
    .slice(0, 5);
  const fmt = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en', { ...o, timeZone: tz });
  return (
    <>
      <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
        <h2 id="week-title" className="text-section">
          This week
        </h2>
        <Link
          className="inline-flex items-center gap-1 text-small font-semibold text-muted hover:text-fg"
          href="/app/engage"
        >
          Conversations <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      </div>
      <div className="@container card overflow-hidden">
        {chats.length ? (
          // An agenda: each chat led by its day, then who and why, then where it stands.
          <ul className="flex flex-col gap-1 p-3">
            {chats.map((c) => {
              const steps = chatCard(state, c, now).steps;
              const planned = steps[0]?.done;
              const rehearsed = steps[1]?.done;
              const person = state.people.find((p) => p.id === c.person_id);
              const at = c.scheduled_at ? new Date(c.scheduled_at) : null;
              const soon = !!at && at.getTime() - now < 2 * DAY;
              const status = rehearsed
                ? { label: 'Rehearsed', cls: 'bg-success/10 text-success', Icon: Check }
                : planned
                  ? {
                      label: 'Plan ready',
                      cls: 'bg-accent-soft text-accent-strong dark:text-accent',
                      Icon: Check,
                    }
                  : { label: 'Needs a plan', cls: 'bg-warn-soft text-warn', Icon: PenLine };
              return (
                <li key={c.id}>
                  <Link
                    href={`/app/chats/${c.id}`}
                    className="group flex items-center gap-4 rounded-xl px-3 py-3 transition-colors hover:bg-surface-2/70"
                  >
                    <span
                      className={cn(
                        'grid h-14 w-12 shrink-0 place-items-center content-center rounded-xl text-center',
                        soon ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg',
                      )}
                    >
                      <span
                        className={cn(
                          'text-caption font-semibold uppercase tracking-wide',
                          soon ? 'text-accent-fg/80' : 'text-muted',
                        )}
                      >
                        {at ? fmt({ weekday: 'short' }).format(at) : '—'}
                      </span>
                      <span className="text-title font-semibold leading-none tabular-nums">
                        {at ? fmt({ day: 'numeric' }).format(at) : '?'}
                      </span>
                    </span>
                    <Face name={name(c.person_id)} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="truncate text-ui font-semibold">{name(c.person_id)}</span>
                        <span className="hidden truncate text-small text-faint @min-[520px]:inline">
                          {[person?.role, person?.company].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-small text-muted">
                        {c.goal || 'Coffee chat'}
                      </span>
                    </span>
                    <span className="hidden shrink-0 flex-col items-end gap-1 @min-[480px]:flex">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-caption font-semibold',
                          status.cls,
                        )}
                      >
                        <status.Icon size={12} strokeWidth={2.6} aria-hidden="true" />
                        {status.label}
                      </span>
                      <span className="text-caption text-muted">
                        {c.scheduled_at ? relDay(c.scheduled_at, now) : 'No date yet'}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-6 py-5 text-ui text-muted">
            No chats planned this week.{' '}
            <Link className="font-semibold text-accent" href="/app/chats/new">
              Plan one
            </Link>
          </p>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ people */

/** Who you've been with lately, and how many are due for a check-in. */
function PeopleNow({ now }: { now: number }) {
  const { state } = useWorkspace();
  const quiet = reconnects(state, 3, now).filter(
    (r) => !isDismissed(state, `drift:${r.person.id}`, now),
  );
  const recent = state.people.filter((p) =>
    feed(state, now).some(
      (i) =>
        !i.upcoming &&
        i.people.some((q) => q.id === p.id) &&
        now - new Date(i.date).getTime() < 7 * DAY,
    ),
  );
  return (
    <>
      <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
        <h2 id="people-title" className="text-section">
          Your people
        </h2>
        <Link
          className="inline-flex items-center gap-1 text-small font-semibold text-muted hover:text-fg"
          href="/app/connect?view=map"
        >
          Map <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      </div>
      <div className="card p-5">
        {/* The Map page's picture, small: your circles and people at a glance. */}
        {state.people.length > 0 && (
          <div>
            <MapPeek />
          </div>
        )}
        <div className="mt-3 flex items-center gap-3">
          {recent.length > 0 && <Faces names={recent.map((p) => p.name)} size={28} />}
          <p className="text-small text-muted">
            {recent.length
              ? `${recent.length} ${recent.length === 1 ? 'person' : 'people'} this week, ${state.people.length} in all`
              : `${state.people.length} ${state.people.length === 1 ? 'person' : 'people'}, none seen this week`}
          </p>
        </div>
        {/* Check-ins reach Home through Next up, so they're capped and logged like every other
          suggestion. Here, just how many are due and where to see them. */}
        {quiet.length > 0 && (
          <Link
            href="/app/connect?sort=drifting"
            className="mt-3 flex items-center gap-2.5 rounded-xl bg-surface-2/60 px-3 py-2.5 text-ui transition-colors hover:bg-surface-2 hover:text-accent"
          >
            <Faces names={quiet.map((r) => r.person.name)} size={24} />
            <span className="min-w-0 flex-1">{quiet.length} due for a check-in</span>
            <ArrowUpRight size={14} aria-hidden="true" className="text-faint" />
          </Link>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ practice */

/** What you chose to try next, from your own reflection; otherwise one skill picked for your goals. */
/** The one thing you said you'd try next, with the way to rehearse it. Sits at the foot of Your skills. */
function PracticeNext() {
  const { state } = useWorkspace();
  const focus = latestFocus(state);
  // A note a later reflection already shows you did is progress, not something left to practise.
  const proven = new Set(
    progressEvidence(state)
      .proofs.filter((p) => focus && p.from.date >= focus.date)
      .map((p) => p.tried),
  );
  const item = focus?.items.find((t) => !proven.has(t));
  const skill = item ? null : recommendSkills(state.profile, 1)[0];
  return (
    <div className="flex flex-col gap-4 rounded-xl bg-surface-2/60 p-4 @min-[560px]:flex-row @min-[560px]:items-center">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
        <Mic size={20} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-small text-muted">
          {item ? 'Next time, you said you’d try' : skill ? 'A skill for your goals' : 'Start here'}
        </p>
        <p className="mt-0.5 text-title font-semibold leading-snug tracking-tight">
          {item
            ? `“${item}”`
            : skill
              ? skill.skill.title
              : 'Rehearse a first minute, out loud or typed.'}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        <Button
          size="sm"
          variant="secondary"
          className="border-line hover:border-line-strong"
          asChild
        >
          <Link href="/app/learn">Rehearse · 5 min</Link>
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ my actions */

/** Next steps you added from a practice debrief. Tick one off when it's done. */
function MyActions() {
  const { state, command } = useWorkspace();
  const steps = openSteps(state.profile.plan);
  if (!steps.length) return null;
  const toggle = (id: string) => {
    const p = state.profile;
    void command({
      action: 'profile',
      payload: {
        name: p.name,
        background: p.background,
        goal: p.goal,
        timezone: p.timezone,
        onboarded: p.onboarded,
        plan: (p.plan || []).map((x) => (x.id === id ? { ...x, done: !x.done } : x)),
      },
    });
  };
  const left = steps.filter((x) => !x.done).length;
  return (
    <section aria-labelledby="actions-title" className="max-lg:order-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="actions-title" className="text-section">
          My actions
        </h2>
        <span className="text-ui text-muted">{left ? `${left} to do` : 'All done'}</span>
      </div>
      <ul className="mt-3 flex flex-col gap-1.5">
        {steps.map((x) => (
          <li key={x.id}>
            <label
              className={cn(
                'flex min-h-12 cursor-pointer items-start gap-3 rounded-field border border-line px-3.5 py-2.5 transition-opacity',
                x.done && 'opacity-60',
              )}
            >
              <input
                type="checkbox"
                className="mt-1 h-4.5 w-4.5 accent-accent"
                checked={!!x.done}
                onChange={() => toggle(x.id)}
              />
              <span className="min-w-0">
                <span className={cn('block text-body leading-snug', x.done && 'line-through')}>
                  {x.title}
                </span>
                {x.body && <span className="block text-small text-muted">{x.body}</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------------ recently */

/** What just happened, one line each. The full history lives on People and each person's page. */
function Recently() {
  const { state } = useWorkspace();
  const [now] = useState(() => Date.now());
  const items = useMemo(
    () =>
      feed(state, now)
        .filter((i) => !i.upcoming)
        .slice(0, 4),
    [state, now],
  );
  const ago = (iso: string) => {
    const d = Math.floor((now - new Date(iso).getTime()) / DAY);
    return d <= 0
      ? 'Today'
      : d === 1
        ? 'Yesterday'
        : d < 7
          ? `${d} days ago`
          : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(iso));
  };
  return (
    <>
      <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
        <h2 id="recent-title" className="text-section">
          Recently
        </h2>
        <Link
          className="inline-flex items-center gap-1 text-small font-semibold text-muted hover:text-fg"
          href="/app/connect"
        >
          All activity <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      </div>
      <div className="card overflow-hidden">
        {items.length ? (
          <ul className="flex flex-col gap-1 p-3">
            {items.map((i) => {
              const k = MOMENT_KINDS[i.kind];
              return (
                <li key={i.id}>
                  <Link
                    href={i.href}
                    className="flex items-center gap-3.5 rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-2/70"
                  >
                    <IconTile name={k.icon} tint={k.tint} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-ui font-semibold">{i.title}</span>
                      <span className="block truncate text-small text-muted">
                        {k.verb}
                        {i.people.length
                          ? ` with ${i.people.map((p) => firstName(p.name)).join(' and ')}`
                          : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-small tabular-nums text-muted">
                      {ago(i.date)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
            <EmptyArt scene="feed" />
            <div className="min-w-0 flex-1">
              <h3 className="text-title">Nothing recorded yet</h3>
              <p className="mt-1 max-w-md text-ui text-muted">
                Chats, intros and moments you log show up here, with the person they belong to.
              </p>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
