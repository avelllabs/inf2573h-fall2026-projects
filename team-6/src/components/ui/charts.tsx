'use client';
import { useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

/* Small, animated, gradient-filled charts. Blue to violet, matching the feature card. */

const STOPS = (
  <>
    <stop offset="0%" stopColor="var(--accent)" />
    <stop offset="100%" stopColor="#7c6cff" />
  </>
);

/** Smooth area chart with a gradient fill and a drawn-in line. */
export function AreaSpark({
  values,
  height = 96,
  className,
  label,
}: {
  values: number[];
  height?: number;
  className?: string;
  label: string;
}) {
  const id = useId();
  const reduce = useReducedMotion();
  const w = 100,
    h = 100;
  const max = Math.max(1, ...values);
  const pts = values.map(
    (v, i) => [(i / Math.max(1, values.length - 1)) * w, h - (v / max) * (h - 12) - 4] as const,
  );
  // Catmull-Rom to bezier for a soft curve.
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i],
      p1 = pts[i],
      p2 = pts[i + 1],
      p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0]} ${c1[1]}, ${c2[0]} ${c2[1]}, ${p2[0]} ${p2[1]}`;
  }
  const area = `${d} L ${w} ${h} L 0 ${h} Z`;
  const last = pts[pts.length - 1];
  return (
    <div className={cn('relative w-full', className)} style={{ height }}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
        className="block h-full w-full overflow-visible"
      >
        <defs>
          <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#7c6cff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${id}-line`} x1="0" y1="0" x2="1" y2="0">
            {STOPS}
          </linearGradient>
          <clipPath id={`${id}-reveal`}>
            <motion.rect
              x="0"
              y="-10"
              height={h + 20}
              initial={reduce ? { width: w } : { width: 0 }}
              animate={{ width: w }}
              transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
            />
          </clipPath>
        </defs>
        <g clipPath={`url(#${id}-reveal)`}>
          <path d={area} fill={`url(#${id}-fill)`} />
          <path
            d={d}
            fill="none"
            stroke={`url(#${id}-line)`}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      </svg>
      <motion.span
        aria-hidden="true"
        className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-white shadow-[0_0_0_4px_var(--accent-soft)]"
        style={{ left: `${last[0]}%`, top: `${last[1]}%` }}
        initial={reduce ? false : { scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 1, type: 'spring', stiffness: 400, damping: 20 }}
      />
    </div>
  );
}

/** Semi-circular gauge with a gradient arc. value is 0..1. */
export function Gauge({
  value,
  size = 160,
  label,
  children,
}: {
  value: number;
  size?: number;
  label: string;
  children?: React.ReactNode;
}) {
  const id = useId();
  const reduce = useReducedMotion();
  const r = 42,
    cx = 50,
    cy = 52;
  const start = Math.PI,
    end = 0;
  const arc = (t: number) => {
    const a = start + (end - start) * t;
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  };
  const [sx, sy] = arc(0),
    [ex, ey] = arc(1);
  const path = `M ${sx} ${sy} A ${r} ${r} 0 0 1 ${ex} ${ey}`;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative mx-auto" style={{ width: size, height: size * 0.62 }}>
      <svg
        viewBox="0 0 100 60"
        className="block h-full w-full overflow-visible"
        role="img"
        aria-label={label}
      >
        <defs>
          <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="0">
            {STOPS}
          </linearGradient>
        </defs>
        <path d={path} fill="none" stroke="var(--line)" strokeWidth={9} strokeLinecap="round" />
        {Array.from({ length: 21 }, (_, i) => {
          const [x1, y1] = arc(i / 20);
          const a = start + (end - start) * (i / 20);
          const x2 = cx + (r - 8) * Math.cos(a),
            y2 = cy - (r - 8) * Math.sin(a);
          const x3 = cx + (r - 11) * Math.cos(a),
            y3 = cy - (r - 11) * Math.sin(a);
          return (
            <line
              key={i}
              x1={x2}
              y1={y2}
              x2={x3}
              y2={y3}
              stroke={i / 20 <= v ? 'var(--accent)' : 'var(--line-strong)'}
              strokeOpacity={i / 20 <= v ? 0.6 : 0.4}
              strokeWidth={i % 5 === 0 ? 1.2 : 0.7}
              aria-hidden="true"
              data-x={x1 + y1}
            />
          );
        })}
        <motion.path
          d={path}
          fill="none"
          stroke={`url(#${id}-g)`}
          strokeWidth={9}
          strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: v }}
          transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">{children}</div>
    </div>
  );
}

/** Dot matrix: one dot per day, rows are weekdays, columns are weeks. Hover or focus a dot for the date and count. */
export function DotMatrix({
  values,
  weeks = 12,
  label,
  className,
  endsAt,
  onHover,
  size = 'md',
}: {
  values: number[];
  weeks?: number;
  label: string;
  className?: string;
  endsAt: number;
  onHover?: (info: { date: Date; count: number } | null) => void;
  size?: 'sm' | 'md';
}) {
  const reduce = useReducedMotion();
  const days = values.slice(-weeks * 7);
  const max = Math.max(1, ...days);
  const dateFor = (i: number) => new Date(endsAt - (days.length - 1 - i) * 86400000);
  return (
    <div
      role="img"
      aria-label={label}
      className={cn('grid w-fit', size === 'sm' ? 'gap-[5px]' : 'gap-1.5', className)}
      style={{
        gridTemplateColumns: `repeat(${weeks}, ${size === 'sm' ? 12 : 16}px)`,
        gridAutoFlow: 'column',
        gridTemplateRows: `repeat(7, ${size === 'sm' ? 12 : 16}px)`,
      }}
    >
      {days.map((v, i) => {
        const on = v > 0;
        const strength = v / max;
        const date = dateFor(i);
        const title = `${date.toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })} · ${v ? `${v} ${v === 1 ? 'activity' : 'activities'}` : 'quiet'}`;
        return (
          <motion.span
            key={i}
            title={title}
            onMouseEnter={() => onHover?.({ date, count: v })}
            onMouseLeave={() => onHover?.(null)}
            className="h-full w-full cursor-default rounded-full transition-transform duration-150 hover:scale-125"
            initial={reduce ? false : { scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{
              delay: Math.min(1, i * 0.008),
              type: 'spring',
              stiffness: 300,
              damping: 24,
            }}
            style={{
              background: on
                ? `linear-gradient(135deg, var(--accent) 0%, #7c6cff 100%)`
                : 'transparent',
              opacity: on ? 0.45 + strength * 0.55 : 1,
              boxShadow: on ? undefined : 'inset 0 0 0 1.5px var(--line-strong)',
            }}
          />
        );
      })}
    </div>
  );
}

/** A big number with a small caption, Lisso-style. */
export function BigStat({
  value,
  caption,
  className,
  suffix,
}: {
  value: React.ReactNode;
  caption: string;
  className?: string;
  suffix?: string;
}) {
  return (
    <div className={className}>
      <p className="display-num text-hero leading-[0.95] text-fg md:text-hero">
        {value}
        {suffix && <span className="ml-1 text-page text-muted">{suffix}</span>}
      </p>
      <p className="mt-2 text-body text-muted">{caption}</p>
    </div>
  );
}
