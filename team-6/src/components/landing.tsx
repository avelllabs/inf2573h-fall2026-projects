'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Bell, Check, Link2, Lock, Moon, Sparkles, Star, Sun } from 'lucide-react';
import { Brand } from './brand';
import { Button } from './ui/button';
import { Face, Faces, IconTile } from './ui/kit';
import { AskGridMark } from './ask-grid';
import { useTheme } from './app-shell';
import { cn } from '@/lib/utils';

const ease = [0.16, 1, 0.3, 1] as const;

/**
 * In-page nav: glide to the section instead of jumping. The section then lifts in briefly so your eye
 * lands on it. Falls back to a plain jump when motion is reduced.
 */
function glide(e: React.MouseEvent<HTMLAnchorElement>) {
  const id = e.currentTarget.getAttribute('href')?.slice(1);
  const el = id ? document.getElementById(id) : null;
  if (!el) return;
  e.preventDefault();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const top = el.getBoundingClientRect().top + window.scrollY - 72;
  if (reduce) {
    window.scrollTo(0, top);
  } else {
    window.scrollTo({ top, behavior: 'smooth' });
    el.classList.remove('section-land');
    // Re-trigger the landing animation once the scroll has settled.
    window.setTimeout(() => el.classList.add('section-land'), 350);
    window.setTimeout(() => el.classList.remove('section-land'), 1600);
  }
  history.replaceState(null, '', `#${id}`);
}

export function LandingHeader() {
  const { dark, toggle } = useTheme();
  return (
    <header className="sticky top-0 z-30 bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <div className="flex items-center gap-8">
          <Brand />
          <nav
            aria-label="Sections"
            className="hidden items-center gap-6 pt-0.5 text-[14px] font-medium leading-none text-muted sm:flex"
          >
            <a href="#how" onClick={glide} className="transition-colors hover:text-fg">
              How it works
            </a>
            <a href="#skills" onClick={glide} className="transition-colors hover:text-fg">
              Skills
            </a>
            <a href="#ai" onClick={glide} className="transition-colors hover:text-fg">
              AI
            </a>
          </nav>
        </div>
        <nav aria-label="Account" className="flex items-center gap-4 text-[14px] font-medium">
          <Link
            href="/login"
            className="hidden font-semibold text-fg transition-colors hover:text-accent sm:inline"
          >
            Log in
          </Link>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={toggle}
          >
            {dark ? <Sun size={16} strokeWidth={1.75} /> : <Moon size={16} strokeWidth={1.75} />}
          </Button>
          <Button size="sm" asChild>
            <Link href="/login?mode=signup">Create an account</Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}

/* A still of the home feed. Static, flat, and the same component language as the product. */
function Preview() {
  const reduce = useReducedMotion();
  const rows = [
    {
      names: ['Maya Patel', 'Jordan Lee'],
      meta: 'Introduction · connected',
      text: 'Both wanted better design-PM rituals. They met the following week.',
      icon: 'Link',
      tint: 'pink' as const,
    },
    {
      names: ['Nina Okafor'],
      meta: 'Milestone · 3 weeks ago',
      text: 'Promoted to senior analyst. Congratulations sent.',
      icon: 'PartyPopper',
      tint: 'yellow' as const,
    },
    {
      names: ['Sam Kim'],
      meta: 'Conversation · Oct 10',
      text: 'Portfolio feedback. Next time: agree on a next step.',
      icon: 'Coffee',
      tint: 'teal' as const,
    },
  ];
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.15, ease }}
      className="card overflow-hidden"
      aria-label="Preview of the Grid home feed"
    >
      <div className="flex items-center gap-1.5 border-b border-line px-4 py-3" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-2.5 w-2.5 rounded-full bg-line-strong" />
        ))}
        <span className="ml-3 text-[12px] text-faint">Home</span>
      </div>
      <div className="grid gap-0 md:grid-cols-[1fr_220px] lg:grid-cols-1">
        <ul className="divide-y divide-line">
          {rows.map((r, i) => (
            <motion.li
              key={r.text}
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.45 + i * 0.12, ease }}
              className="flex items-start gap-4 px-5 py-4"
            >
              <IconTile name={r.icon} tint={r.tint} size="sm" className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] text-muted">
                  <span className="font-semibold text-fg">
                    {r.names.map((n) => n.split(' ')[0]).join(' & ')}
                  </span>{' '}
                  · {r.meta}
                </p>
                <p className="mt-0.5 text-[14px]">{r.text}</p>
              </div>
              <Faces names={r.names} size={26} />
            </motion.li>
          ))}
        </ul>
        <aside className="border-t border-line px-5 py-4 md:border-l md:border-t-0 lg:grid lg:grid-cols-2 lg:gap-6 lg:border-l-0 lg:border-t">
          <div>
            <p className="text-[12.5px] text-muted">This week</p>
            <ul className="mt-2 flex flex-col gap-2 text-[13.5px]">
              {[
                ['Make one introduction', true],
                ['Record a milestone', true],
                ['Reconnect with someone', false],
              ].map(([t, done]) => (
                <li key={t as string} className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      'h-3.5 w-3.5 rounded-full border-[1.5px]',
                      done ? 'border-accent bg-accent' : 'border-line-strong',
                    )}
                    aria-hidden="true"
                  />
                  <span className={cn(done && 'text-muted line-through')}>{t as string}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-5 lg:mt-0">
            <p className="text-[12.5px] text-muted">Off Grid</p>
            <div className="mt-2 flex items-center gap-2">
              <Face name="Priya Shah" size={24} />
              <span className="text-[13.5px]">Priya · 3 months</span>
            </div>
          </div>
        </aside>
      </div>
    </motion.div>
  );
}

