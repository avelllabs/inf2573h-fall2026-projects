'use client';
import { useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Check, ChevronDown, Circle } from 'lucide-react';
import { useWorkspace } from './workspace';
import { formatDate } from './app-parts';
import { SectionHead } from './ui/kit';
import { progressEvidence, type Habit } from '@/lib/habits';
import { cn, EASE_OUT } from '@/lib/utils';

/*
 * Your progress: what you have done, with receipts. It replaces Skills points. No totals, tiers or
 * scores: each habit is a plain "x of y" built from your own records, and every line opens the
 * record it came from. See lib/habits.ts for what counts.
 */
export function YourProgress() {
  const { state } = useWorkspace();
  const ev = useMemo(() => progressEvidence(state), [state]);
  const tz = state.profile.timezone;
  const date = (d: string) => formatDate(d, tz);
  const empty = !ev.habits.length && !ev.lead;

  return (
    <div className="flex flex-col gap-10">
      {empty && <Lead ev={ev} date={date} empty={empty} />}

      {ev.habits.length > 0 && (
        <section aria-labelledby="habits-title">
          <SectionHead
            id="habits-title"
            title="Habits that make chats count"
            aside="Oldest to newest, left to right"
          />
          <ul className="card divide-y divide-line overflow-hidden">
            {ev.habits.map((h) => (
              <HabitRow key={h.id} habit={h} date={date} />
            ))}
          </ul>
        </section>
      )}

      {ev.trying.length > 0 && (
        <section aria-labelledby="trying-title">
          <SectionHead
            id="trying-title"
            title="Still trying"
            aside="From your “try next time” notes"
          />
          <ul className="flex flex-wrap gap-2">
            {ev.trying.map((t) => (
              <li key={t.text}>
                <Link
                  href={t.href}
                  className="chip-surface inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-ui font-medium hover:border-accent"
                >
                  {t.text}
                  <span className="text-small font-normal text-muted">since {date(t.date)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-ui text-muted">
            These move up to “Doing what you said you’d try” when a later reflection marks them.{' '}
            <Link href="/app/learn" className="font-semibold text-accent">
              Rehearse one
            </Link>
          </p>
        </section>
      )}

      {ev.waiting.length > 0 && !empty && (
        <section aria-labelledby="waiting-title">
          <h2 id="waiting-title" className="text-body">
            Shows up as you go
          </h2>
          <ul className="mt-2 grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {ev.waiting.map((w) => (
              <li key={w.id} className="text-ui">
                <span className="font-semibold">{w.title}.</span>{' '}
                <span className="text-muted">{w.counts}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="max-w-[62ch] border-t border-line pt-4 text-small text-muted">
        Grid doesn’t score you or compare you with anyone. Everything here comes from your own
        notes, reflections and practice; delete one and it leaves this page too.
      </p>
    </div>
  );
}

/* ---------- The lead: one "try next" that later went well, shown as its two records ---------- */
function Lead({
  ev,
  date,
  empty,
}: {
  ev: ReturnType<typeof progressEvidence>;
  date: (d: string) => string;
  empty: boolean;
}) {
  const reduce = useReducedMotion();
  const lead = ev.lead;
  if (!lead) {
    return (
      <section className="card p-5 md:p-6">
        <h2 className="text-section">
          {empty ? 'Your progress starts with your first chat.' : 'Close one loop to see it here.'}
        </h2>
        <p className="mt-1.5 max-w-[60ch] text-ui text-muted">
          After a chat, pick one thing to try next time. When a later reflection says it went well,
          Grid shows the two side by side, with links to both.
        </p>
        <Link
          href={empty ? '/app/chats/new' : '/app/chats'}
          className="mt-4 inline-flex text-ui font-semibold text-accent"
        >
          {empty ? 'Plan a chat' : 'Reflect on a chat'}
        </Link>
      </section>
    );
  }
  const gap = Math.max(
    0,
    Math.round((Date.parse(lead.to.date) - Date.parse(lead.from.date)) / 86_400_000),
  );
  const stops = [
    {
      key: 'from',
      when: date(lead.from.date),
      said: `After ${lead.from.label}, you wrote`,
      quote: lead.tried,
      href: lead.from.href,
      done: false,
    },
    {
      key: 'to',
      when: date(lead.to.date),
      said: `${gap === 0 ? 'The same day' : `${gap} ${gap === 1 ? 'day' : 'days'} later`}, in ${lead.to.label}`,
      quote: lead.proof,
      href: lead.to.href,
      done: true,
    },
  ];
  return (
    <section className="card p-5 md:p-6" aria-labelledby="lead-title">
      <h2 id="lead-title" className="text-section leading-tight md:text-page">
        You said you’d try it. Then you did.
      </h2>
      <ol className="mt-5 flex flex-col gap-5">
        {stops.map((s, i) => (
          <motion.li
            key={s.key}
            className="relative pl-10"
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: i * 0.45, ease: EASE_OUT }}
          >
            {i === 0 && (
              // The thread from this record down to the next one.
              <motion.span
                aria-hidden="true"
                className="absolute -bottom-5 left-[11px] top-[30px] w-[2px] origin-top rounded-full bg-line-strong"
                initial={reduce ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.5, delay: 0.25, ease: EASE_OUT }}
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                'absolute left-0 top-0.5 grid size-6 place-items-center rounded-full',
                s.done ? 'bg-success text-bg' : 'border-2 border-line-strong bg-surface',
              )}
            >
              {s.done && <Check size={14} strokeWidth={3} />}
            </span>
            <Link href={s.href} className="group block">
              <span className="block text-small text-muted">
                <span className="sr-only">{s.done ? 'Went well: ' : 'Tried: '}</span>
                {s.said} · {s.when}
              </span>
              <span className="mt-0.5 block text-title font-semibold group-hover:text-accent md:text-section">
                “{s.quote}”
              </span>
            </Link>
          </motion.li>
        ))}
      </ol>
      {ev.proofs.length > 1 && (
        <div className="mt-5 border-t border-line pt-4">
          <p className="text-ui text-muted">
            {ev.proofs.length - 1 === 1 ? 'And once more:' : `And ${ev.proofs.length - 1} more:`}
          </p>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {ev.proofs.slice(1, 4).map((p) => (
              <li key={`${p.tried}:${p.to.date}`} className="text-ui">
                <Link href={p.to.href} className="hover:text-accent">
                  “{p.tried}”, then “{p.proof}” <span className="text-muted">in {p.to.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/* ---------- One habit: the claim, a mark per instance, and the receipts on demand ---------- */
function HabitRow({ habit: h, date }: { habit: Habit; date: (d: string) => string }) {
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  const id = useId();
  const n = h.instances.length;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="grid w-full grid-cols-[1fr_auto] items-center gap-x-5 gap-y-2.5 px-4 py-4 text-left hover:bg-fg/[0.025] md:grid-cols-[1fr_11rem_7.5rem_16px] md:px-5"
      >
        <span className="col-start-1 row-start-1 min-w-0">
          <span className="block text-body font-semibold">{h.title}</span>
          <span className="mt-0.5 block text-small text-muted">{h.counts}</span>
        </span>
        <span
          className="col-start-1 row-start-2 flex flex-wrap items-center gap-1 md:col-start-2 md:row-start-1"
          role="img"
          aria-label={`${h.ok} of ${n}, oldest first: ${h.instances.map((x) => (x.ok ? 'yes' : 'not yet')).join(', ')}`}
        >
          {h.instances.slice(-12).map((x, i) => (
            <span
              key={i}
              className={cn(
                'size-3 rounded-full',
                x.ok ? 'bg-accent' : 'border-[1.5px] border-line-strong',
              )}
            />
          ))}
        </span>
        <span className="col-start-2 row-start-1 flex flex-col items-end md:col-start-3">
          <span className="num text-section leading-none">
            {h.ok} <span className="text-ui font-medium text-muted">of {n}</span>
          </span>
          {h.better && (
            <span className="mt-1 text-caption font-semibold text-success">More often lately</span>
          )}
        </span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={cn(
            'col-start-2 row-start-2 shrink-0 justify-self-end text-faint transition-transform md:col-start-4 md:row-start-1',
            open && 'rotate-180',
          )}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: EASE_OUT }}
            className="overflow-hidden"
          >
            <ul className="flex flex-col gap-0.5 px-4 pb-4 md:px-5">
              {[...h.instances].reverse().map((x, i) => (
                <li key={i}>
                  <Link
                    href={x.href}
                    className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-fg/[0.03]"
                  >
                    {x.ok ? (
                      <Check size={15} className="mt-0.5 shrink-0 text-success" aria-label="Yes" />
                    ) : (
                      <Circle
                        size={15}
                        className="mt-0.5 shrink-0 text-faint"
                        aria-label="Not yet"
                      />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block text-ui">{x.text}</span>
                      <span className="block text-small text-muted">
                        {x.detail} · {date(x.date)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

/* ---------- The way in: a live preview of the progress page, for the Learn rail ---------- */
/**
 * Shows real evidence, not a bare link: the newest "try next" that went well, then up to three
 * habits as dots and counts. The whole card is one link, so it is a large, obvious target.
 */
export function ProgressPeek() {
  const { state } = useWorkspace();
  const ev = useMemo(() => progressEvidence(state), [state]);
  // The lead already speaks for "Doing what you said you'd try"; show the other habits.
  const rows = ev.habits.filter((h) => !(ev.lead && h.id === 'tried')).slice(0, 3);
  const empty = !ev.lead && !ev.habits.length;
  const total = ev.habits.length;
  return (
    // Only the footer link reacts to hover; the card itself is a plain surface.
    <section aria-labelledby="peek-title">
      <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
        <h2 id="peek-title" className="text-section">
          Your progress
        </h2>
        <span className="text-small text-muted">From your own notes</span>
      </div>
      <div className="@container card p-4">
        {ev.lead && (
          <div className="flex items-center gap-3 rounded-xl bg-success/10 px-3.5 py-3">
            <span
              aria-hidden="true"
              className="grid size-6 shrink-0 place-items-center rounded-full bg-success text-bg"
            >
              <Check size={14} strokeWidth={3} />
            </span>
            <p className="text-ui leading-snug">
              You said you’d try {/* Non-breaking hyphens keep "follow-ups" on one line. */}
              <span className="font-semibold">“{ev.lead.tried.replace(/-/g, '\u2011')}”</span>. Then
              you did.
            </p>
          </div>
        )}
        {/* The habits as small tiles side by side, so the card stays short. */}
        {rows.length > 0 && (
          <ul className="mt-3 grid grid-cols-1 gap-2 @min-[520px]:grid-cols-3">
            {rows.map((h) => (
              <li key={h.id} className="rounded-xl bg-surface-2/60 px-3.5 py-3">
                <p className="truncate text-small font-medium">{h.title}</p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-[3px]" aria-hidden="true">
                    {h.instances.slice(-6).map((x, i) => (
                      <span
                        key={i}
                        className={cn(
                          'size-2 rounded-full',
                          x.ok ? 'bg-accent' : 'border-[1.5px] border-line-strong',
                        )}
                      />
                    ))}
                  </span>
                  <span className="text-small tabular-nums">
                    <span className="font-semibold">{h.ok}</span>
                    <span className="text-muted"> of {h.instances.length}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        {empty && (
          <p className="px-1 text-ui text-muted">
            After a chat, note one thing to try next time. When a later chat shows you did it, it
            shows up here, with the proof.
          </p>
        )}
        {/* Only the button reacts to hover. */}
        <div className="mt-3 flex justify-end">
          <Link
            href="/app/learn?tab=progress"
            className="group inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-small font-semibold text-accent transition-colors hover:bg-accent-soft hover:text-accent-strong"
          >
            {empty
              ? 'How progress works'
              : total > rows.length + (ev.lead ? 1 : 0)
                ? `See all ${total} habits`
                : 'See your progress'}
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
