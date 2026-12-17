'use client';
/*
 * The public website. One coffee chat, told the way the product works:
 *   the pain (blank questions, lost notes, a thank-you that never goes), then the three moments
 *   Grid is there for (15 minutes before, 10 minutes after, the next morning), then your people,
 *   and how Grid's AI shows its receipts. Every visual is built from the product's own pieces and
 *   colours, including violet for "Grid drafted this", so the site teaches the product before
 *   sign-up.
 *
 * Motion has one job per section and always respects reduced motion:
 *   hero      soft colour drifts with the pointer; the product card settles as you scroll
 *   pain      each worry is struck through as you read past it, and Grid's answer arrives
 *   loop      a sticky product frame and timeline follow the step you're reading
 *   people    the map assembles itself from the centre out
 *   AI        pick a drafted line and a thread draws back to the note it came from
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AnimatePresence,
  animate,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useMotionValueEvent,
  type MotionValue,
} from 'motion/react';
import {
  ArrowRight,
  CalendarClock,
  Check,
  CircleAlert,
  Clock,
  Coffee,
  Lock,
  Mail,
  Menu,
  Mic,
  Moon,
  PenLine,
  Quote,
  RefreshCw,
  ScrollText,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Waypoints,
  X,
} from 'lucide-react';
import { Brand, Wordmark } from './brand';
import { Button } from './ui/button';
import { Face } from './ui/kit';
import { useTheme } from './app-shell';
import { cn } from '@/lib/utils';

const ease = [0.16, 1, 0.3, 1] as const;

/* ------------------------------------------------------------------ shared bits */

function Drafted({ children = 'Drafted by Grid' }: { children?: React.ReactNode }) {
  return (
    <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-ai-mark px-2 text-[11.5px] font-semibold text-ai-ink ring-1 ring-inset ring-ai-line">
      <Sparkles size={11} aria-hidden="true" /> {children}
    </span>
  );
}
function FromNotes() {
  return (
    <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-ai-ink">
      <Quote size={10} aria-hidden="true" /> From your notes
    </span>
  );
}
function Window({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('card overflow-hidden', className)}>
      <div
        className="flex items-center gap-1.5 border-b border-line px-4 py-2.5"
        aria-hidden="true"
      >
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-2.5 w-2.5 rounded-full bg-line-strong" />
        ))}
        <span className="ml-2 text-[12px] text-faint">{title}</span>
      </div>
      {children}
    </div>
  );
}

/** Words rise out of a mask, one after another. Screen readers get the plain sentence. */
function Kinetic({
  text,
  delay = 0,
  accent,
}: {
  text: string;
  delay?: number;
  /** A word to colour in the brand blue. */
  accent?: string;
}) {
  const reduce = useReducedMotion();
  const words = text.split(' ');
  return (
    <span className="block">
      {words.map((w, i) => (
        <span key={i} className="inline-block overflow-hidden pb-[0.1em] align-bottom">
          <motion.span
            className={cn('inline-block will-change-transform', w === accent && 'text-accent')}
            initial={reduce ? false : { y: '108%', rotate: 4 }}
            animate={{ y: 0, rotate: 0 }}
            transition={{ duration: 1, ease, delay: delay + i * 0.075 }}
          >
            {w}
          </motion.span>
          {i < words.length - 1 && ' '}
        </span>
      ))}
    </span>
  );
}

/* ------------------------------------------------------------------ header */

const NAV = [
  { id: 'how', label: 'How it works' },
  { id: 'people', label: 'Your people' },
  { id: 'ai', label: 'Grid AI' },
  { id: 'faq', label: 'FAQ' },
] as const;

/** Which section is under the middle of the screen, for the nav's active chip. */
function useActiveSection() {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const els = NAV.map((n) => document.getElementById(n.id)).filter(Boolean) as HTMLElement[];
    if (!els.length) return;
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        setActive(NAV.find((n) => seen.get(n.id))?.id ?? null);
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return active;
}