/* Small floating cards around the preview: the reminders Grid surfaces. */
function Floater({
  className,
  delay,
  children,
}: {
  className: string;
  delay: number;
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      aria-hidden="true"
      initial={reduce ? false : { opacity: 0, scale: 0.9, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ delay, type: 'spring', stiffness: 260, damping: 22 }}
      className={cn('absolute z-10 hidden lg:block', className)}
    >
      <div
        className="float flex items-center gap-2.5 rounded-full border border-chip-line bg-chip py-2 pl-2 pr-4 text-[13.5px] font-medium shadow-float"
        style={{ animationDelay: `${delay}s` }}
      >
        {children}
      </div>
    </motion.div>
  );
}

const TICKER = [
  'Maya earned +4 Skills · practice session',
  'Jordan and Hana connected · intro by Alex',
  'Sam captured notes after a career fair chat',
  'Priya debriefed a coffee chat · +3 Skills',
  'Nina recorded a milestone · promoted',
  'Leo kept a promise · sent the case study',
];
/* A looping strip of the things happening on Grid. Pauses on hover. */
export function Marquee() {
  return (
    <div className="border-y border-line bg-surface/60" aria-hidden="true">
      <div className="marquee mx-auto max-w-6xl px-6 py-3">
        <div className="flex gap-3 pr-3">
          {[...TICKER, ...TICKER].map((t, i) => (
            <span
              key={i}
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-chip px-3.5 py-1.5 text-[13px] font-medium ring-1 ring-chip-line"
            >
              <Sparkles size={12} className="text-accent" /> {t}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Hero() {
  const reduce = useReducedMotion();
  const words = ['The', 'connection', 'is', 'just', 'the'];
  return (
    <section className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 pb-24 pt-16 md:pt-24 lg:grid-cols-[1.05fr_1fr] lg:gap-12">
      <div
        className="pointer-events-none absolute -top-24 left-1/2 -z-10 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--accent-soft),transparent)] opacity-70 dark:opacity-40"
        aria-hidden="true"
      />
      <div>
        <h1
          className="text-[44px] leading-[1.02] md:text-[64px] lg:text-[62px] xl:text-[68px]"
          aria-label="The connection is just the beginning."
        >
          {[...words, 'beginning.'].map((w, i) => (
            <motion.span
              key={`${w}-${i}`}
              aria-hidden="true"
              className={cn('inline-block whitespace-pre', w === 'beginning.' && 'text-accent')}
              initial={reduce ? false : { opacity: 0, y: '0.35em', filter: 'blur(8px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.7, delay: i * 0.09, ease }}
            >
              {w}
              {i < words.length ? ' ' : ''}
            </motion.span>
          ))}
        </h1>
        <motion.p
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.4, ease }}
          className="mt-6 max-w-lg text-[17px] leading-relaxed text-muted"
        >
          Grid helps you prepare for, learn from and build on the professional conversations that
          shape your career: plan what to ask, capture what you learned, and follow through.
        </motion.p>
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.55, ease }}
          className="mt-8 flex flex-wrap items-center gap-3"
        >
          <Button size="lg" variant="secondary" asChild>
            <Link href="/login">Log in</Link>
          </Button>
          <Button size="lg" asChild>
            <Link href="/login?mode=signup">Create an account</Link>
          </Button>
        </motion.div>
      </div>
      <motion.div
        className="relative"
        initial={reduce ? false : { opacity: 0, x: 24, rotate: 1.5 }}
        animate={{ opacity: 1, x: 0, rotate: 0 }}
        transition={{ duration: 0.9, delay: 0.2, ease }}
      >
        <Floater className="-right-14 top-1/2" delay={1.35}>
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-fg text-bg">
            <Sparkles size={13} />
          </span>
          +4 Skills · practice session
        </Floater>
        <Floater className="-left-10 -top-6" delay={0.9}>
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Bell size={14} />
          </span>
          Follow up with Sam · Tomorrow
        </Floater>
        <Floater className="-bottom-6 -right-6" delay={1.15}>
          <span
            className="tint-pink flex h-7 w-7 items-center justify-center rounded-full"
            style={{ background: 'var(--tb)', color: 'var(--t)' }}
          >
            <Link2 size={14} />
          </span>
          Maya and Jordan have met
          <Check size={14} className="text-success" />
        </Floater>
        <Preview />
      </motion.div>
    </section>
  );
}

const STEPS = [
  {
    icon: 'UserPlus',
    tint: 'teal' as const,
    title: 'Add people as you meet them',
    copy: 'Name, role, how you met, and what they care about. Grid links them to everyone else you know.',
  },
  {
    icon: 'PartyPopper',
    tint: 'yellow' as const,
    title: 'Record what happens',
    copy: 'Conversations, introductions, and milestones. Grid turns them into a timeline for each relationship.',
  },
  {
    icon: 'Link',
    tint: 'pink' as const,
    title: 'Introduce the right people',
    copy: 'Grid suggests introductions based on what people are looking for. You ask both sides first, then send the note.',
  },
  {
    icon: 'Orbit',
    tint: 'orange' as const,
    title: 'Follow up on time',
    copy: 'Grid shows who you have not spoken to recently and reminds you before a relationship goes quiet.',
  },
];
/* A tiny product still for each step, so the section shows rather than tells. */
function StepVisual({ i }: { i: number }) {
  if (i === 0)
    return (
      <div className="flex items-center gap-3">
        <Face name="Nina Okafor" size={36} />
        <div className="min-w-0">
          <p className="text-[13.5px] font-semibold">Nina Okafor</p>
          <p className="text-[12.5px] text-muted">Analyst · met at DesignOps meetup</p>
        </div>
      </div>
    );
  if (i === 1)
    return (
      <ol className="relative flex flex-col gap-2.5 border-l-2 border-line pl-4 text-[13px]">
        {[
          'Coffee chat · portfolio feedback',
          'Promoted to senior analyst',
          'Shared an article',
        ].map((t, n) => (
          <li key={t} className="relative">
            <span
              className={cn(
                'absolute -left-[22px] top-1 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--card)]',
                n === 0 ? 'bg-accent' : 'bg-line-strong',
              )}
              aria-hidden="true"
            />
            {t}
          </li>
        ))}
      </ol>
    );
  if (i === 2)
    return (
      <div className="flex items-center gap-3">
        <Faces names={['Maya Patel', 'Jordan Lee']} size={34} />
        <span className="rounded-full bg-chip px-3 py-1.5 text-[13px] font-medium ring-1 ring-chip-line">
          Both into design rituals
        </span>
      </div>
    );
  return (
    <div className="flex items-center gap-3">
      <Face name="Priya Shah" size={34} />
      <div className="flex-1">
        <p className="text-[13px] font-medium">Priya · 3 months quiet</p>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-well">
          <motion.span
            className="block h-full rounded-full bg-[#c58a00]"
            initial={{ width: '20%' }}
            whileInView={{ width: '78%' }}
            viewport={{ once: true }}
            transition={{ duration: 1.2, ease }}
          />
        </div>
      </div>
    </div>
  );
}

const inView = (reduce: boolean | null, delay = 0) =>
  reduce
    ? {}
    : {
        initial: { opacity: 0, y: 24 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, margin: '-60px' },
        transition: { duration: 0.7, delay, ease },
      };

export function HowItWorks() {
  const reduce = useReducedMotion();
  return (
    <section id="how" className="border-t border-line">
      <div className="mx-auto max-w-6xl px-6 py-24">
        <motion.div {...inView(reduce)} className="max-w-xl">
          <p className="eyebrow">How it works</p>
          <h2 className="mt-2 text-[34px] md:text-[42px]">Four habits, one place.</h2>
        </motion.div>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <motion.li
              key={s.title}
              {...inView(reduce, i * 0.1)}
              whileHover={reduce ? undefined : { y: -4 }}
              className="card flex flex-col p-6"
            >
              <div className="flex items-center justify-between">
                <IconTile name={s.icon} tint={s.tint} />
                <span className="display-num text-[28px] text-line-strong">0{i + 1}</span>
              </div>
              <h3 className="mt-5 text-[18px]">{s.title}</h3>
              <p className="mb-6 mt-2 text-[14.5px] leading-relaxed text-muted">{s.copy}</p>
              <div className="mt-auto rounded-[16px] border border-chip-line bg-chip p-4">
                <StepVisual i={i} />
              </div>
            </motion.li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const TIER_PREVIEW = [
  { label: 'Starter', at: 0 },
  { label: 'Connector', at: 15 },
  { label: 'Builder', at: 40 },
  { label: 'Mentor', at: 90 },
  { label: 'Luminary', at: 180 },
];

/** Skills: a private record of what you have practised. Not a visibility score. */
export function Skills() {
  const reduce = useReducedMotion();
  return (
    <section id="skills" className="border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-12 px-6 py-24 lg:grid-cols-[1fr_1.1fr] lg:items-center">
        <motion.div {...inView(reduce)}>
          <p className="eyebrow">Skills</p>
          <h2 className="mt-2 text-[34px] md:text-[42px]">
            Every conversation teaches you something.
          </h2>
          <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-muted">
            Practice sessions, debriefs and reflections add up. Skills show what you have practised
            and learned, not how visible you are.
          </p>
          <ul className="mt-6 flex flex-col gap-2.5 text-[15px]">
            {[
              'Grounded insights: Grid reads your own practice feedback and reflections.',
              'Better next conversations: prep picks up what you learned last time.',
              'Yours alone: Skills are private, never a public ranking.',
            ].map((t) => (
              <li key={t} className="flex items-start gap-2.5">
                <span
                  className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent"
                  aria-hidden="true"
                />
                {t}
              </li>
            ))}
          </ul>
        </motion.div>
        <motion.div {...inView(reduce, 0.1)} className="card p-6 md:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="eyebrow">Your Skills</p>
              <p className="display-num mt-1 text-[44px] leading-none">121</p>
              <p className="mt-1 text-[13px] text-muted">From practice, debriefs and reflections</p>
            </div>
            <Faces names={['Maya Patel', 'Jordan Lee', 'Priya Shah', 'Sam Kim']} size={30} />
          </div>
          <SkillsDiagram />
          <ol className="mt-6 flex flex-col gap-1">
            {TIER_PREVIEW.map((t, i) => (
              <li
                key={t.label}
                className={`flex items-center gap-3 rounded-[14px] px-3 py-2.5 text-[14px] ${i <= 3 ? 'bg-accent-soft/60' : 'bg-surface-2'}`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${i <= 3 ? 'bg-accent text-accent-fg' : 'bg-line text-faint'}`}
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <span className="font-semibold">{t.label}</span>
                <span className="text-muted">{t.at} Skills</span>
              </li>
            ))}
          </ol>
        </motion.div>
      </div>
    </section>
  );
}

const PRINCIPLES = [
  {
    icon: 'HeartHandshake',
    tint: 'pink' as const,
    title: 'Reflection is about you.',
    copy: 'Insights look at your own conversations and how you showed up, not at the people you met.',
  },
  {
    icon: 'Send',
    tint: 'blue' as const,
    title: 'You always press send.',
    copy: 'Follow-up drafts start from your own notes. You read, edit and decide; Grid never sends anything.',
  },
  {
    icon: 'Lock',
    tint: 'teal' as const,
    title: 'You choose what Grid knows.',
    copy: 'Grid only sees what you record. No inbox, no calendar, no profiles, unless you add them.',
  },
  {
    icon: 'Sprout',
    tint: 'yellow' as const,
    title: 'Progress that stays.',
    copy: 'Skills are earned for good. A quiet week is just a quiet week.',
  },
];

/* A small animated scene for each principle, so the promise is shown as well as said. */
function PrincipleVisual({ i }: { i: number }) {
  const reduce = useReducedMotion();
  if (i === 0)
    return (
      <div className="flex items-center gap-3">
        <Face name="Sam Kim" size={34} />
        <div className="relative flex-1">
          <motion.div
            aria-hidden="true"
            className="absolute inset-0 flex items-center gap-1 text-[#c58a00]"
            initial={{ opacity: 1 }}
            whileInView={reduce ? undefined : { opacity: 0, scale: 0.8 }}
            viewport={{ once: true }}
            transition={{ delay: 1, duration: 0.5 }}
          >
            {[0, 1, 2, 3, 4].map((n) => (
              <Star key={n} size={14} fill="currentColor" />
            ))}
          </motion.div>
          <motion.p
            className="rounded-[12px] bg-chip px-3 py-1.5 text-[12.5px] ring-1 ring-chip-line"
            initial={{ opacity: 0, y: 6 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: reduce ? 0 : 1.3, duration: 0.5 }}
          >
            Next time: ask about her roadmap first.
          </motion.p>
        </div>
      </div>
    );
  if (i === 1)
    return (
      <div className="flex items-center justify-between gap-3 rounded-[12px] bg-chip px-3 py-2 text-[12.5px] ring-1 ring-chip-line">
        <span className="truncate text-muted">Thanks again for the feedback, Jordan…</span>
        <motion.span
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-fg px-2.5 py-1 text-[11.5px] font-semibold text-bg"
          whileInView={reduce ? undefined : { scale: [1, 0.94, 1] }}
          viewport={{ once: true }}
          transition={{ delay: 1.2, duration: 0.35 }}
        >
          You send <ArrowRight size={11} />
        </motion.span>
      </div>
    );
  if (i === 2)
    return (
      <div className="flex items-center gap-2">
        {['Inbox', 'LinkedIn', 'Calendar'].map((t, n) => (
          <motion.span
            key={t}
            className="inline-flex items-center gap-1.5 rounded-full bg-chip px-2.5 py-1 text-[12px] font-medium ring-1 ring-chip-line"
            initial={{ opacity: 0, x: -6 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.3 + n * 0.15, duration: 0.4 }}
          >
            <Lock size={11} className="text-muted" /> {t}
          </motion.span>
        ))}
      </div>
    );
  const weeks = [3, 4, 2, 0, 3, 5, 4];
  return (
    <div className="flex h-10 items-end gap-1.5">
      {weeks.map((w, n) => (
        <motion.span
          key={n}
          className={cn('flex-1 rounded-[4px]', w ? 'bg-accent' : 'bg-line-strong/60')}
          initial={{ height: 4 }}
          whileInView={{ height: Math.max(4, w * 8) }}
          viewport={{ once: true }}
          transition={{ delay: 0.2 + n * 0.08, duration: 0.5, ease }}
          title={w ? `${w} moments` : 'quiet week'}
        />
      ))}
    </div>
  );
}

export function Principles() {
  const reduce = useReducedMotion();
  return (
    <section className="border-t border-line">
      <div className="mx-auto max-w-6xl px-6 py-24">
        <motion.div {...inView(reduce)} className="max-w-xl">
          <p className="eyebrow">What we believe</p>
          <h2 className="mt-2 text-[34px] md:text-[42px]">Four promises Grid keeps.</h2>
        </motion.div>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2">
          {PRINCIPLES.map((p, i) => (
            <motion.li
              key={p.title}
              {...inView(reduce, i * 0.08)}
              whileHover={reduce ? undefined : { y: -4, rotate: i % 2 ? 0.4 : -0.4 }}
              className="card group flex min-w-0 flex-col gap-5 p-6 md:flex-row md:items-center md:gap-8"
            >
              <div className="min-w-0 flex-1">
                <IconTile name={p.icon} tint={p.tint} />
                <h3 className="mt-4 text-[20px]">{p.title}</h3>
                <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{p.copy}</p>
              </div>
              <div className="min-w-0 overflow-hidden rounded-[16px] bg-surface-2 p-4 md:w-[260px]">
                <PrincipleVisual i={i} />
              </div>
            </motion.li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function FAQ({ items }: { items: string[][] }) {
  const reduce = useReducedMotion();
  return (
    <section id="faq" className="border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-24 md:grid-cols-[1fr_2fr]">
        <h2 className="text-[22px]">Common questions</h2>
        <motion.div {...inView(reduce)} className="max-w-xl divide-y divide-line">
          {items.map(([q, a]) => (
            <details key={q} className="group py-4 first:pt-0">
              <summary className="flex cursor-pointer list-none items-start justify-between gap-6 text-[16px]">
                {q}
                <span
                  className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[15px] text-muted transition-transform group-open:rotate-45"
                  aria-hidden="true"
                >
                  +
                </span>
              </summary>
              <p className="mt-3 max-w-[60ch] text-[14.5px] leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

export function FinalCTA() {
  return (
    <section className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-6 py-16">
        <div>
          <h2 className="text-[26px]">Start with one person</h2>
          <p className="mt-1 text-[15px] text-muted">
            Set up in about a minute. Export your data at any time.
          </p>
        </div>
        <Button size="lg" asChild>
          <Link href="/login?mode=signup">Create an account</Link>
        </Button>
      </div>
    </section>
  );
}

export function LandingFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-[13px] text-muted">
        <Brand className="text-[14px]" />
        <nav aria-label="Footer" className="flex gap-5">
          <Link href="/guides/how-to-prepare-for-a-coffee-chat" className="hover:text-fg">
            Guides
          </Link>
          <Link href="/privacy" className="hover:text-fg">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-fg">
            Terms
          </Link>
        </nav>
      </div>
    </footer>
  );
}

/* The six areas Skills come from, as a radar. Static example values for the profile preview. */
const DIAGRAM = [
  { label: 'Practice', pct: 0.8, color: '#f2c69a' },
  { label: 'Reflection', pct: 0.7, color: '#e8a2b4' },
  { label: 'Follow-through', pct: 0.55, color: '#b6e0c6' },
  { label: 'Connecting', pct: 0.65, color: '#c9b8f0' },
  { label: 'Network', pct: 0.9, color: '#b9d3f2' },
  { label: 'Learning', pct: 0.45, color: '#efd79a' },
];
function SkillsDiagram() {
  const reduce = useReducedMotion();
  const size = 300;
  const c = size / 2;
  const R = 92;
  const n = DIAGRAM.length;
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, r: number) => [c + Math.cos(angle(i)) * r, c + Math.sin(angle(i)) * r];
  const poly = DIAGRAM.map((v, i) => pt(i, v.pct * R).join(',')).join(' ');
  return (
    <div className="mt-5 grid items-center gap-4 sm:grid-cols-[220px_1fr]">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="mx-auto w-full max-w-[220px]"
        role="img"
        aria-label={`Skills by area: ${DIAGRAM.map((v) => `${v.label} ${Math.round(v.pct * 100)}%`).join(', ')}`}
      >
        {[0.33, 0.66, 1].map((f) => (
          <polygon
            key={f}
            points={DIAGRAM.map((_, i) => pt(i, R * f).join(',')).join(' ')}
            fill="none"
            stroke="var(--line)"
            strokeWidth={1}
          />
        ))}
        {DIAGRAM.map((_, i) => {
          const [x, y] = pt(i, R);
          return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="var(--line)" strokeWidth={1} />;
        })}
        <motion.polygon
          points={poly}
          fill="var(--accent)"
          fillOpacity={0.22}
          stroke="var(--accent)"
          strokeWidth={2}
          strokeLinejoin="round"
          initial={reduce ? false : { opacity: 0, scale: 0.6 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7, ease }}
          style={{ transformOrigin: `${c}px ${c}px` }}
        />
        {DIAGRAM.map((v, i) => {
          const [x, y] = pt(i, v.pct * R);
          return (
            <circle
              key={v.label}
              cx={x}
              cy={y}
              r={4.5}
              fill={v.color}
              stroke="var(--card)"
              strokeWidth={2}
            />
          );
        })}
        {DIAGRAM.map((v, i) => {
          const [x, y] = pt(i, R + 22);
          return (
            <text
              key={v.label}
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={11}
              fontWeight={600}
              fill="var(--muted)"
              className="font-sans"
            >
              {v.label}
            </text>
          );
        })}
      </svg>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
        {DIAGRAM.map((v) => (
          <li key={v.label} className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: v.color }}
              aria-hidden="true"
            />
            <span className="flex-1 text-muted">{v.label}</span>
            <span className="font-semibold tabular-nums">{Math.round(v.pct * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* What the AI does for you, and a short loop showing it at work. */
const AI_USES = [
  {
    icon: 'MessagesSquare',
    tint: 'blue' as const,
    title: 'Prepare',
    copy: 'Turns your goal and what you know about someone into an opener, questions and a clear ask.',
  },
  {
    icon: 'Sparkles',
    tint: 'purple' as const,
    title: 'Debrief',
    copy: 'Reads your rough notes and hands back a summary, next steps and a thank-you draft.',
  },
  {
    icon: 'Mic',
    tint: 'teal' as const,
    title: 'Coach',
    copy: 'Plays the other side in a five-minute roleplay, then gives feedback on what you actually said.',
  },
  {
    icon: 'Link',
    tint: 'orange' as const,
    title: 'Connect',
    copy: 'Remembers who you met and what you promised, and suggests the next conversation worth having, from your own records.',
  },
];
/* A short scripted exchange: you type, Grid thinks, Grid answers. Loops forever. */
type Msg =
  | { role: 'you'; text: string }
  | {
      role: 'grid';
      text: string;
      /** Shown as cards under the lead line, one at a time. */
      items?: (
        | { kind: 'action'; text: string; due?: string }
        | { kind: 'person'; name: string; role: string; why: string; where: string }
      )[];
      tail?: string;
    };
const AI_SCRIPT: Msg[] = [
  { role: 'you', text: 'Give me the action items from my last chat with Jordan.' },
  {
    role: 'grid',
    text: 'From your chat with Jordan on Oct 14, three things are open:',
    items: [
      {
        kind: 'action',
        text: 'Write a one-page problem statement for the redesign',
        due: 'This week',
      },
      { kind: 'action', text: 'Read Jordan’s prioritisation doc', due: 'Before Friday' },
      { kind: 'action', text: 'Send the two portfolio projects you’re choosing between' },
    ],
    tail: 'Want me to draft the follow-up with the first one attached?',
  },
  { role: 'you', text: 'Yes. And who should I talk to next about product design?' },
  {
    role: 'grid',
    text: 'Draft is ready. For product design, two people stand out:',
    items: [
      {
        kind: 'person',
        name: 'Maya Patel',
        role: 'Design lead · Notion',
        why: 'Reviews junior portfolios · you’re both into Design · spoke 2 days ago',
        where: 'In your network',
      },
      {
        kind: 'person',
        name: 'Leo Martins',
        role: 'Founder · Tidewater',
        why: 'Looking for a product designer · you met at the startup mixer',
        where: 'In your network',
      },
    ],
    tail: 'A quick thank-you plus one question would land well with Maya.',
  },
];
/** How much "typing" each card takes before the next appears. */
const ITEM_UNITS = 30;
const lengthOf = (m: Msg) =>
  m.role === 'you'
    ? m.text.length
    : m.text.length + (m.items?.length || 0) * ITEM_UNITS + (m.tail?.length || 0);

/** Characters per tick for each side; you type a little slower than Grid answers. */
const SPEED = { you: 1, grid: 2 } as const;

export function AIInMotion() {
  const reduce = useReducedMotion();
  // Which messages are complete, which one is being typed, and how far along it is.
  const [step, setStep] = useState(0);
  const [chars, setChars] = useState(0);
  // Grid pauses before answering: idle -> thinking -> answered, then types.
  const [phase, setPhase] = useState<'idle' | 'thinking' | 'answered'>('idle');
  useEffect(() => {
    if (reduce) return;
    const current = AI_SCRIPT[step];
    if (!current) {
      // Hold the finished exchange, then start over.
      const t = setTimeout(() => {
        setStep(0);
        setChars(0);
        setPhase('idle');
      }, 4200);
      return () => clearTimeout(t);
    }
    if (current.role === 'grid' && phase !== 'answered') {
      const t = setTimeout(
        () => setPhase(phase === 'idle' ? 'thinking' : 'answered'),
        phase === 'idle' ? 350 : 900,
      );
      return () => clearTimeout(t);
    }
    if (chars < lengthOf(current)) {
      const t = setTimeout(
        () => setChars((c) => Math.min(lengthOf(current), c + SPEED[current.role])),
        current.role === 'you' ? 38 : 14,
      );
      return () => clearTimeout(t);
    }
    const t = setTimeout(
      () => {
        setStep((v) => v + 1);
        setChars(0);
        setPhase('idle');
      },
      current.role === 'you' ? 500 : 1800,
    );
    return () => clearTimeout(t);
  }, [step, chars, phase, reduce]);
  const thinking = phase === 'thinking';
  // With reduced motion the whole exchange is shown at once.
  const done = reduce ? AI_SCRIPT : AI_SCRIPT.slice(0, step);
  const current = reduce ? undefined : AI_SCRIPT[step];
  return (
    <section id="ai-chat">
      <div className="mx-auto grid max-w-6xl gap-12 px-6 py-24 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <motion.div {...inView(reduce)}>
          <p className="eyebrow">AI</p>
          <h2 className="mt-2 text-[34px] md:text-[42px]">
            AI that knows your people, not just your calendar.
          </h2>
          <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-muted">
            Ask Grid anything about your network and it answers from your own notes: what you owe
            someone, who to talk to next, and introductions tailored to what you are working toward.
            The conversation, and the send button, stay with you.
          </p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {AI_USES.map((u) => (
              <li key={u.title} className="flex gap-3">
                <IconTile name={u.icon} tint={u.tint} size="sm" />
                <div>
                  <h3 className="text-[15.5px]">{u.title}</h3>
                  <p className="mt-1 text-[14px] leading-relaxed text-muted">{u.copy}</p>
                </div>
              </li>
            ))}
          </ul>
        </motion.div>
        <motion.div
          {...inView(reduce, 0.1)}
          className="card relative flex flex-col overflow-hidden p-6 md:p-7"
        >
          <p className="eyebrow flex items-center gap-1.5">
            <AskGridMark size={14} /> Our AI in motion
          </p>
          {/* Fixed height: new messages push older ones up and out of view, the card never grows. */}
          <div className="relative mt-4 h-[400px] overflow-hidden" aria-live="polite">
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-10 bg-gradient-to-b from-card to-transparent" />
            <div className="flex min-h-full flex-col justify-end gap-3">
              {done.map((m, k) => (
                <Bubble key={k} msg={m} progress={lengthOf(m)} />
              ))}
              {current &&
                (current.role === 'grid' && phase !== 'answered' ? (
                  <Thinking />
                ) : (
                  <Bubble msg={current} progress={chars} typing />
                ))}
            </div>
          </div>
          <div className="mt-5 flex h-11 items-center gap-2 rounded-full border border-chip-line bg-chip pl-4 pr-1.5 text-[14px] text-faint">
            <AskGridMark size={15} className="text-accent" />
            <span className="flex-1 truncate">
              {current?.role === 'you' && !thinking ? (
                <span className="text-fg">{current.text.slice(0, chars)}</span>
              ) : (
                'Ask Grid about your people, conversations, plans…'
              )}
              {current?.role === 'you' && !thinking && <Caret />}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-brand-fg">
              <ArrowRight size={14} className="-rotate-90" />
            </span>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

function Bubble({
  msg,
  progress,
  typing = false,
}: {
  msg: Msg;
  progress: number;
  typing?: boolean;
}) {
  const you = msg.role === 'you';
  // While you are typing, the words appear in the input bar below rather than in a bubble.
  if (you && typing) return null;
  if (msg.role === 'you')
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease }}
        className="flex justify-end"
      >
        <p className="max-w-[85%] rounded-[18px] rounded-br-[6px] bg-brand px-4 py-2.5 text-[14.5px] leading-relaxed text-brand-fg">
          {msg.text}
        </p>
      </motion.div>
    );
  const leadShown = msg.text.slice(0, progress);
  const afterLead = Math.max(0, progress - msg.text.length);
  const itemsShown = Math.min(msg.items?.length || 0, Math.floor(afterLead / ITEM_UNITS));
  const tailStart = (msg.items?.length || 0) * ITEM_UNITS;
  const tailShown = msg.tail ? msg.tail.slice(0, Math.max(0, afterLead - tailStart)) : '';
  const leadDone = progress >= msg.text.length;
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease }}
      className="flex justify-start"
    >
      <div className="max-w-[92%] rounded-[18px] rounded-bl-[6px] bg-surface-2 px-4 py-3 text-[14.5px] leading-relaxed text-fg">
        <p>
          {leadShown}
          {typing && !leadDone && <Caret />}
        </p>
        {msg.items && itemsShown > 0 && (
          <ul className="mt-2.5 flex flex-col gap-1.5">
            {msg.items.slice(0, itemsShown).map((it, k) => (
              <motion.li
                key={k}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease }}
                className="card flex items-center gap-3 px-3 py-2.5"
              >
                {it.kind === 'action' ? (
                  <>
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-line-strong" />
                    <span className="min-w-0 flex-1 text-[14px] font-medium">{it.text}</span>
                    {it.due && (
                      <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[11.5px] font-semibold text-accent">
                        {it.due}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <Face name={it.name} size={34} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="text-[14px] font-semibold">{it.name}</span>
                        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">
                          {it.where}
                        </span>
                      </span>
                      <span className="block text-[12.5px] text-muted">{it.role}</span>
                      <span className="block text-[12.5px] text-accent">{it.why}</span>
                    </span>
                  </>
                )}
              </motion.li>
            ))}
          </ul>
        )}
        {(tailShown ||
          (typing && leadDone && itemsShown === (msg.items?.length || 0) && msg.tail)) && (
          <p className="mt-2.5">
            {tailShown}
            {typing && <Caret />}
          </p>
        )}
      </div>
    </motion.div>
  );
}

function Thinking() {
  return (
    <div className="flex justify-start">
      <span
        className="flex h-10 items-center gap-1 rounded-[18px] rounded-bl-[6px] bg-surface-2 px-4"
        aria-label="Grid is thinking"
      >
        {[0, 1, 2].map((k) => (
          <motion.span
            key={k}
            className="h-1.5 w-1.5 rounded-full bg-muted"
            animate={{ opacity: [0.3, 1, 0.3], y: [0, -2, 0] }}
            transition={{ duration: 0.9, repeat: Infinity, delay: k * 0.15 }}
          />
        ))}
      </span>
    </div>
  );
}

function Caret() {
  return (
    <motion.span
      aria-hidden="true"
      className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] bg-current"
      animate={{ opacity: [1, 0, 1] }}
      transition={{ duration: 0.9, repeat: Infinity }}
    />
  );
}
