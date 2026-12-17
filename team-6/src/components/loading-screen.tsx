'use client';
import { SPARK } from './brand';
import { motion, useReducedMotion } from 'motion/react';
import { EASE_OUT } from '@/lib/utils';

/** Session flag set at login so the app shell knows to hold the splash until the workspace is ready. */
export const ENTERING_KEY = 'grid:entering';

const NODES: [number, number][] = [
  [78.4, 44.6],
  [42.3, 21.9],
  [23.6, 81.0],
];

/** Full-screen splash shown between logging in and the first screen of the app. */
/** `resume` picks up an already-visible splash (after navigation) without replaying its intro. */
export function LoadingScreen({ name, resume = false }: { name?: string; resume?: boolean }) {
  const still = !!useReducedMotion();
  const reduce = still || resume;
  const words = (name ? `Welcome back, ${name}` : 'Getting your network ready').split(' ');
  return (
    <motion.div
      role="status"
      aria-live="polite"
      aria-label="Loading your workspace"
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{
        opacity: 0,
        scale: 1.02,
        filter: 'blur(6px)',
        transition: { duration: 0.45, ease: EASE_OUT },
      }}
      className="fixed inset-0 z-[120] flex flex-col items-center justify-center gap-7 bg-bg"
    >
      <motion.div
        initial={reduce ? false : { scale: 0.6, opacity: 0, rotate: -12 }}
        animate={{ scale: 1, opacity: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 18 }}
        className="relative"
      >
        <motion.span
          aria-hidden="true"
          className="absolute inset-0 -z-10 rounded-[28px] bg-brand/30 blur-2xl"
        />
        {/* The Grid mark, drawn in: rings, then people, then the sparkle at the centre. */}
        <svg width={84} height={84} viewBox="0 0 120 120" aria-hidden="true">
          <rect width="120" height="120" rx="27" fill="var(--brand)" />
          {[
            { r: 24, o: 0.6 },
            { r: 42, o: 0.35 },
          ].map((g, i) => (
            <motion.circle
              key={g.r}
              cx="60"
              cy="60"
              r={g.r}
              fill="none"
              stroke="#fff"
              strokeWidth="5"
              strokeOpacity={g.o}
              initial={reduce ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.8, delay: 0.15 + i * 0.15, ease: 'easeInOut' }}
            />
          ))}
          {NODES.map(([cx, cy], i) => (
            <motion.circle
              key={i}
              cx={cx}
              cy={cy}
              r="7.5"
              fill="#fff"
              stroke="var(--brand)"
              strokeWidth="4"
              initial={reduce ? false : { scale: 0 }}
              animate={reduce ? { scale: 1 } : { scale: [0, 1.35, 1] }}
              transition={{ duration: 0.5, delay: 0.5 + i * 0.15, ease: EASE_OUT }}
              style={{ transformOrigin: `${cx}px ${cy}px` }}
            />
          ))}
          <motion.path
            d={SPARK}
            fill="#fff"
            initial={reduce ? false : { scale: 0, rotate: -90 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.95 }}
            style={{ transformOrigin: '60px 60px' }}
          />
        </svg>
      </motion.div>
      <div className="flex flex-col items-center gap-4 px-6 text-center">
        <p className="font-display text-page font-semibold tracking-[-0.02em] text-fg md:text-page">
          {words.map((w, i) => (
            <motion.span
              key={`${w}-${i}`}
              className="inline-block whitespace-pre"
              initial={reduce ? false : { opacity: 0, y: 12, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.55, delay: 0.35 + i * 0.07, ease: EASE_OUT }}
            >
              {w}
              {i < words.length - 1 ? ' ' : ''}
            </motion.span>
          ))}
        </p>
        <motion.p
          className="text-body text-muted"
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.75, duration: 0.4 }}
        >
          Loading your people, moments and next steps
        </motion.p>
        <div className="mt-1 h-1 w-48 overflow-hidden rounded-full bg-well" aria-hidden="true">
          <motion.span
            className="block h-full w-1/2 rounded-full bg-brand"
            initial={{ x: '-100%' }}
            animate={still ? { x: '50%' } : { x: ['-100%', '200%'] }}
            transition={
              still ? { duration: 0 } : { duration: 1.1, repeat: Infinity, ease: 'easeInOut' }
            }
          />
        </div>
      </div>
    </motion.div>
  );
}