export function SiteHeader() {
  const { dark, toggle } = useTheme();
  const reduce = useReducedMotion();
  const active = useActiveSection();
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { scrollY, scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.3 });
  useMotionValueEvent(scrollY, 'change', (y) => setScrolled(y > 24));
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const chip = hover ?? active;

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-40 px-3 pt-3 md:pt-4">
      <motion.div
        initial={reduce ? false : { y: -24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.9, delay: 0.1, ease }}
        className={cn(
          'glass pointer-events-auto relative mx-auto flex items-center justify-between rounded-full pl-4 pr-2 transition-[max-width,height] duration-500 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] md:pl-5',
          scrolled ? 'h-[54px] max-w-[880px]' : 'h-[60px] max-w-[1040px]',
        )}
        style={
          scrolled
            ? { background: 'color-mix(in srgb, var(--surface) 80%, transparent)' }
            : undefined
        }
      >
        {/* A specular edge along the top of the glass. */}
        <span
          className="pointer-events-none absolute inset-x-8 top-0 h-px bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.95),transparent)] dark:bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.25),transparent)]"
          aria-hidden="true"
        />
        {/* How far down the page you are. */}
        <span
          className="pointer-events-none absolute inset-x-5 bottom-0 h-[1.5px] overflow-hidden rounded-full"
          aria-hidden="true"
        >
          <motion.span
            className="block h-full origin-left bg-[linear-gradient(90deg,var(--accent),var(--ai-ink))]"
            style={{ scaleX: progress, opacity: scrolled ? 0.9 : 0 }}
          />
        </span>

        <Brand className="text-[21px]" />

        <nav
          aria-label="Sections"
          className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-0.5 md:flex"
          onMouseLeave={() => setHover(null)}
        >
          {NAV.map((n) => (
            <a
              key={n.id}
              href={`#${n.id}`}
              onMouseEnter={() => setHover(n.id)}
              onFocus={() => setHover(n.id)}
              onBlur={() => setHover(null)}
              aria-current={active === n.id ? 'location' : undefined}
              className={cn(
                'relative rounded-full px-3.5 py-2 text-[13.5px] font-medium transition-colors',
                chip === n.id || active === n.id ? 'text-fg' : 'text-muted hover:text-fg',
              )}
            >
              {chip === n.id && (
                <motion.span
                  layoutId="nav-chip"
                  className="absolute inset-0 rounded-full bg-fg/[0.06] shadow-[inset_0_0_0_1px_rgb(11_21_38/0.06)] dark:bg-white/[0.08] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                />
              )}
              <span className="relative">{n.label}</span>
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-1.5">
          <Link
            href="/login"
            className="hidden rounded-full px-3 py-2 text-[13.5px] font-semibold text-fg transition-colors hover:bg-fg/[0.05] sm:inline"
          >
            Log in
          </Link>
          <Button size="sm" className="sheen h-9 rounded-full px-4" asChild>
            <Link href="/login?mode=signup">Start free</Link>
          </Button>
          <button
            type="button"
            aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={toggle}
            className="hidden h-9 w-9 place-items-center rounded-full text-muted transition-colors hover:bg-fg/[0.05] hover:text-fg md:grid"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={dark ? 'sun' : 'moon'}
                initial={reduce ? false : { rotate: -60, opacity: 0, scale: 0.6 }}
                animate={{ rotate: 0, opacity: 1, scale: 1 }}
                exit={{ rotate: 60, opacity: 0, scale: 0.6 }}
                transition={{ duration: 0.25 }}
                className="grid place-items-center"
              >
                {dark ? (
                  <Sun size={16} strokeWidth={1.75} />
                ) : (
                  <Moon size={16} strokeWidth={1.75} />
                )}
              </motion.span>
            </AnimatePresence>
          </button>
          <button
            type="button"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={() => setOpen((v) => !v)}
            className="grid h-9 w-9 place-items-center rounded-full text-fg transition-colors hover:bg-fg/[0.05] md:hidden"
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </motion.div>

      <AnimatePresence>
        {open && (
          <motion.div
            id="site-menu"
            initial={reduce ? false : { opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.28, ease }}
            className="glass pointer-events-auto mx-auto mt-2 max-w-[1040px] origin-top rounded-[24px] p-2 md:hidden"
            style={{ background: 'color-mix(in srgb, var(--surface) 90%, transparent)' }}
          >
            <nav aria-label="Sections" className="flex flex-col">
              {NAV.map((n, i) => (
                <motion.a
                  key={n.id}
                  href={`#${n.id}`}
                  onClick={() => setOpen(false)}
                  initial={reduce ? false : { opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.04 * i + 0.05 }}
                  className="flex items-center justify-between rounded-[16px] px-4 py-3.5 text-[16px] font-semibold active:bg-fg/[0.05]"
                >
                  {n.label}
                  <ArrowRight size={16} className="text-faint" aria-hidden="true" />
                </motion.a>
              ))}
            </nav>
            <div className="mt-1 flex items-center gap-2 border-t border-line/70 px-2 pt-3 pb-1">
              <Link
                href="/login"
                className="flex-1 rounded-full border border-line-strong py-2.5 text-center text-[14.5px] font-semibold"
              >
                Log in
              </Link>
              <button
                type="button"
                onClick={toggle}
                className="flex items-center gap-1.5 rounded-full border border-line-strong px-4 py-2.5 text-[14.5px] font-semibold"
              >
                {dark ? <Sun size={15} /> : <Moon size={15} />} {dark ? 'Light' : 'Dark'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

/* ------------------------------------------------------------------ backdrop */

/** Soft colour that drifts with the pointer, and a little grain. */
function Backdrop({
  sx,
  sy,
  className,
}: {
  sx: MotionValue<number>;
  sy: MotionValue<number>;
  className?: string;
}) {
  void sx;
  void sy;
  return (
    <div
      className={cn('pointer-events-none absolute inset-0 -z-10 overflow-hidden', className)}
      aria-hidden="true"
    >
      {/* Clear at the top, fading to a light blue at the bottom. */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_0%,rgb(219_231_255/0.4)_45%,rgb(205_222_255/0.65)_68%,var(--bg)_100%)] dark:bg-[linear-gradient(180deg,transparent_0%,rgb(40_70_150/0.18)_60%,rgb(40_70_150/0.32)_68%,var(--bg)_100%)]" />
    </div>
  );
}

function usePointer() {
  const reduce = useReducedMotion();
  const mx = useMotionValue(-999);
  const my = useMotionValue(-999);
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 70, damping: 18, mass: 0.6 });
  const sy = useSpring(py, { stiffness: 70, damping: 18, mass: 0.6 });
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (reduce || e.pointerType === 'touch') return;
    const r = e.currentTarget.getBoundingClientRect();
    mx.set(e.clientX - r.left);
    my.set(e.clientY - r.top);
    px.set((e.clientX - r.left) / r.width - 0.5);
    py.set((e.clientY - r.top) / r.height - 0.5);
  };
  const onPointerLeave = () => {
    mx.set(-999);
    my.set(-999);
    px.set(0);
    py.set(0);
  };
  return { mx, my, sx, sy, onPointerMove, onPointerLeave };
}

/* ------------------------------------------------------------------ hero */

const STAGES = [
  { id: 'before', label: '15 min before', short: 'Before' },
  { id: 'after', label: '10 min after', short: 'After' },
  { id: 'next', label: 'Next morning', short: 'Next day' },
] as const;

function FloatChip({
  sx,
  sy,
  depth,
  delay,
  className,
  children,
}: {
  sx: MotionValue<number>;
  sy: MotionValue<number>;
  depth: number;
  delay: number;
  className: string;
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const x = useTransform(sx, (v) => v * depth);
  const y = useTransform(sy, (v) => v * depth);
  return (
    <motion.div
      aria-hidden="true"
      style={{ x, y }}
      initial={reduce ? false : { opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.8, delay, ease }}
      className={cn('absolute z-10 hidden lg:block', className)}
    >
      <div className="animate-[float_7s_ease-in-out_infinite] whitespace-nowrap rounded-full border border-line bg-surface/90 px-3 py-2 text-[12.5px] font-semibold shadow-[var(--shadow-float)] backdrop-blur">
        {children}
      </div>
    </motion.div>
  );
}

export function SiteHero() {
  const reduce = useReducedMotion();
  const [stage, setStage] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (reduce || paused) return;
    const t = window.setTimeout(() => setStage((s) => (s + 1) % STAGES.length), 5200);
    return () => window.clearTimeout(t);
  }, [stage, paused, reduce]);

  const { sx, sy, onPointerMove, onPointerLeave } = usePointer();
  // The product card arrives tilted back and settles flat as you scroll into it.
  const { scrollY } = useScroll();
  const settle = useTransform(scrollY, [0, 480], [16, 0]);
  const grow = useTransform(scrollY, [0, 480], [0.93, 1]);
  const rotateX = useTransform(() => (reduce ? 0 : settle.get() - sy.get() * 6));
  const rotateY = useTransform(() => (reduce ? 0 : sx.get() * 8));
  const scale = useTransform(() => (reduce ? 1 : grow.get()));

  return (
    <section
      className="relative isolate pb-16 md:pb-24"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      <Backdrop sx={sx} sy={sy} />
      <div className="mx-auto max-w-6xl px-6 pt-32 text-center md:pt-40">
        <h1 className="mx-auto max-w-[15ch] text-[clamp(40px,7vw,88px)] font-medium leading-[0.98] tracking-[-0.04em]">
          <Kinetic text="The connection is" />
          <Kinetic text="just the beginning." delay={0.3} accent="beginning." />
        </h1>
        <motion.p
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.75, ease }}
          className="mx-auto mt-7 max-w-[40rem] text-balance text-[17px] leading-relaxed text-muted md:text-[19px]"
        >
          For interviews, mentors and the network you’ll need later. Prep the chat, keep what
          mattered, follow up on time.
        </motion.p>
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.9, ease }}
          className="mt-9 flex flex-wrap items-center justify-center gap-3"
        >
          <Button size="lg" variant="secondary" asChild>
            <Link href="/login?sample=1">Try our demo today</Link>
          </Button>
          <Button size="lg" className="sheen" asChild>
            <Link href="/login?mode=signup">
              Start free <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </Button>
        </motion.div>
      </div>

      {/* The product, moving through one conversation with Sam. */}
      <div className="relative mx-auto mt-14 max-w-[820px] px-4 [perspective:1400px] md:mt-20 md:px-6">
        <FloatChip
          sx={sx}
          sy={sy}
          depth={-38}
          delay={1.3}
          className="right-[calc(100%-28px)] top-24"
        >
          <span className="inline-flex items-center gap-1.5 text-ai-ink">
            <Sparkles size={13} /> Drafted by Grid
          </span>
        </FloatChip>
        <FloatChip
          sx={sx}
          sy={sy}
          depth={-22}
          delay={1.45}
          className="right-[calc(100%-44px)] bottom-28"
        >
          <span className="inline-flex items-center gap-1.5">
            <CircleAlert size={13} className="text-warn-mark" /> You promised: send 2 projects
          </span>
        </FloatChip>
        <FloatChip sx={sx} sy={sy} depth={34} delay={1.6} className="left-[calc(100%-32px)] top-40">
          <span className="inline-flex items-center gap-1.5">
            <Quote size={12} className="text-ai-ink" /> From your notes
          </span>
        </FloatChip>
        <FloatChip
          sx={sx}
          sy={sy}
          depth={20}
          delay={1.75}
          className="left-[calc(100%-48px)] bottom-14"
        >
          <span className="inline-flex items-center gap-1.5 text-accent">
            <Send size={13} /> Sent by you
          </span>
        </FloatChip>

        <motion.div
          initial={reduce ? false : { opacity: 0, y: 60 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.1, delay: 0.5, ease }}
          style={{ rotateX, rotateY, scale, transformStyle: 'preserve-3d' }}
          className="relative origin-[50%_0%]"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocusCapture={() => setPaused(true)}
          onBlurCapture={() => setPaused(false)}
        >
          <div
            className="pointer-events-none absolute -inset-x-10 -bottom-10 top-10 -z-10 rounded-[40px] bg-[radial-gradient(60%_50%_at_50%_60%,rgb(124_92_255/0.03),transparent)] blur-2xl"
            aria-hidden="true"
          />
          <div
            className="mx-auto mb-3 flex max-w-md gap-1 rounded-full border border-line bg-surface/85 p-1 backdrop-blur"
            role="tablist"
            aria-label="One coffee chat with Sam"
          >
            {STAGES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={stage === i}
                onClick={() => setStage(i)}
                className={cn(
                  'relative flex-1 rounded-full px-3 py-2 text-[13px] font-semibold transition-colors',
                  stage === i ? 'text-bg' : 'text-muted hover:text-fg',
                )}
              >
                {stage === i && (
                  <motion.span
                    layoutId="stage"
                    className="absolute inset-0 rounded-full bg-fg"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                  />
                )}
                <span className="relative hidden sm:inline">{s.label}</span>
                <span className="relative sm:hidden">{s.short}</span>
                {stage === i && !reduce && !paused && (
                  <motion.span
                    key={`p-${stage}`}
                    className="absolute inset-x-4 bottom-1 h-[2px] origin-left rounded-full bg-bg/40"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 5.2, ease: 'linear' }}
                  />
                )}
              </button>
            ))}
          </div>
          <div className="relative text-left sm:min-h-[452px]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={stage}
                initial={reduce ? false : { opacity: 0, y: 14, filter: 'blur(8px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={reduce ? undefined : { opacity: 0, y: -10, filter: 'blur(6px)' }}
                transition={{ duration: 0.45, ease }}
                role="tabpanel"
                aria-label={STAGES[stage].label}
                className="bezel"
              >
                {stage === 0 ? <PlanStill /> : stage === 1 ? <CaptureStill /> : <FollowStill />}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ ticker */

const KINDS = [
  'Coffee chats',
  'Informational interviews',
  'Mentor 1:1s',
  'Alumni calls',
  'Career-fair follow-ups',
  'Portfolio reviews',
  'That recruiter who replied',
  'Office hours',
];
export function SiteTicker() {
  const row = (hidden: boolean) => (
    <ul className="flex shrink-0 items-center" aria-hidden={hidden || undefined}>
      {KINDS.map((k) => (
        <li
          key={k}
          className="flex items-center gap-8 pr-8 text-[clamp(20px,2.6vw,30px)] font-semibold tracking-[-0.02em] text-fg/80"
        >
          {k}
          <Sparkles size={16} className="text-ai-ink" aria-hidden="true" />
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-label="What Grid is for" className="border-y border-line bg-surface py-6">
      <div className="marquee">
        <div className="flex">
          {row(false)}
          {row(true)}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ pain */

const PAINS = [
  {
    when: 'Before the chat',
    pain: 'Blanking on what to ask.',
    fix: 'Grid hands you an opener, a few questions worth asking and a closing ask, sized to the 15 or 45 minutes you have.',
  },
  {
    when: 'Right after',
    pain: 'Forgetting what they said by Thursday.',
    fix: 'Type or talk your notes for two minutes. Grid pulls out what you learned and what you promised.',
  },
  {
    when: 'The next day',
    pain: 'The thank-you still sitting in your drafts.',
    fix: 'A note in your voice that quotes the advice that stuck. Ready before your coffee’s cold.',
  },
];

/** A bold flat mark: solid blue, with a thin black band and a blue echo offset to the right. */
function Echo({ children }: { children: React.ReactNode }) {
  const id = 'echo' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <svg viewBox="0 0 240 120" className="h-full w-full" aria-hidden="true">
      <defs>
        <g id={id}>{children}</g>
      </defs>
      <use href={`#${id}`} x={9} style={{ color: 'var(--accent)' }} />
      <use href={`#${id}`} x={4.5} style={{ color: 'var(--fg)' }} />
      <use href={`#${id}`} style={{ color: 'var(--accent)' }} />
    </svg>
  );
}

/** A question mark centred on (120, 62), about 96 units tall at scale 1. */
function Question({ scale = 1, cy = 62 }: { scale?: number; cy?: number }) {
  return (
    <g transform={`translate(120 ${cy}) scale(${scale}) translate(-120 -62)`}>
      <path
        d="M100 40a20 20 0 1 1 32 16c-8 7-12 11-12 22v8"
        fill="none"
        stroke="currentColor"
        strokeWidth={15}
        strokeLinejoin="round"
      />
      <circle cx={120} cy={101} r={8.5} fill="currentColor" />
    </g>
  );
}

/** Spot illustrations for the three moments: a question, a calendar with a question, a clock. */
function PainArt({ i }: { i: number }) {
  if (i === 0)
    return (
      <Echo>
        <Question />
      </Echo>
    );
  if (i === 1)
    return (
      <Echo>
        <rect x={78} y={22} width={84} height={86} rx={12} fill="currentColor" />
        <rect x={89} y={44} width={62} height={54} rx={5} fill="var(--surface)" />
        <rect x={94} y={12} width={10} height={22} rx={5} fill="currentColor" />
        <rect x={136} y={12} width={10} height={22} rx={5} fill="currentColor" />
        <Question scale={0.44} cy={71} />
      </Echo>
    );
  return (
    <Echo>
      <circle cx={120} cy={62} r={46} fill="currentColor" />
      <circle cx={120} cy={62} r={34} fill="var(--surface)" />
      {[0, 90, 180, 270].map((a) => (
        <rect
          key={a}
          x={117}
          y={31}
          width={6}
          height={9}
          rx={3}
          fill="currentColor"
          transform={`rotate(${a} 120 62)`}
        />
      ))}
      <path
        d="M120 62V42M120 62l15 9"
        fill="none"
        stroke="currentColor"
        strokeWidth={7}
        strokeLinecap="round"
      />
      <circle cx={120} cy={62} r={5.5} fill="currentColor" />
    </Echo>
  );
}

/** One moment around the conversation: when it happens, what goes wrong, and what Grid does. */
function PainCard({ when, pain, fix, i }: { when: string; pain: string; fix: string; i: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.6, delay: i * 0.08, ease }}
      className="flex flex-col overflow-hidden rounded-card border border-line bg-surface"
    >
      <div className="h-36 border-b border-line bg-surface-2/60 px-6 pt-4">
        <PainArt i={i} />
      </div>
      <div className="flex flex-1 flex-col p-6">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-muted">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-surface-2 text-[12px] tabular-nums text-fg">
            {i + 1}
          </span>
          {when}
        </p>
        <h3 className="mb-5 mt-4 text-[22px] font-semibold leading-snug tracking-[-0.02em]">
          {pain}
        </h3>
        <p className="mt-auto flex items-start gap-2.5 border-t border-line pt-4 text-[15px] leading-relaxed text-muted">
          <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-ai-mark text-ai-ink ring-1 ring-inset ring-ai-line">
            <Sparkles size={11} aria-hidden="true" />
          </span>
          <span>{fix}</span>
        </p>
      </div>
    </motion.li>
  );
}

export function SitePain() {
  return (
    <section className="relative">
      <div className="mx-auto max-w-6xl px-6 py-20 md:py-24">
        <h2 className="max-w-2xl text-[30px] leading-[1.1] tracking-[-0.025em] md:text-[40px]">
          You landed the coffee chat. Now what?
        </h2>
        <p className="mt-3 max-w-xl text-[16.5px] leading-relaxed text-muted">
          The hard part was never asking. It’s the three moments around the conversation, where most
          chats quietly go nowhere.
        </p>
        <ol className="mt-10 grid gap-4 md:grid-cols-3">
          {PAINS.map((p, i) => (
            <PainCard key={p.pain} {...p} i={i} />
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ paths */

const PATHS = [
  {
    icon: Mic,
    who: 'Preparing for an interview',
    quote: 'I want to walk in confident.',
    what: 'Rehearse out loud with a voice partner that answers what you say, then get next steps to prepare.',
  },
  {
    icon: Coffee,
    who: 'Building a mentor relationship',
    quote: 'I can’t forget what they told me.',
    what: 'Your notes become takeaways and promises, and the follow-up is drafted in your own words.',
  },
  {
    icon: Waypoints,
    who: 'Keeping a network for later',
    quote: 'I don’t want to only reach out when I need something.',
    what: 'Home tells you who to check in with, and why now, before the connection goes quiet.',
  },
];

/** Three people, three conversations: who Grid is for, in their words. */
export function SitePaths() {
  const reduce = useReducedMotion();
  return (
    <section id="for" className="relative">
      <div className="mx-auto max-w-6xl px-6 pb-20 md:pb-24">
        <h2 className="max-w-2xl text-[30px] leading-[1.1] tracking-[-0.025em] md:text-[40px]">
          Which conversation are you getting ready for?
        </h2>
        <p className="mt-3 max-w-xl text-[16.5px] leading-relaxed text-muted">
          Students start here, but the need doesn’t stop after school. Grid is for anyone building a
          career through conversations.
        </p>
        <ul className="mt-10 grid gap-4 md:grid-cols-3">
          {PATHS.map((p, i) => (
            <motion.li
              key={p.who}
              initial={reduce ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ duration: 0.6, delay: i * 0.08, ease }}
              className="flex flex-col rounded-card bg-brand p-6 text-white"
            >
              <p className="flex items-center gap-2 text-[13px] font-semibold text-white/80">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-white/15 text-white">
                  <p.icon size={14} aria-hidden="true" />
                </span>
                {p.who}
              </p>
              <h3 className="mb-5 mt-4 text-[22px] font-semibold leading-snug tracking-[-0.02em] text-white">
                “{p.quote}”
              </h3>
              <p className="mt-auto border-t border-white/20 pt-4 text-[15px] leading-relaxed text-white/85">
                {p.what}
              </p>
            </motion.li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ works with */

const WORKS_WITH: [string, string, boolean][] = [
  ['LinkedIn', 'Bring in your connections through MCP, read-only, or upload your export.', true],
  ['Claude', 'Grid is an MCP server: ask Claude what you promised, with your own token.', true],
  ['Google & Microsoft', 'Sign in with your school or work account.', true],
  ['Calendar, Slack, Teams', 'Prep before the meeting, capture right after it.', false],
];

/** Grid is the memory of your conversations; the connections live in the tools you already use. */
export function SiteWorksWith() {
  return (
    <section id="works-with" className="relative">
      <div className="mx-auto max-w-6xl px-6 py-20 md:py-24">
        <h2 className="max-w-2xl text-[30px] leading-[1.1] tracking-[-0.025em] md:text-[40px]">
          Works where you already are.
        </h2>
        <p className="mt-3 max-w-xl text-[16.5px] leading-relaxed text-muted">
          Grid isn’t one more place to check. It remembers your conversations and connects to the
          tools you already use.
        </p>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WORKS_WITH.map(([name, what, live]) => (
            <li key={name} className="flex flex-col rounded-card border border-line bg-surface p-6">
              <span
                className={cn(
                  'w-fit rounded-full px-2.5 py-0.5 text-[12px] font-semibold',
                  live ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-muted',
                )}
              >
                {live ? 'Live' : 'Next'}
              </span>
              <h3 className="mt-4 text-[19px] font-semibold tracking-[-0.02em]">{name}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">{what}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ why */

function CountUp({ to, suffix = '' }: { to: number; suffix?: string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  // Starts at the real number, so it reads right with no script, in screenshots and with reduced
  // motion; it only counts up when it scrolls into view and motion is allowed.
  const [v, setV] = useState(to);
  useEffect(() => {
    if (!inView || reduce) return;
    const c = animate(0, to, {
      duration: 1.8,
      ease,
      onUpdate: (x) => setV(Math.round(x)),
    });
    return () => c.stop();
  }, [inView, reduce, to]);
  return (
    <span ref={ref} aria-label={`${to}${suffix}`}>
      <span aria-hidden="true">
        {v}
        {suffix}
      </span>
    </span>
  );
}

/* Small interactive figures, one per finding. Each one works with a mouse, a finger or the
   keyboard, says in words what it shows, and sits still when reduced motion is on. */

/** Moderately weak ties help most: the curve rises from strangers, peaks at acquaintances, falls for close friends. */
const CURVE_W = 300;
const CURVE_H = 140;
const lift = (t: number) => Math.exp(-(((t - 0.36) / 0.24) ** 2));
const curveY = (t: number) => CURVE_H - 18 - lift(t) * (CURVE_H - 40);
const CURVE_D = Array.from({ length: 61 }, (_, k) => {
  const t = k / 60;
  return `${k ? 'L' : 'M'}${(t * CURVE_W).toFixed(1)} ${curveY(t).toFixed(1)}`;
}).join('');
const tieName = (t: number) =>
  t < 0.16 ? 'Barely know them' : t < 0.56 ? 'Acquaintance' : t < 0.8 ? 'Friend' : 'Close friend';

function TiesFigure() {
  const reduce = useReducedMotion();
  const [t, setT] = useState(0.36);
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setT(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
  };
  const best = lift(t) > 0.8;
  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${CURVE_W} ${CURVE_H}`}
        className="h-auto w-full cursor-ew-resize touch-none select-none overflow-visible outline-none focus-visible:ring-2 focus-visible:ring-accent"
        role="slider"
        tabIndex={0}
        aria-label="How close the person is"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(t * 100)}
        aria-valuetext={`${tieName(t)}: ${best ? 'most likely to lead to a job' : 'less likely to lead to a job'}`}
        onPointerMove={move}
        onPointerDown={move}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setT((v) => Math.min(1, v + 0.05));
          if (e.key === 'ArrowLeft') setT((v) => Math.max(0, v - 0.05));
        }}
      >
        <line x1="0" x2={CURVE_W} y1={CURVE_H - 18} y2={CURVE_H - 18} stroke="var(--line)" />
        <motion.path
          d={CURVE_D}
          fill="none"
          stroke="var(--ai-ink)"
          strokeWidth={2.5}
          strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true, amount: 0.6 }}
          transition={{ duration: 1.4, ease }}
        />
        <line
          x1={t * CURVE_W}
          x2={t * CURVE_W}
          y1={curveY(t)}
          y2={CURVE_H - 18}
          stroke="var(--ai-ink)"
          strokeDasharray="3 4"
          opacity={0.5}
        />
        <circle cx={t * CURVE_W} cy={curveY(t)} r={best ? 8 : 6} fill="var(--ai-ink)" />
        <circle
          cx={t * CURVE_W}
          cy={curveY(t)}
          r={best ? 14 : 0}
          fill="var(--ai-ink)"
          opacity={0.15}
        />
        <text x="0" y={CURVE_H - 2} fontSize="11" fill="var(--muted)">
          Barely know them
        </text>
        <text x={CURVE_W} y={CURVE_H - 2} fontSize="11" fill="var(--muted)" textAnchor="end">
          Close friend
        </text>
      </svg>
      <figcaption
        className="mt-2 flex min-h-[44px] items-center gap-2 text-[13px]"
        aria-hidden="true"
      >
        <span className="font-semibold">{tieName(t)}</span>
        <span className={best ? 'text-ai-ink' : 'text-muted'}>
          {best ? 'most new jobs come from here' : 'fewer new jobs'}
        </span>
      </figcaption>
    </figure>
  );
}

/** Two circles that only meet through you. Toggle yourself out and the news stops crossing. */
const LEFT = [
  [34, 34],
  [18, 70],
  [52, 64],
  [40, 104],
  [74, 96],
];
const RIGHT = LEFT.map(([x, y]) => [300 - x, 140 - y]);
const YOU = [150, 70];

function BridgeFigure() {
  const reduce = useReducedMotion();
  const [on, setOn] = useState(true);
  const near = (pts: number[][]) => [pts[2], pts[4]];
  return (
    <figure className="m-0">
      <svg viewBox="0 0 300 140" className="h-auto w-full overflow-visible" aria-hidden="true">
        {[LEFT, RIGHT].map((pts, g) =>
          pts.flatMap((a, i) =>
            pts
              .slice(i + 1, i + 3)
              .map((b, k) => (
                <line
                  key={`${g}${i}${k}`}
                  x1={a[0]}
                  y1={a[1]}
                  x2={b[0]}
                  y2={b[1]}
                  stroke="var(--line-strong)"
                />
              )),
          ),
        )}
        {[...near(LEFT), ...near(RIGHT)].map((p, i) => (
          <motion.line
            key={`b${i}`}
            x1={p[0]}
            y1={p[1]}
            x2={YOU[0]}
            y2={YOU[1]}
            stroke="var(--ai-ink)"
            strokeWidth={2}
            animate={{ opacity: on ? 0.9 : 0 }}
            transition={{ duration: 0.4 }}
          />
        ))}
        {on && !reduce && (
          <motion.circle
            r={4}
            fill="var(--ai-ink)"
            initial={{ cx: RIGHT[2][0], cy: RIGHT[2][1] }}
            animate={{
              cx: [RIGHT[2][0], YOU[0], LEFT[2][0]],
              cy: [RIGHT[2][1], YOU[1], LEFT[2][1]],
            }}
            transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 0.6, ease: 'easeInOut' }}
          />
        )}
        {[...LEFT, ...RIGHT].map((p, i) => (
          <circle
            key={i}
            cx={p[0]}
            cy={p[1]}
            r={6}
            fill="var(--surface-2)"
            stroke="var(--line-strong)"
          />
        ))}
        <motion.g animate={{ opacity: on ? 1 : 0.25 }} transition={{ duration: 0.4 }}>
          <circle cx={YOU[0]} cy={YOU[1]} r={14} fill="var(--ai-ink)" />
          <text
            x={YOU[0]}
            y={YOU[1] + 4}
            fontSize="10"
            fontWeight="600"
            fill="#fff"
            textAnchor="middle"
          >
            You
          </text>
        </motion.g>
      </svg>
      <figcaption className="mt-2 flex min-h-[44px] items-center justify-between gap-3 text-[13px]">
        <span className={on ? 'text-ai-ink' : 'text-muted'} aria-live="polite">
          {on ? 'You hear what both circles know.' : 'News stays inside each circle.'}
        </span>
        <button
          type="button"
          onClick={() => setOn((v) => !v)}
          aria-pressed={on}
          className="shrink-0 rounded-full border border-line px-3 py-1 text-[12.5px] font-semibold hover:bg-surface-2"
        >
          {on ? 'Take yourself out' : 'Put yourself back'}
        </button>
      </figcaption>
    </figure>
  );
}

/** Years of contact, a long quiet stretch, then one message that picks the thread back up. */
const TALKS = [16, 30, 40, 52, 60, 74];
function DormantFigure() {
  const reduce = useReducedMotion();
  const [back, setBack] = useState(false);
  return (
    <figure className="m-0">
      <svg viewBox="0 0 300 140" className="h-auto w-full overflow-visible" aria-hidden="true">
        <line x1="8" x2="90" y1="78" y2="78" stroke="var(--line-strong)" strokeWidth={2} />
        <line
          x1="90"
          x2="250"
          y1="78"
          y2="78"
          stroke="var(--line)"
          strokeWidth={2}
          strokeDasharray="2 6"
        />
        <text x="170" y="104" fontSize="11" fill="var(--muted)" textAnchor="middle">
          a few quiet years
        </text>
        {TALKS.map((x) => (
          <circle key={x} cx={x} cy={78} r={5} fill="var(--fg)" opacity={0.7} />
        ))}
        <motion.path
          d="M266 70 C 220 6, 100 6, 74 70"
          fill="none"
          stroke="var(--ai-ink)"
          strokeWidth={2}
          strokeLinecap="round"
          initial={false}
          animate={{ pathLength: back ? 1 : 0, opacity: back ? 1 : 0 }}
          transition={{ duration: reduce ? 0 : 0.9, ease }}
        />
        <motion.circle
          cx={266}
          cy={78}
          fill="var(--ai-ink)"
          initial={false}
          animate={{ r: back ? 8 : 5, opacity: back ? 1 : 0.35 }}
          transition={{ duration: 0.4 }}
        />
        {back && !reduce && (
          <motion.circle
            cx={266}
            cy={78}
            fill="none"
            stroke="var(--ai-ink)"
            initial={{ r: 8, opacity: 0.6 }}
            animate={{ r: 22, opacity: 0 }}
            transition={{ duration: 1.4, repeat: Infinity }}
          />
        )}
        <text x="8" y="104" fontSize="11" fill="var(--muted)">
          you used to talk
        </text>
        <text x="266" y="104" fontSize="11" fill="var(--muted)" textAnchor="middle">
          now
        </text>
      </svg>
      <figcaption className="mt-2 flex min-h-[44px] items-center justify-between gap-3 text-[13px]">
        <span className={back ? 'text-ai-ink' : 'text-muted'} aria-live="polite">
          {back ? 'They still trust you, and they know new things.' : 'The thread went quiet.'}
        </span>
        <button
          type="button"
          onClick={() => setBack((v) => !v)}
          aria-pressed={back}
          className="shrink-0 rounded-full border border-line px-3 py-1 text-[12.5px] font-semibold hover:bg-surface-2"
        >
          {back ? 'Undo' : 'Reach out'}
        </button>
      </figcaption>
    </figure>
  );
}

const FACTS = [
  {
    big: <CountUp to={20} suffix="M" />,
    figure: <TiesFigure />,
    line: 'people in a LinkedIn experiment. Jobs came more often through acquaintances than through close friends.',
    source: 'MIT and Stanford, Science 2022',
    href: 'https://news.mit.edu/2022/weak-ties-linkedin-employment-0915',
  },
  {
    big: 'Bridges',
    figure: <BridgeFigure />,
    line: 'People who connect separate circles hear about more opportunities, and hear sooner.',
    source: 'Ronald Burt, Structural Holes',
    href: 'https://snap.stanford.edu/class/cs224w-readings/Burt04StructureHole.pdf',
  },
  {
    big: 'Old ties',
    figure: <DormantFigure />,
    line: 'Reconnecting with someone you’ve drifted from pays off. They know you, and they know new things.',
    source: 'Levin, Walter and Murnighan, 2011',
    href: 'https://www.kellogg.northwestern.edu/faculty/research/detail/2011/dormant-ties-the-value-of-reconnecting/?p=1',
  },
];
export function SiteWhy() {
  return (
    <section className="bg-surface">
      <div className="mx-auto max-w-6xl px-6 py-16 md:py-24">
        <div className="max-w-2xl">
          <h2 className="text-[32px] leading-tight tracking-[-0.03em] md:text-[44px]">
            The odds are in the small talk.
          </h2>
          <p className="mt-4 text-[17px] leading-relaxed text-muted">
            Careers rarely turn on your best friends. They turn on people you’ve met once or twice,
            and whether you followed up.
          </p>
        </div>
        <ul className="mt-12 grid gap-6 md:grid-cols-3">
          {FACTS.map((f) => (
            <li key={f.source} className="flex flex-col rounded-card border border-line bg-bg p-6">
              <div className="rounded-xl bg-surface-2/60 px-4 pb-3 pt-5">{f.figure}</div>
              <p className="display-num mt-6 text-[44px] leading-none tracking-[-0.04em] md:text-[52px]">
                {f.big}
              </p>
              <p className="mt-3 text-[15px] leading-relaxed">{f.line}</p>
              <a
                href={f.href}
                target="_blank"
                rel="noreferrer"
                className="mt-auto inline-block pt-3 text-[12.5px] text-muted underline decoration-line-strong underline-offset-4 hover:text-fg"
              >
                {f.source}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ product stills */

function PlanStill({ compact = false }: { compact?: boolean }) {
  return (
    <Window title="Your plan for Sam">
      <div className="p-4 md:p-5">
        <div className="flex items-center gap-3">
          <Face name="Sam Kim" size={36} />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold">Coffee chat with Sam</p>
            <p className="text-[12.5px] text-muted">Senior product designer · Fable Studio</p>
          </div>
          <span className="rounded-full bg-accent-soft px-2.5 py-1 text-[12px] font-semibold text-accent-strong dark:text-accent">
            Tomorrow, 10:00
          </span>
        </div>
        <div className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
          <span className="w-[10%] rounded-l-full bg-ai-ink/45" />
          <span className="w-[73%] bg-ai-ink" />
          <span className="w-[17%] rounded-r-full bg-ai-ink/30" />
        </div>
        <div className="mt-1.5 flex justify-between text-[11.5px] tabular-nums text-muted">
          <span>Open 3 min</span>
          <span>Ask 22 min</span>
          <span>Close 5 min</span>
        </div>
        <div className="card-insight mt-4 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] font-semibold text-muted">Opener</p>
            <Drafted />
          </div>
          <p className="mt-1.5 text-[14.5px] leading-snug">
            Thanks for making time. I’m moving from operations into product design, and I’d love to
            hear how you decide what goes in a portfolio.
          </p>
        </div>
        <ul className="mt-3 flex flex-col gap-2">
          {[
            ['What makes a junior portfolio stand out to you?', 'Learn what to emphasise.'],
            ['Could you walk me through a decision you’d show?', 'A real story beats advice.'],
          ]
            .slice(0, compact ? 1 : 2)
            .map(([q, why]) => (
              <li key={q} className="flex items-start gap-2.5 rounded-field px-1 py-1">
                <span className="mt-1 h-4 w-4 shrink-0 rounded-full border border-line-strong" />
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold leading-snug">{q}</span>
                  <span className="text-[12px] text-muted">
                    <span className="text-ai-ink">Why:</span> {why}
                  </span>
                </span>
              </li>
            ))}
        </ul>
        {!compact && (
          <div className="mt-3 flex items-start gap-2 rounded-field bg-surface-2 px-3 py-2.5 text-[13px]">
            <CircleAlert size={14} className="mt-0.5 shrink-0 text-warn-mark" aria-hidden="true" />
            <span>
              <span className="font-semibold">Before you meet:</span> you said you’d send the two
              projects you’re choosing between.
            </span>
          </div>
        )}
      </div>
    </Window>
  );
}

function CaptureStill() {
  return (
    <Window title="Check Grid’s draft">
      <div className="grid gap-0 sm:grid-cols-[0.85fr_1.15fr]">
        <div className="border-line p-4 max-sm:border-b sm:border-r">
          <p className="text-[12px] font-semibold text-muted">Your notes</p>
          <p className="mt-2 text-[13.5px] leading-[1.7]">
            <span className="rounded-[4px] bg-ai-mark px-0.5 ring-1 ring-ai-line">
              Sam said show the decisions behind a project, not just screens.
            </span>{' '}
            Loved the side project idea. I’ll send the two projects I’m choosing between.
          </p>
          <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-muted">
            <Mic size={11} aria-hidden="true" /> Typed or dictated
          </p>
        </div>
        <div className="card-insight rounded-none border-0 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] font-semibold text-muted">What you learned</p>
            <Drafted />
          </div>
          <ul className="mt-2 flex flex-col gap-2.5">
            <li>
              <p className="flex items-start gap-2 text-[13.5px] leading-snug">
                <Check size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> Show the
                decisions behind a project, not just the screens.
              </p>
              <FromNotes />
            </li>
            <li>
              <p className="flex items-start gap-2 text-[13.5px] leading-snug">
                <Check size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> Sam will
                introduce you to a hiring manager.
              </p>
              <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-warn-soft px-2 py-0.5 text-[11.5px] font-semibold text-warn dark:text-[#e8c06a]">
                <CircleAlert size={11} aria-hidden="true" /> Not found in your notes
              </span>
            </li>
          </ul>
          <p className="mt-3 text-[12px] font-semibold text-muted">Next steps</p>
          <p className="mt-1 flex items-center gap-2 text-[13.5px]">
            <span className="rounded-full bg-fg px-2 py-0.5 text-[11px] font-semibold text-bg">
              Yours
            </span>
            Send the two projects
          </p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
        <p className="text-[12.5px] text-muted">Nothing is saved until you check it.</p>
        <span className="rounded-[10px] bg-brand px-3 py-1.5 text-[12.5px] font-semibold text-brand-fg">
          Save to Sam’s story
        </span>
      </div>
    </Window>
  );
}

function FollowStill() {
  return (
    <Window title="Follow up with Sam">
      <div className="p-4 md:p-5">
        <div className="flex flex-wrap gap-1.5">
          {['Email', 'LinkedIn', 'Invite note', 'Text'].map((c, i) => (
            <span
              key={c}
              className={cn(
                'rounded-full border px-3 py-1 text-[12.5px] font-semibold',
                i === 0 ? 'border-fg bg-fg text-bg' : 'border-line text-muted',
              )}
            >
              {c}
            </span>
          ))}
        </div>
        <div className="mt-3 rounded-card border border-line bg-surface p-4 text-[14px] leading-[1.75]">
          <p>Hi Sam,</p>
          <p className="mt-2">
            Thank you for making time on Tuesday, especially{' '}
            <mark className="rounded-[4px] bg-accent-soft px-0.5 text-fg">
              your advice about showing the decisions behind a project
            </mark>
            .{' '}
            <mark className="rounded-[4px] bg-warn-soft px-0.5 text-fg">
              As promised, I’m sending over the two projects I’m choosing between.
            </mark>
          </p>
          <p className="mt-2">I’ll let you know which one I take forward.</p>
          <p className="mt-2">
            Thanks again,
            <br />
            Alex
          </p>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px]">
          {['Mentions something they said', 'Written to Sam', '73 words'].map((t) => (
            <span key={t} className="inline-flex items-center gap-1 text-success">
              <Check size={13} aria-hidden="true" /> {t}
            </span>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
          <p className="text-[12.5px] text-muted">Grid never sends anything for you.</p>
          <span className="inline-flex items-center gap-1.5 rounded-[10px] bg-brand px-3 py-1.5 text-[12.5px] font-semibold text-brand-fg">
            <Mail size={13} aria-hidden="true" /> Open in email
          </span>
        </div>
      </div>
    </Window>
  );
}

/* ------------------------------------------------------------------ the loop */

const LOOP = [
  {
    when: '15 minutes before',
    mark: '−15 min',
    title: 'Show up with a plan, not a script.',
    copy: 'Tell Grid who you’re meeting and what you want to walk away with. You get an opener, a few questions worth asking and a closing ask, timed to the minutes you have. Swap any line you don’t love.',
    points: [
      [Clock, 'Open, ask, close: sized to 15 or 45 minutes'],
      [RefreshCw, 'A fresh angle on any question, in one tap'],
      [ScrollText, 'A big-type cue card for a mid-chat glance'],
      [Mic, 'Rehearse your first two minutes out loud'],
    ],
  },
  {
    when: '10 minutes after',
    mark: '+10 min',
    title: 'Your messy notes, made useful.',
    copy: 'Dump what happened the way you’d text a friend, or just talk. Grid drafts the takeaways and next steps, and points each line back to the words it came from. Nothing saves until you say so.',
    points: [
      [Quote, 'Every line links to the note behind it'],
      [CircleAlert, 'Anything Grid can’t trace gets flagged'],
      [PenLine, 'Edit in place; your changes stay marked as yours'],
      [Check, 'Your promises and their offers become to-dos'],
    ],
  },
  {
    when: 'The next morning',
    mark: '+1 day',
    title: 'A thank-you they’ll actually remember.',
    copy: 'Pick what to mention: the advice that stuck, the thing you promised, the intro they offered. Grid writes it for email, LinkedIn or a 300-character invite. You read it. You send it.',
    points: [
      [Send, 'Email, LinkedIn message, invite note or text'],
      [Check, 'Checks it quotes something they actually said'],
      [Lock, 'Opens in your own email. Grid never sends'],
    ],
  },
] as const;

const STILLS = [PlanStill, CaptureStill, FollowStill];
/** Where each moment sits on the chat's timeline (percent), with the chat itself at 38%. */
const TIMELINE = [14, 62, 90];

function LoopStep({
  s,
  i,
  onActive,
}: {
  s: (typeof LOOP)[number];
  i: number;
  onActive: (i: number) => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const inView = useInView(ref, { margin: '-45% 0px -45% 0px' });
  useEffect(() => {
    if (inView) onActive(i);
  }, [inView, i, onActive]);
  const Still = STILLS[i];
  return (
    <li ref={ref} className="flex flex-col justify-center gap-8 lg:min-h-[82vh]">
      <div>
        <p className="text-[14px] font-semibold text-accent">{s.when}</p>
        <h3 className="mt-2 text-[30px] leading-[1.08] tracking-[-0.03em] md:text-[40px]">
          {s.title}
        </h3>
        <p className="mt-4 max-w-xl text-[16.5px] leading-relaxed text-muted">{s.copy}</p>
        <ul className="mt-6 flex flex-col gap-2.5">
          {s.points.map(([I, t]) => (
            <li key={t} className="flex items-start gap-2.5 text-[14.5px]">
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-surface-2">
                <I size={13} aria-hidden="true" />
              </span>
              {t}
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0 lg:hidden">
        <Still />
      </div>
    </li>
  );
}

export function SiteLoop() {
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  const onActive = useCallback((i: number) => setActive(i), []);
  const Still = STILLS[active];
  return (
    <section id="how" className="scroll-mt-28 bg-[#f6f9ff] dark:bg-transparent">
      <div className="mx-auto max-w-6xl px-6 pt-20 md:pt-28">
        <div className="grid gap-16 pb-20 md:pb-28 lg:grid-cols-[0.92fr_1.08fr] lg:gap-16">
          <ol className="flex flex-col gap-20 lg:gap-0">
            {LOOP.map((s, i) => (
              <LoopStep key={s.when} s={s} i={i} onActive={onActive} />
            ))}
          </ol>
          <div className="hidden lg:block">
            <div className="sticky top-[12vh] flex h-[76vh] flex-col justify-center">
              {/* The chat's timeline: where you are relative to the conversation. */}
              <div className="relative mb-8 h-14" aria-hidden="true">
                <span className="absolute inset-x-0 top-[26px] h-px bg-line-strong" />
                <span className="absolute left-[38%] top-[14px] grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full bg-surface-2 ring-1 ring-line-strong">
                  <Coffee size={12} />
                </span>
                <span className="absolute left-[38%] top-[44px] -translate-x-1/2 text-[11.5px] text-faint">
                  The chat
                </span>
                {TIMELINE.map((p, i) => (
                  <span
                    key={p}
                    className={cn(
                      'absolute top-[22px] h-[9px] w-[9px] -translate-x-1/2 rounded-full transition-colors duration-500',
                      i <= active ? 'bg-fg' : 'bg-line-strong',
                    )}
                    style={{ left: `${p}%` }}
                  />
                ))}
                <motion.span
                  className="absolute top-0 -translate-x-1/2 whitespace-nowrap rounded-full bg-fg px-2.5 py-1 text-[12px] font-semibold tabular-nums text-bg"
                  animate={{ left: `${TIMELINE[active]}%` }}
                  initial={false}
                  transition={
                    reduce ? { duration: 0 } : { type: 'spring', stiffness: 160, damping: 22 }
                  }
                >
                  {LOOP[active].mark}
                </motion.span>
              </div>
              <div className="relative">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={active}
                    initial={
                      reduce ? false : { opacity: 0, y: 24, scale: 0.97, filter: 'blur(10px)' }
                    }
                    animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                    exit={
                      reduce ? undefined : { opacity: 0, y: -16, scale: 0.98, filter: 'blur(8px)' }
                    }
                    transition={{ duration: 0.5, ease }}
                    className="bezel"
                  >
                    <Still />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ people */

/* A still of the map, built from one set of angles so every face sits in its own circle's slice. */
const SLICES = [
  { from: -150, to: -30, color: '#1f9e8a', tint: 'color-mix(in srgb, #1f9e8a 15%, transparent)' },
  {
    from: -30,
    to: 90,
    color: 'var(--accent)',
    tint: 'color-mix(in srgb, var(--accent) 13%, transparent)',
  },
  {
    from: 90,
    to: 210,
    color: 'var(--warn-mark)',
    tint: 'color-mix(in srgb, #c98a00 15%, transparent)',
  },
];
const MAP_PEOPLE = [
  { n: 'Sam Kim', s: 0, a: -120, r: 0.42 },
  { n: 'Daniel Osei', s: 0, a: -85, r: 0.42 },
  { n: 'Priya Shah', s: 0, a: -50, r: 0.66 },
  { n: 'Maya Patel', s: 1, a: -5, r: 0.42 },
  { n: 'Jordan Lee', s: 1, a: 30, r: 0.42 },
  { n: 'Nina Okafor', s: 1, a: 65, r: 0.88 },
  { n: 'Leo Martins', s: 2, a: 115, r: 0.66 },
  { n: 'Hana Sato', s: 2, a: 150, r: 0.66 },
  { n: 'Grace Chen', s: 2, a: 185, r: 0.42 },
];
const at = (a: number, r: number) => ({
  x: r * 90 * Math.cos((a * Math.PI) / 180),
  y: r * 90 * Math.sin((a * Math.PI) / 180),
});
/** Links drawn between real faces: an intro, an event, someone met through someone. */
const MAP_LINKS: [string, string][] = [
  ['Sam Kim', 'Priya Shah'],
  ['Maya Patel', 'Jordan Lee'],
  ['Priya Shah', 'Grace Chen'],
];
function MiniMap() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.45 });
  const go = reduce || seen;
  const pos = (n: string) => {
    const p = MAP_PEOPLE.find((x) => x.n === n)!;
    return at(p.a, p.r);
  };
  const arc = (r: number, d: number) => {
    const { x, y } = at(d, r / 90);
    return `${x} ${y}`;
  };
  const t = (delay: number, duration = 0.8) =>
    reduce ? { duration: 0 } : { duration, delay, ease };
  return (
    <div
      ref={ref}
      className="card relative aspect-square w-full overflow-hidden bg-[color-mix(in_srgb,var(--surface-2)_55%,var(--surface))]"
    >
      {/* A slow sweep, like the map is listening. */}
      <div
        className="absolute inset-[4%] animate-[sweep_14s_linear_infinite] rounded-full bg-[conic-gradient(from_0deg,transparent_0deg,transparent_290deg,color-mix(in_srgb,var(--ai-ink)_16%,transparent)_360deg)] motion-reduce:hidden"
        aria-hidden="true"
      />
      <svg
        viewBox="-100 -100 200 200"
        className="absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {SLICES.map((sl, i) => (
          <motion.path
            key={sl.from}
            d={`M ${arc(16, sl.from)} L ${arc(92, sl.from)} A 92 92 0 0 1 ${arc(92, sl.to)} L ${arc(16, sl.to)} A 16 16 0 0 0 ${arc(16, sl.from)} Z`}
            fill={sl.tint}
            stroke="var(--surface)"
            strokeWidth="1.2"
            initial={reduce ? false : { opacity: 0 }}
            animate={go ? { opacity: 1 } : undefined}
            transition={t(0.15 + i * 0.12, 1)}
          />
        ))}
        {[0.42, 0.66, 0.88].map((r, i) => (
          <motion.circle
            key={r}
            r={r * 90}
            fill="none"
            stroke="var(--line-strong)"
            strokeWidth="0.4"
            initial={reduce ? false : { pathLength: 0, opacity: 0 }}
            animate={go ? { pathLength: 1, opacity: 1 } : undefined}
            transition={t(i * 0.1, 1.2)}
          />
        ))}
        {MAP_LINKS.map(([a, b], i) => {
          const p = pos(a);
          const q = pos(b);
          const mx = (p.x + q.x) / 2;
          const my = (p.y + q.y) / 2;
          return (
            <motion.path
              key={a + b}
              d={`M ${p.x} ${p.y} Q ${mx * 0.6} ${my * 0.6} ${q.x} ${q.y}`}
              fill="none"
              stroke="var(--fg)"
              strokeOpacity="0.55"
              strokeWidth="0.9"
              strokeLinecap="round"
              initial={reduce ? false : { pathLength: 0 }}
              animate={go ? { pathLength: 1 } : undefined}
              transition={t(1.4 + i * 0.2, 0.9)}
            />
          );
        })}
      </svg>
      <span className="absolute left-1/2 top-1/2 grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-fg text-[12px] font-semibold text-bg shadow-[0_0_0_4px_var(--surface)]">
        <span
          className="absolute inset-0 animate-[halo_2.8s_ease-out_infinite] rounded-full bg-fg motion-reduce:hidden"
          aria-hidden="true"
        />
        <span className="relative">You</span>
      </span>
      {MAP_PEOPLE.map((p, i) => {
        const { x, y } = at(p.a, p.r);
        return (
          <motion.span
            key={p.n}
            title={p.n}
            className="absolute flex rounded-full"
            style={{
              x: '-50%',
              y: '-50%',
              boxShadow: `0 0 0 2px var(--surface), 0 0 0 3.5px ${SLICES[p.s].color}`,
            }}
            initial={reduce ? false : { left: '50%', top: '50%', scale: 0.2, opacity: 0 }}
            animate={
              go
                ? { left: `${50 + x / 2}%`, top: `${50 + y / 2}%`, scale: 1, opacity: 1 }
                : undefined
            }
            transition={
              reduce
                ? { duration: 0 }
                : { type: 'spring', stiffness: 90, damping: 14, delay: 0.35 + i * 0.07 }
            }
          >
            <Face name={p.n} size={30} />
          </motion.span>
        );
      })}
    </div>
  );
}

export function SitePeople() {
  const reduce = useReducedMotion();
  return (
    <section id="people" className="scroll-mt-28 bg-surface">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-6 py-20 md:grid-cols-[1fr_1fr] md:gap-16 md:py-28">
        <div>
          <h2 className="text-[34px] leading-[1.05] tracking-[-0.03em] md:text-[52px]">
            Your network, minus the guilt.
          </h2>
          <p className="mt-4 max-w-lg text-[17px] leading-relaxed text-muted">
            Grid remembers who you met, where, and what you owe them, so nobody slips through the
            cracks. The map shows the shape of it, built only from what you’ve logged.
          </p>
          <ul className="mt-8 flex flex-col gap-4">
            {[
              [
                CalendarClock,
                'Needs you',
                'Promises, thank-yous and chats coming up, most urgent first.',
              ],
              [
                Clock,
                'Due for a check-in',
                'People past the rhythm you set, with a one-tap check-in.',
              ],
              [Waypoints, 'Connectors', 'Who bridges your circles, and who should meet whom.'],
              [
                Sparkles,
                'One-sentence logging',
                '“Met Lena and Tom at the meetup yesterday.” Grid files the rest.',
              ],
            ].map(([I, t, d]) => {
              const Icon = I as typeof Clock;
              return (
                <li key={t as string} className="flex gap-3">
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-2">
                    <Icon size={15} aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-[15px] font-semibold">{t as string}</span>
                    <span className="block text-[14px] leading-snug text-muted">{d as string}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="relative mx-auto w-full max-w-[460px]">
          <MiniMap />
          <motion.div
            initial={reduce ? false : { opacity: 0, x: -24, y: 12 }}
            whileInView={{ opacity: 1, x: 0, y: 0 }}
            viewport={{ once: true, amount: 0.8 }}
            transition={{ duration: 0.8, delay: 1.6, ease }}
            className="card absolute -bottom-6 -left-4 w-[250px] p-3.5 shadow-[var(--shadow-float)] md:-left-10"
          >
            <div className="flex items-center gap-2.5">
              <Face name="Sam Kim" size={28} />
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold">Sam Kim</p>
                <p className="text-[11.5px] text-muted">Needs you</p>
              </div>
            </div>
            <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-warn-soft px-2 py-0.5 text-[11.5px] font-semibold text-warn dark:text-[#e8c06a]">
              <Send size={11} aria-hidden="true" /> Follow-up not sent
            </p>
            <p className="mt-1.5 text-[12.5px] leading-snug">Thank Sam for your chat</p>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ AI with receipts */

const NOTES = [
  'Sam said show the decisions behind a project, not just screens.',
  'Loved my side project, said it shows initiative.',
  'I’ll send the two projects I’m choosing between by Friday.',
];
const DRAFT: { text: string; src: number | null; kind: 'learned' | 'next' }[] = [
  { text: 'Show the decisions behind a project, not just the screens.', src: 0, kind: 'learned' },
  { text: 'Side projects read as initiative. Keep yours in.', src: 1, kind: 'learned' },
  { text: 'Send Sam the two projects by Friday.', src: 2, kind: 'next' },
  { text: 'Sam will introduce you to a hiring manager.', src: null, kind: 'learned' },
];

function Receipts() {
  const reduce = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const src = useRef<(HTMLSpanElement | null)[]>([]);
  const lines = useRef<(HTMLButtonElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const [held, setHeld] = useState(false);
  const [path, setPath] = useState<string | null>(null);
  const inView = useInView(box, { amount: 0.4 });

  useEffect(() => {
    if (reduce || held || !inView) return;
    const t = window.setTimeout(() => setActive((a) => (a + 1) % DRAFT.length), 3000);
    return () => window.clearTimeout(t);
  }, [active, held, inView, reduce]);

  const measure = useCallback(() => {
    const b = box.current;
    const d = lines.current[active];
    const si = DRAFT[active].src;
    const s = si == null ? null : src.current[si];
    if (!b || !d || !s) return setPath(null);
    const B = b.getBoundingClientRect();
    const S = s.getBoundingClientRect();
    const D = d.getBoundingClientRect();
    const side = D.left > S.right - 8;
    if (side) {
      const x1 = S.right - B.left + 6;
      const y1 = S.top + S.height / 2 - B.top;
      const x2 = D.left - B.left - 2;
      const y2 = D.top + D.height / 2 - B.top;
      const k = (x2 - x1) * 0.55;
      setPath(`M ${x1} ${y1} C ${x1 + k} ${y1}, ${x2 - k} ${y2}, ${x2} ${y2}`);
    } else {
      // Stacked: run down the left gutter so the thread never crosses the notes.
      const ys = S.top + Math.min(S.height, 24) / 2 - B.top;
      const yd = D.top + D.height / 2 - B.top;
      setPath(`M ${S.left - B.left - 3} ${ys} H 9 V ${yd} H ${D.left - B.left - 2}`);
    }
  }, [active]);

  useLayoutEffect(() => {
    measure();
    const b = box.current;
    if (!b) return;
    const ro = new ResizeObserver(measure);
    ro.observe(b);
    return () => ro.disconnect();
  }, [measure]);

  const cur = DRAFT[active];
  return (
    <div className="card overflow-hidden">
      <div
        className="flex items-center gap-1.5 border-b border-line px-4 py-2.5"
        aria-hidden="true"
      >
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-2.5 w-2.5 rounded-full bg-line-strong" />
        ))}
        <span className="ml-2 text-[12px] text-faint">Check Grid’s draft</span>
      </div>
      <div
        ref={box}
        className="relative grid sm:grid-cols-[0.9fr_1.1fr]"
        onMouseEnter={() => setHeld(true)}
        onMouseLeave={() => setHeld(false)}
      >
        <svg
          className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <AnimatePresence>
            {path && (
              <motion.path
                key={`${active}-${path}`}
                d={path}
                fill="none"
                stroke="var(--ai-ink)"
                strokeWidth="1.6"
                strokeLinecap="round"
                initial={reduce ? false : { pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                transition={{ duration: 0.6, ease }}
              />
            )}
          </AnimatePresence>
        </svg>
        <div className="border-line p-5 max-sm:border-b sm:border-r">
          <p className="text-[12px] font-semibold text-muted">Your notes, as you typed them</p>
          <p className="mt-3 text-[14.5px] leading-[1.8]">
            {NOTES.map((n, i) => (
              <span key={i}>
                <span
                  ref={(el) => {
                    src.current[i] = el;
                  }}
                  className={cn(
                    'rounded-[4px] px-0.5 transition-[background-color,box-shadow] duration-300 [box-decoration-break:clone]',
                    cur.src === i && 'bg-ai-mark shadow-[0_0_0_1px_var(--ai-line)]',
                  )}
                >
                  {n}
                </span>{' '}
              </span>
            ))}
          </p>
          <AnimatePresence>
            {cur.src == null && (
              <motion.p
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-warn-soft px-2.5 py-1 text-[12px] font-semibold text-warn dark:text-[#e8c06a]"
              >
                <CircleAlert size={12} aria-hidden="true" /> Nothing here says that
              </motion.p>
            )}
          </AnimatePresence>
        </div>
        <div className="card-insight rounded-none border-0 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] font-semibold text-muted">Grid’s draft</p>
            <Drafted />
          </div>
          <ul className="mt-3 flex flex-col gap-1.5">
            {DRAFT.map((d, i) => (
              <li key={d.text}>
                <button
                  ref={(el) => {
                    lines.current[i] = el;
                  }}
                  type="button"
                  aria-pressed={active === i}
                  onClick={() => {
                    setActive(i);
                    setHeld(true);
                  }}
                  onFocus={() => {
                    setActive(i);
                    setHeld(true);
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={cn(
                    'flex w-full flex-col items-start gap-1 rounded-field px-2.5 py-2 text-left transition-[background-color,box-shadow,opacity] duration-300',
                    active === i
                      ? 'bg-surface shadow-[0_0_0_1px_var(--ai-line)]'
                      : 'opacity-70 hover:opacity-100',
                  )}
                >
                  <span className="flex items-start gap-2 text-[14px] leading-snug">
                    {d.kind === 'next' ? (
                      <span className="mt-px rounded-full bg-fg px-1.5 py-px text-[10.5px] font-semibold text-bg">
                        Yours
                      </span>
                    ) : (
                      <Check size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                    )}
                    {d.text}
                  </span>
                  {d.src == null ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-semibold text-warn dark:text-[#e8c06a]">
                      <CircleAlert size={10} aria-hidden="true" /> Not found in your notes
                    </span>
                  ) : (
                    <FromNotes />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="border-t border-line px-5 py-3 text-[12.5px] text-muted">
        Pick any line to see the words it came from.
      </p>
    </div>
  );
}

export function SiteAI() {
  return (
    <section id="ai" className="scroll-mt-28">
      <div className="mx-auto max-w-6xl px-6 py-20 md:py-28">
        <div className="grid items-center gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
          <div>
            <h2 className="text-[34px] leading-[1.05] tracking-[-0.03em] md:text-[52px]">
              AI with receipts.
            </h2>
            <p className="mt-4 max-w-lg text-[17px] leading-relaxed text-muted">
              Violet means Grid wrote it. Everything else is you. Every line Grid drafts points back
              to the words it came from, and anything it can’t trace gets flagged before you save.
            </p>
            <div className="mt-8 flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <Drafted />
                <span className="text-[14.5px]">Grid wrote this, from your notes</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="inline-flex h-6 items-center gap-1 rounded-full bg-surface-2 px-2 text-[11.5px] font-semibold text-muted">
                  <PenLine size={11} aria-hidden="true" /> Edited by you
                </span>
                <span className="text-[14.5px]">Grid wrote it, you changed it</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2 text-[11.5px] font-semibold text-fg">
                  Yours
                </span>
                <span className="text-[14.5px]">Your own words, untouched</span>
              </div>
            </div>
          </div>
          <div className="bezel">
            <Receipts />
          </div>
        </div>
        <ul
          className="mt-16 grid gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-2 lg:grid-cols-4"
          onPointerMove={(e) => {
            const li = (e.target as HTMLElement).closest('li');
            if (!li) return;
            const r = li.getBoundingClientRect();
            li.style.setProperty('--x', `${e.clientX - r.left}px`);
            li.style.setProperty('--y', `${e.clientY - r.top}px`);
          }}
        >
          {[
            [
              Send,
              'You always hit send.',
              'Drafts are copy-only. Grid never emails, DMs or posts for you.',
            ],
            [
              Quote,
              'Every line has a source.',
              'Summaries point to your notes. Anything untraceable gets flagged.',
            ],
            [
              Lock,
              'Your notes stay yours.',
              'Private by default, and never used to train AI models.',
            ],
            [ShieldCheck, 'Only what you tell it.', 'No inbox, no calendar, no profile scraping.'],
          ].map(([I, t, d]) => {
            const Icon = I as typeof Send;
            return (
              <li key={t as string} className="group relative bg-surface p-5 [--x:50%] [--y:0%]">
                <span
                  className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 [background:radial-gradient(260px_circle_at_var(--x)_var(--y),color-mix(in_srgb,var(--ai-ink)_11%,transparent),transparent_70%)] group-hover:opacity-100"
                  aria-hidden="true"
                />
                <span className="relative grid h-9 w-9 place-items-center rounded-full bg-surface-2 ring-1 ring-inset ring-line transition-colors group-hover:bg-ai-mark group-hover:text-ai-ink group-hover:ring-ai-line">
                  <Icon size={16} aria-hidden="true" />
                </span>
                <p className="relative mt-4 text-[16px] font-semibold">{t as string}</p>
                <p className="relative mt-1 text-[14px] leading-relaxed text-muted">
                  {d as string}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ close */

export function SiteFAQ({ items }: { items: string[][] }) {
  return (
    <section id="faq" className="scroll-mt-28">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-20 md:grid-cols-[1fr_2fr]">
        <h2 className="text-[30px] leading-tight tracking-[-0.03em]">FAQ</h2>
        <div className="max-w-2xl divide-y divide-line">
          {items.map(([q, a]) => (
            <details key={q} className="group py-4 first:pt-0">
              <summary className="flex cursor-pointer list-none items-start justify-between gap-6 text-[16.5px] font-medium">
                {q}
                <span
                  className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[15px] text-muted transition-transform group-open:rotate-45"
                  aria-hidden="true"
                >
                  +
                </span>
              </summary>
              <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SiteCTA() {
  const reduce = useReducedMotion();
  const { sx, sy, onPointerMove, onPointerLeave } = usePointer();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end end'] });
  const spread = useTransform(scrollYProgress, [0, 1], ['-0.06em', '-0.045em']);
  return (
    <section>
      <div className="mx-auto max-w-6xl px-4 py-20 md:px-6">
        <div
          ref={ref}
          className="relative isolate overflow-hidden rounded-[28px] border border-line px-6 py-16 text-center md:px-12 md:py-24"
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
        >
          <Backdrop sx={sx} sy={sy} />
          <p className="text-[16px] font-medium text-muted md:text-[18px]">
            Got a coffee chat coming up?
          </p>
          <motion.h2
            style={reduce ? undefined : { letterSpacing: spread }}
            className="mt-3 text-[clamp(56px,11vw,148px)] leading-[0.92]"
          >
            Show up ready.
          </motion.h2>
          <p className="mx-auto mt-6 max-w-md text-[16.5px] leading-relaxed text-muted">
            Add one person, plan one chat. Two minutes, free, and you can export everything any
            time.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <Button size="lg" variant="secondary" asChild>
              <Link href="/login?sample=1">Try our demo today</Link>
            </Button>
            <Button size="lg" className="sheen" asChild>
              <Link href="/login?mode=signup">
                Start free <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ footer */

export function SiteFooter() {
  return (
    <footer className="relative overflow-hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-8 px-6 pt-14">
        <div className="max-w-xs">
          <Brand className="text-[20px]" />
          <p className="mt-3 text-[14px] leading-relaxed text-muted">
            For anyone building a career through conversations: interviews, mentors and the network
            you’ll need later. The connection is just the beginning.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-14 gap-y-2.5 text-[14px]">
          {[
            ['#how', 'How it works'],
            ['/guides/how-to-prepare-for-a-coffee-chat', 'Guides'],
            ['#people', 'Your people'],
            ['/privacy', 'Privacy'],
            ['#ai', 'Grid AI'],
            ['/terms', 'Terms'],
          ].map(([href, label]) => (
            <Link key={href} href={href} className="text-muted transition-colors hover:text-fg">
              {label}
            </Link>
          ))}
        </nav>
      </div>
      {/* The wordmark, oversized and fading into the page. */}
      <div
        aria-hidden="true"
        className="pointer-events-none mt-8 flex select-none justify-center text-[min(24vw,290px)] text-[color-mix(in_srgb,var(--accent)_9%,var(--line))] [mask-image:linear-gradient(180deg,#000_35%,transparent_95%)]"
      >
        <Wordmark accent="color-mix(in srgb, var(--accent) 38%, transparent)" />
      </div>
      <p className="mx-auto max-w-6xl px-6 pb-8 text-[12.5px] text-faint">
        Grid never sends anything for you, and never trains AI on your notes.
      </p>
    </footer>
  );
}
