'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Check, Trophy } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useWorkspace } from './workspace';
import { TIERS, skillSummary, type SkillSource } from '@/lib/skills';
import { cn, EASE_OUT } from '@/lib/utils';

const BAR_COLORS = [
  '#f2c69a',
  '#e8a2b4',
  '#b6e0c6',
  '#c9b8f0',
  '#efd79a',
  '#b1d9d6',
  '#b9d3f2',
  '#f4c4a6',
  '#d6d9e4',
];

/**
 * Your skills as achievements, not a score: the level you've reached, the ladder of levels, and
 * what earned it. No points headline and no reach or ranking claims.
 */
export function SkillsCard({ footer }: { footer?: React.ReactNode }) {
  const { state } = useWorkspace();
  const s = skillSummary(state);
  return (
    <>
      <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
        <h2 id="skills-title" className="text-section">
          Your skills
        </h2>
        <Link
          className="inline-flex items-center gap-1 text-small font-semibold text-muted hover:text-fg"
          href="/app/learn?tab=progress"
        >
          Learn <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      </div>
      <div className="@container card p-6" data-tour="skills">
        <div className="flex items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
            <Trophy size={26} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-small text-muted">You’ve reached</p>
            <p className="text-page font-semibold leading-tight tracking-tight">{s.tier.label}</p>
          </div>
          {s.next && (
            <p className="hidden text-right text-small text-muted @min-[480px]:block">
              Next: <span className="font-semibold text-fg">{s.next.label}</span>
              <br />
              {s.toNext} more skills to go
            </p>
          )}
        </div>

        <SourceBar sources={s.sources} total={s.total} />
        {footer && <div className="mt-6">{footer}</div>}
      </div>
    </>
  );
}

/** What earned it, as one segmented bar; hover a segment to see the activity behind it. */
function SourceBar({ sources, total }: { sources: SkillSource[]; total: number }) {
  const reduce = useReducedMotion();
  const [hover, setHover] = useState<SkillSource | null>(null);
  const parts = sources.filter((x) => x.total > 0);
  if (!total) return null;
  return (
    <div className="mt-6">
      <p className="text-small font-medium text-muted">Earned from</p>
      <div
        className="mt-3 flex h-2.5 gap-1 overflow-hidden rounded-full"
        role="img"
        aria-label={`Earned from: ${parts.map((x) => `${x.label} ${x.count}`).join(', ')}`}
        onPointerLeave={() => setHover(null)}
      >
        {parts.map((x) => (
          <motion.span
            key={x.id}
            className="h-full cursor-default rounded-full"
            style={{ background: BAR_COLORS[sources.indexOf(x) % BAR_COLORS.length] }}
            initial={{ flexBasis: 0 }}
            animate={{
              flexBasis: `${(x.total / total) * 100}%`,
              opacity: hover && hover.id !== x.id ? 0.35 : 1,
            }}
            transition={reduce ? { duration: 0 } : { duration: 0.8, ease: EASE_OUT }}
            onPointerEnter={() => setHover(x)}
          />
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={hover?.id || 'hint'}
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          className="mt-2.5 h-4 text-small text-muted"
          aria-live="polite"
        >
          {hover ? (
            <>
              <strong className="text-fg">{hover.label}</strong> · {hover.count}
            </>
          ) : (
            'Hover the bar to see what earned each part'
          )}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

/** The full ladder for Learn: every level, what it takes, and how close the next one is. */
export function SkillLevels() {
  const { state } = useWorkspace();
  const s = skillSummary(state);
  const at = TIERS.indexOf(s.tier);
  return (
    <div className="@container">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <p className="text-ui font-semibold">Your level</p>
        <span className="text-small text-muted">
          {s.next ? `${s.toNext} more skills to ${s.next.label}` : 'Top level reached'}
        </span>
      </div>

      <ol className="grid gap-2 @min-[640px]:grid-cols-5">
        {TIERS.map((t, i) => {
          const done = i <= at;
          const current = i === at;
          const isNext = i === at + 1;
          return (
            <li
              key={t.id}
              aria-current={current ? 'step' : undefined}
              className={cn(
                'flex flex-col gap-2 rounded-xl px-4 py-4',
                current ? 'bg-accent-soft' : 'bg-surface-2/60',
              )}
            >
              <span
                className={cn(
                  'grid h-9 w-9 place-items-center rounded-full',
                  current
                    ? 'bg-accent text-accent-fg'
                    : done
                      ? 'bg-surface text-fg'
                      : 'bg-surface text-faint',
                )}
              >
                {done ? (
                  <Check size={16} strokeWidth={2.5} aria-hidden="true" />
                ) : (
                  <Trophy size={15} aria-hidden="true" />
                )}
              </span>
              <p
                className={cn(
                  'text-ui font-semibold',
                  current ? 'text-accent-strong dark:text-accent' : done ? 'text-fg' : 'text-muted',
                )}
              >
                {t.label}
              </p>
              <p className="text-small text-muted">
                {current
                  ? 'You’re here'
                  : done
                    ? 'Reached'
                    : isNext
                      ? `${s.toNext} more to go`
                      : `At ${t.at} skills`}
              </p>
              {isNext && (
                <span className="mt-auto block h-1.5 overflow-hidden rounded-full bg-surface">
                  <span
                    className="block h-full rounded-full bg-accent"
                    style={{ width: `${s.progress * 100}%` }}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
