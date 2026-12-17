'use client';
/* V1's Grid Insights card, kept pixel-for-pixel (sizes included), fed by V3's records. */
/* eslint-disable no-restricted-syntax */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useWorkspace } from './workspace';
import { AskGridMark } from './ask-grid';
import { Face, Faces, Icon } from './ui/kit';
import { challengeDone, introIdeas, reconnects, weeklyChallenges } from '@/lib/circle';
import { isDismissed } from '@/lib/insights';
import { dueOf } from '@/lib/recommend';
import { cn, EASE_OUT, firstName } from '@/lib/utils';

type Slide = {
  id: string;
  eyebrow: string;
  stat?: string;
  title: string;
  body: string;
  action: { label: string; href: string };
  people?: string[];
  visual?: ReactNode;
};

const EVERY = 4000;

/** One blue card that cycles through what Grid noticed: your follow-up rate, this week's goal, a connection worth making. */
export function InsightCarousel() {
  const { state } = useWorkspace();
  const reduce = useReducedMotion();
  const [now] = useState(() => Date.now());
  const slides = useMemo<Slide[]>(() => {
    const out: Slide[] = [];
    // Getting started: until you have a person, a planned chat and a prep, Insights are the three
    // next actions from your onboarding, one at a time. These are the same steps the walk-through
    // points at, so the card is the guide.
    const firstPerson = state.people[0];
    const firstChat = state.chats.find((c) => c.status !== 'debriefed') || state.chats[0];
    const prepped = state.chats.some((c) => !!c.prep_json);
    if (!firstPerson || !firstChat || !prepped) {
      const first = firstName(state.profile.name || 'you');
      if (!firstPerson)
        out.push({
          id: 'start-person',
          eyebrow: 'Your next action · 1 of 3',
          title: `Add your first connection, ${first}`,
          body: 'Someone you talk to about work. One is enough to begin.',
          action: { label: 'Add a person', href: '/app/connect?add=1' },
          visual: <StepDots step={0} />,
        });
      else if (!firstChat)
        out.push({
          id: 'start-chat',
          eyebrow: 'Your next action · 2 of 3',
          title: `Plan a chat with ${firstName(firstPerson.name)}`,
          body: 'Pick one thing you want to learn from them. Grid builds the prep.',
          action: {
            label: `Plan a chat with ${firstName(firstPerson.name)}`,
            href: `/app/chats/new?mode=prep&person=${firstPerson.id}`,
          },
          people: [firstPerson.name],
          visual: <StepDots step={1} />,
        });
      else
        out.push({
          id: 'start-prep',
          eyebrow: 'Your next action · 3 of 3',
          title: `Ask Grid to help you prep for ${firstName(firstPerson.name)}`,
          body: 'Grid turns your goal and notes into an opener, questions and a clear ask.',
          action: { label: 'Open the chat', href: `/app/chats/${firstChat.id}` },
          people: [firstPerson.name],
          visual: <StepDots step={2} />,
        });
      return out;
    }
    // V3: the oldest promise you made that is past due, with its chat's follow-up as the action.
    const late = state.action_items
      .filter((a) => a.owner === 'me' && !a.done)
      .map((a) => {
        const c = state.chats.find((x) => x.id === a.chat_id);
        const said = new Date(c?.debriefed_at || c?.created_at || now).getTime();
        return { a, at: dueOf(a, said, state.profile.timezone)?.at };
      })
      .filter(
        (x): x is { a: (typeof state.action_items)[number]; at: number } => !!x.at && x.at < now,
      )
      .sort((x, y) => x.at - y.at)[0];
    if (late) {
      const p = state.people.find((x) => x.id === late.a.person_id);
      const days = Math.max(1, Math.round((now - late.at) / 86400000));
      out.push({
        id: 'promise',
        eyebrow: 'You said you’d',
        title: late.a.text,
        body: '',
        action: {
          label: 'Write your follow-up',
          href: `/app/chats/${late.a.chat_id}?tab=follow-up`,
        },
        visual: (
          <div className="flex w-full items-center gap-4">
            {p && <Face name={p.name} size={56} />}
            <div className="flex-1">
              <div className="h-2 overflow-hidden rounded-full bg-white/20">
                <motion.span
                  className="block h-full rounded-full bg-white/80"
                  initial={{ width: '20%' }}
                  animate={{ width: `${Math.min(100, 50 + days * 8)}%` }}
                  transition={{ duration: 1.1, ease: EASE_OUT, delay: 0.2 }}
                />
              </div>
              <p className="mt-1.5 text-[11.5px] text-white/80">
                {days === 1 ? '1 day' : `${days} days`} past the day you named
              </p>
            </div>
          </div>
        ),
      });
    }
    const done = state.chats.filter((c) => c.status === 'debriefed');
    const rate = done.length
      ? Math.round((done.filter((c) => c.follow_up_sent).length / done.length) * 100)
      : null;
    if (rate !== null)
      out.push({
        id: 'rate',
        eyebrow: 'Follow-up rate',
        stat: `${rate}%`,
        title: 'of conversations followed up within a week',
        body: '',
        action: { label: 'See follow-ups', href: '/app/engage' },
        visual: <RiseArrow reduce={!!reduce} />,
      });
    const challenge = weeklyChallenges(state.profile.prefs, now).find(
      (c) => !challengeDone(c.id, state, now),
    );
    if (challenge)
      out.push({
        id: 'goal',
        eyebrow: 'This week',
        title: challenge.title,
        body: '',
        action: { label: 'Start this one', href: '/app?compose=check_in' },
        visual: (
          <div className="flex w-full items-center gap-4">
            <span className="flex h-16 w-16 items-center justify-center rounded-[18px] bg-white/15">
              <Icon name={challenge.icon} size={28} className="text-white" />
            </span>
            <div className="flex-1">
              <div className="flex justify-between text-[11.5px] text-white/80">
                <span>This week</span>
                <span>0 / 3</span>
              </div>
              <div className="mt-1.5 flex gap-1">
                {[0, 1, 2].map((n) => (
                  <span
                    key={n}
                    className={cn(
                      'h-1.5 flex-1 rounded-full',
                      n === 0 ? 'bg-white/60' : 'bg-white/25',
                    )}
                  />
                ))}
              </div>
            </div>
          </div>
        ),
      });
    const unreflected = state.chats.find((c) => c.status === 'debriefed' && !c.reflection);
    if (unreflected) {
      const p = state.people.find((x) => x.id === unreflected.person_id);
      if (p)
        out.push({
          id: 'reflect',
          eyebrow: 'Reflect',
          title: `How did it go with ${firstName(p.name)}?`,
          body: '',
          action: { label: 'Reflect', href: `/app/chats/${unreflected.id}?tab=reflect` },
          visual: (
            <div className="flex items-center gap-4">
              <Face name={p.name} size={56} />
              <div className="flex gap-2">
                {['Tough', 'Okay', 'Great'].map((m, n) => (
                  <span
                    key={m}
                    className={cn(
                      'rounded-full px-3 py-1.5 text-[12.5px] font-semibold',
                      n === 2
                        ? 'bg-white text-[color:var(--insight-ink)]'
                        : 'bg-white/15 text-white',
                    )}
                  >
                    {m}
                  </span>
                ))}
              </div>
            </div>
          ),
        });
    }
    const idea = introIdeas(state, 1)[0];
    if (idea)
      out.push({
        id: 'intro',
        eyebrow: 'A connection worth making',
        title: `Introduce ${firstName(idea.a.name)} and ${firstName(idea.b.name)}`,
        body: '',
        action: {
          label: 'Draft the intro',
          href: `/app?compose=intro&people=${idea.a.id},${idea.b.id}`,
        },
        visual: (
          <div className="flex items-center">
            <Face name={idea.a.name} size={56} />
            <span className="relative mx-1 h-0.5 w-16 bg-white/40">
              <motion.span
                className="absolute inset-y-0 left-0 bg-white"
                initial={{ width: 0 }}
                animate={{ width: '100%' }}
                transition={{ duration: 1.2, ease: EASE_OUT, delay: 0.3 }}
              />
            </span>
            <Face name={idea.b.name} size={56} />
          </div>
        ),
      });
    const drift = reconnects(state, 3, now).find(
      (r) => !isDismissed(state, `drift:${r.person.id}`, now),
    );
    if (drift)
      out.push({
        id: 'drift',
        eyebrow: 'Off Grid',
        title: `${firstName(drift.person.name)} has gone quiet`,
        body: `${drift.overdue} days`,
        action: {
          label: 'Draft a check-in',
          href: `/app/people/${drift.person.id}?compose=check_in`,
        },
        visual: (
          <div className="flex w-full items-center gap-4">
            <Face name={drift.person.name} size={56} />
            <div className="flex-1">
              <div className="h-2 overflow-hidden rounded-full bg-white/20">
                <motion.span
                  className="block h-full rounded-full bg-white/80"
                  initial={{ width: '20%' }}
                  animate={{ width: `${Math.min(100, 40 + drift.overdue)}%` }}
                  transition={{ duration: 1.1, ease: EASE_OUT, delay: 0.2 }}
                />
              </div>
              <p className="mt-1.5 text-[11.5px] text-white/80">Past your usual rhythm</p>
            </div>
          </div>
        ),
      });
    return out;
  }, [state, now, reduce]);
  const [i, setI] = useState(0);
  // Bumps every time the slide changes so the fill animation restarts from zero.
  const [tick, setTick] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || reduce || slides.length < 2) return;
    const t = setInterval(() => {
      setI((n) => (n + 1) % slides.length);
      setTick((t) => t + 1);
    }, EVERY);
    return () => clearInterval(t);
  }, [paused, reduce, slides.length]);
  if (!slides.length) return null;
  const s = slides[Math.min(i, slides.length - 1)];
  const go = (n: number) => {
    setI((n + slides.length) % slides.length);
    setTick((t) => t + 1);
  };
  return (
    <section
      aria-labelledby="insights-title"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      data-tour="insights"
      className="relative flex h-[430px] flex-col overflow-hidden rounded-card p-6 text-brand-fg [background:var(--insight-bg)]"
    >
      <h2
        id="insights-title"
        className="relative flex items-center gap-2 text-[15px] font-semibold text-white"
      >
        <AskGridMark size={15} className="text-white" /> Grid Insights
      </h2>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={s.id}
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -6, transition: { duration: 0.15 } }}
          transition={{ duration: 0.4, ease: EASE_OUT }}
          className="relative mt-5 flex flex-1 flex-col"
          aria-live="polite"
        >
          <p className="text-[12.5px] font-semibold uppercase tracking-wide text-white/90">
            {s.eyebrow}
          </p>
          {/* Every slide fills the same three slots: visual, title, action. */}
          <div className="mt-3 flex h-[88px] items-center text-white [&_svg]:opacity-90">
            {s.stat ? (
              <div className="flex w-full items-end gap-4">
                <p className="display-num text-[52px] leading-none text-white">{s.stat}</p>
                {s.visual && <div className="min-w-0 flex-1 pb-1">{s.visual}</div>}
              </div>
            ) : (
              s.visual
            )}
          </div>
          <h3 className="mt-3 line-clamp-2 min-h-[48px] text-[17px] leading-snug text-white">
            {s.title}
            {s.body && <span className="font-normal text-white/80"> · {s.body}</span>}
          </h3>
          <div className="mt-auto flex items-center justify-between gap-3 pt-3">
            <Link
              href={s.action.href}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-[13.5px] font-semibold text-[color:var(--insight-ink)] transition-colors hover:bg-white/90"
            >
              {s.action.label} <ArrowRight size={14} aria-hidden="true" />
            </Link>
            {s.people?.length ? <Faces names={s.people} size={26} /> : null}
          </div>
        </motion.div>
      </AnimatePresence>
      {slides.length > 1 && (
        <div className="relative mt-4 flex items-center gap-3">
          <button
            type="button"
            aria-label="Previous insight"
            onClick={() => go(i - 1)}
            className="rounded-full p-1 text-white/70 hover:bg-white/15 hover:text-white"
          >
            <ChevronLeft size={16} />
          </button>
          <div className="flex flex-1 gap-1.5" role="tablist" aria-label="Insights">
            {slides.map((x, n) => (
              <button
                key={x.id}
                type="button"
                role="tab"
                aria-selected={n === i}
                aria-label={x.eyebrow}
                onClick={() => go(n)}
                className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/30"
              >
                {n === i && (
                  <span
                    key={`${x.id}-${tick}`}
                    className="block h-full rounded-full bg-white"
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
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </section>
  );
}

/** A single bold curve sweeping up and to the right, drawn on when the slide appears. */
function RiseArrow({ reduce }: { reduce: boolean }) {
  return (
    <svg
      viewBox="0 0 140 64"
      className="block h-[56px] w-full"
      role="img"
      aria-label="Trending upward"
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

/** Three dots for the getting-started steps: done, current, upcoming. */
function StepDots({ step }: { step: number }) {
  return (
    <div className="flex items-center gap-2" aria-hidden="true">
      {['Add a person', 'Plan a chat', 'Prep with Grid'].map((label, k) => (
        <div key={label} className="flex items-center gap-2">
          <span
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-full text-[13px] font-bold',
              k < step
                ? 'bg-white text-[color:var(--insight-ink)]'
                : k === step
                  ? 'bg-white/90 text-[color:var(--insight-ink)] ring-4 ring-white/30'
                  : 'bg-white/20 text-white/80',
            )}
          >
            {k < step ? '✓' : k + 1}
          </span>
          {k < 2 && <span className={cn('h-px w-6', k < step ? 'bg-white' : 'bg-white/30')} />}
        </div>
      ))}
    </div>
  );
}
