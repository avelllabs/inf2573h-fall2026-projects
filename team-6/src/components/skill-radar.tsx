'use client';
import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useWorkspace } from './workspace';
import type { Workspace } from '@/lib/types';
import { cn, EASE_OUT } from '@/lib/utils';

/**
 * V1's "Skills by area" radar, counted from what V3 records. Each area counts real things you did
 * (sessions, debriefs, promises kept, intros, people, goals) against a target that marks "fluent".
 */
const COLORS = ['#f2c69a', '#e8a2b4', '#b6e0c6', '#c9b8f0', '#efd79a', '#b1d9d6'];

type Area = {
  id: string;
  label: string;
  unit: string;
  target: number;
  count: (w: Workspace) => number;
};

const AREAS: Area[] = [
  {
    id: 'practice',
    label: 'Practice',
    unit: 'practice sessions',
    target: 6,
    count: (w) => (w.practice_sessions || []).filter((x) => x.status === 'completed').length,
  },
  {
    id: 'reflection',
    label: 'Reflection',
    unit: 'debriefs and reflections',
    target: 8,
    count: (w) =>
      w.chats.filter((c) => c.status === 'debriefed').length +
      w.chats.filter((c) => c.reflection).length +
      (w.moments || []).filter((m) => m.reflection).length,
  },
  {
    id: 'followup',
    label: 'Follow-through',
    unit: 'promises kept and follow-ups sent',
    target: 8,
    count: (w) =>
      w.action_items.filter((a) => a.owner === 'me' && a.done).length +
      w.chats.filter((c) => c.follow_up_sent).length,
  },
  {
    id: 'connecting',
    label: 'Connecting',
    unit: 'introductions',
    target: 4,
    count: (w) =>
      (w.moments || []).filter(
        (m) => m.kind === 'intro' && (m.intro_status === 'connected' || m.intro_status === 'asked'),
      ).length,
  },
  {
    id: 'network',
    label: 'Network',
    unit: 'people',
    target: 15,
    count: (w) => w.people.length,
  },
  {
    id: 'learning',
    label: 'Learning',
    unit: 'goals and wins',
    target: 6,
    count: (w) =>
      (w.profile.learning?.goals.length || 0) +
      (w.moments || []).filter((m) => m.kind === 'win').length,
  },
];

type Value = Area & { got: number; pct: number; color: string };

function useValues(): Value[] {
  const { state } = useWorkspace();
  return AREAS.map((a, i) => {
    const got = Math.min(a.target, a.count(state));
    return { ...a, got, pct: got / a.target, color: COLORS[i] };
  });
}

/** The radar itself, shared by Learn and Home's Practice card. */
function RadarSvg({
  values,
  hover,
  setHover,
  className,
  labelSize = 14,
  labels = true,
}: {
  values: Value[];
  hover: string | null;
  setHover: (id: string | null) => void;
  className?: string;
  /** In viewBox units: a small chart needs bigger labels to stay readable. */
  labelSize?: number;
  /** Off: no names around the chart (a legend sits below instead), so the chart can fill the card. */
  labels?: boolean;
}) {
  const reduce = useReducedMotion();
  const size = 360;
  const c = size / 2;
  const R = 108;
  const n = values.length;
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, r: number) => [c + Math.cos(angle(i)) * r, c + Math.sin(angle(i)) * r];
  const poly = values.map((v, i) => pt(i, Math.max(0.06, v.pct) * R).join(',')).join(' ');
  const outer = values.map((_, i) => pt(i, R).join(',')).join(' ');
  // Frame the chart and its labels exactly, so nothing spills out of the card and no space is
  // wasted. The longest label ("Follow-through") is about 7 of its own font sizes wide.
  const padX = labels ? R + 24 + labelSize * 7 : R + 12;
  const padY = labels ? R + 22 + labelSize : R + 12;
  return (
    <svg
      viewBox={`${c - padX} ${c - padY} ${padX * 2} ${padY * 2}`}
      className={cn('mx-auto w-full', className)}
      role="img"
      aria-label={`Skills by area: ${values.map((v) => `${v.label} ${v.got} of ${v.target}`).join(', ')}`}
    >
      {[0.25, 0.5, 0.75, 1].map((k) => (
        <circle
          key={k}
          cx={c}
          cy={c}
          r={R * k}
          fill={k === 1 ? 'var(--surface-2)' : 'none'}
          fillOpacity={0.5}
          stroke="var(--line)"
        />
      ))}
      {values.map((_, i) => {
        const [x, y] = pt(i, R);
        return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="var(--line)" />;
      })}
      <polygon points={outer} fill="none" stroke="var(--line-strong)" strokeDasharray="3 5" />
      <motion.polygon
        points={poly}
        fill="var(--accent)"
        fillOpacity={0.1}
        stroke="var(--accent)"
        strokeWidth={1.5}
        strokeOpacity={0.6}
        initial={reduce ? false : { opacity: 0, scale: 0.6 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.8, ease: EASE_OUT }}
        style={{ transformOrigin: `${c}px ${c}px` }}
      />
      {values.map((v, i) => {
        const [x, y] = pt(i, Math.max(0.06, v.pct) * R);
        const [lx, ly] = pt(i, R + 20);
        return (
          <g key={v.id} onPointerEnter={() => setHover(v.id)} onPointerLeave={() => setHover(null)}>
            <circle
              cx={x}
              cy={y}
              r={hover === v.id ? 8 : 6}
              fill={v.color}
              stroke={v.pct >= 1 ? 'var(--accent)' : 'var(--card)'}
              strokeWidth={2.5}
              className="transition-[r]"
            />
            {labels && (
              <text
                x={lx}
                y={ly}
                textAnchor={Math.abs(lx - c) < 4 ? 'middle' : lx > c ? 'start' : 'end'}
                dominantBaseline="middle"
                fontSize={labelSize}
                fontWeight={hover === v.id ? 700 : 600}
                fill={hover === v.id ? 'var(--fg)' : 'var(--muted)'}
              >
                {v.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Learn's rail card. Front: the radar; hovering an area reads it out along the bottom. Tap the
 * card and it flips over to the same areas as progress bars; tap again to flip back.
 */
export function SkillRadar() {
  const reduce = useReducedMotion();
  const [hover, setHover] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const values = useValues();
  const strongest = [...values].sort((a, b) => b.pct - a.pct)[0];
  const weakest = [...values].sort((a, b) => a.pct - b.pct)[0];
  const h = values.find((v) => v.id === hover);
  const flip = () => setFlipped((f) => !f);
  const face =
    'card flex flex-col p-5 [backface-visibility:hidden] [grid-area:1/1] [-webkit-backface-visibility:hidden]';
  return (
    <section aria-labelledby="radar-title" className="[perspective:1200px]">
      <div className="mb-3 flex items-baseline justify-between gap-2 px-1">
        <h2 id="radar-title" className="text-section">
          Skills by area
        </h2>
        <button
          type="button"
          onClick={flip}
          className="text-small font-semibold text-muted hover:text-fg"
        >
          {flipped ? 'Show chart' : 'Show bars'}
        </button>
      </div>
      <motion.div
        role="button"
        tabIndex={0}
        aria-pressed={flipped}
        aria-label={flipped ? 'Show skills as a chart' : 'Show skills as progress bars'}
        onClick={flip}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            flip();
          }
        }}
        className="grid cursor-pointer rounded-card outline-none [transform-style:preserve-3d] focus-visible:ring-[3px] focus-visible:ring-accent/30"
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={reduce ? { duration: 0 } : { duration: 0.6, ease: EASE_OUT }}
      >
        {/* Front: the chart. */}
        <div className={face} aria-hidden={flipped}>
          <RadarSvg
            values={values}
            hover={hover}
            setHover={setHover}
            className="max-w-[220px]"
            labels={false}
          />
          <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-1">
            {values.map((v) => (
              <li
                key={v.id}
                onPointerEnter={() => setHover(v.id)}
                onPointerLeave={() => setHover(null)}
                className={cn(
                  'flex items-center gap-2 rounded-field px-1.5 py-0.5 text-small transition-colors',
                  hover === v.id ? 'bg-surface-2 font-semibold text-fg' : 'text-muted',
                )}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: v.color }}
                  aria-hidden="true"
                />
                {v.label}
              </li>
            ))}
          </ul>
          <p className="mt-2 min-h-[2.6em] text-small text-muted" aria-live="polite">
            {h ? (
              <>
                <strong className="text-fg">{h.label}</strong>: {h.got} of {h.target} {h.unit}
              </>
            ) : (
              <>
                Strongest in <strong className="text-fg">{strongest.label.toLowerCase()}</strong>.
                Most room to grow in{' '}
                <strong className="text-fg">{weakest.label.toLowerCase()}</strong>.
              </>
            )}
          </p>
        </div>
        {/* Back: the same areas as bars. */}
        <div className={cn(face, '[transform:rotateY(180deg)]')} aria-hidden={!flipped}>
          <ul className="flex flex-1 flex-col justify-center gap-1">
            {values.map((v, i) => (
              <li
                key={v.id}
                onPointerEnter={() => setHover(v.id)}
                onPointerLeave={() => setHover(null)}
                title={`${v.got} of ${v.target} ${v.unit}`}
                className={cn(
                  'flex items-center gap-2.5 rounded-field px-2 py-1.5 text-small transition-colors',
                  hover === v.id && 'bg-surface-2',
                )}
              >
                <span className="flex w-[112px] shrink-0 items-center gap-2 whitespace-nowrap font-medium">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: v.color }}
                    aria-hidden="true"
                  />
                  {v.label}
                </span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <motion.span
                    className="block h-full rounded-full"
                    style={{ background: v.color }}
                    initial={false}
                    animate={{ width: flipped ? `${v.pct * 100}%` : '0%' }}
                    transition={
                      reduce
                        ? { duration: 0 }
                        : { duration: 0.7, delay: flipped ? 0.3 + 0.05 * i : 0, ease: EASE_OUT }
                    }
                  />
                </span>
                <span className="w-10 shrink-0 text-right tabular-nums text-muted">
                  {v.got}/{v.target}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </motion.div>
    </section>
  );
}

/** Home's Practice card: the same areas as bars, compact, the weakest one marked. */
export function SkillBars() {
  const reduce = useReducedMotion();
  const values = useValues();
  const weakest = [...values].sort((a, b) => a.pct - b.pct)[0];
  // One colour, thin bars, quiet numbers: a readout, not a chart legend.
  return (
    <ul className="flex flex-col gap-3" aria-label="Skills by area">
      {values.map((v, i) => {
        const low = v.id === weakest.id;
        return (
          <li
            key={v.id}
            title={`${v.got} of ${v.target} ${v.unit}`}
            className="grid grid-cols-[104px_minmax(0,1fr)_40px] items-center gap-3 text-small"
          >
            <span className={cn('truncate', low ? 'font-semibold text-fg' : 'text-muted')}>
              {v.label}
            </span>
            <span className="h-1 overflow-hidden rounded-full bg-surface-2">
              <motion.span
                className={cn('block h-full rounded-full', low ? 'bg-warn' : 'bg-accent')}
                initial={{ width: 0 }}
                animate={{ width: `${v.pct * 100}%` }}
                transition={
                  reduce ? { duration: 0 } : { duration: 0.8, delay: 0.05 * i, ease: EASE_OUT }
                }
              />
            </span>
            <span className="text-right tabular-nums text-faint">
              {v.got}/{v.target}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** The area with the most room to grow, for one-line summaries. */
export function weakestArea(w: Workspace) {
  return [...AREAS]
    .map((a) => ({ label: a.label, pct: Math.min(a.target, a.count(w)) / a.target }))
    .sort((a, b) => a.pct - b.pct)[0].label;
}

/** The Skills tab: the radar and the bars side by side, hover linked between them. */
export function SkillOverview({ top }: { top?: React.ReactNode }) {
  const reduce = useReducedMotion();
  const [hover, setHover] = useState<string | null>(null);
  const values = useValues();
  const strongest = [...values].sort((a, b) => b.pct - a.pct)[0];
  const weakest = [...values].sort((a, b) => a.pct - b.pct)[0];
  return (
    <section aria-labelledby="overview-title">
      <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
        <h2 id="overview-title" className="text-section">
          Skills by area
        </h2>
        <span className="text-small text-muted">From what you’ve done</span>
      </div>
      <div className="card p-6">
        {top && <div className="mb-8">{top}</div>}
        <div className="grid items-center gap-8 md:grid-cols-[minmax(0,480px)_1fr]">
          <RadarSvg
            values={values}
            hover={hover}
            setHover={setHover}
            labelSize={12}
            className="w-full"
          />
          <div>
            <p className="text-ui text-muted">
              Strongest in <strong className="text-fg">{strongest.label.toLowerCase()}</strong>.
              Most room to grow in{' '}
              <strong className="text-fg">{weakest.label.toLowerCase()}</strong>.
            </p>
            <ul className="mt-4 flex flex-col gap-1">
              {values.map((v, i) => (
                <li
                  key={v.id}
                  onPointerEnter={() => setHover(v.id)}
                  onPointerLeave={() => setHover(null)}
                  title={`${v.got} of ${v.target} ${v.unit}`}
                  className={cn(
                    'flex items-center gap-3 rounded-field px-2.5 py-2 text-ui transition-colors',
                    hover === v.id && 'bg-surface-2',
                  )}
                >
                  <span className="flex w-[130px] shrink-0 items-center gap-2 whitespace-nowrap font-medium">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: v.color }}
                      aria-hidden="true"
                    />
                    {v.label}
                  </span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <motion.span
                      className="block h-full rounded-full"
                      style={{ background: v.color }}
                      initial={{ width: 0 }}
                      animate={{ width: `${v.pct * 100}%` }}
                      transition={
                        reduce
                          ? { duration: 0 }
                          : { duration: 0.8, delay: 0.05 * i, ease: EASE_OUT }
                      }
                    />
                  </span>
                  <span className="w-12 shrink-0 text-right text-small tabular-nums text-muted">
                    {v.got}/{v.target}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Home: the six areas as small tiles in one row, the one with most room to grow called out. */
export function SkillTiles() {
  const reduce = useReducedMotion();
  const values = useValues();
  const weakest = [...values].sort((a, b) => a.pct - b.pct)[0];
  return (
    <ul
      className="grid grid-cols-2 gap-2 @min-[480px]:grid-cols-3 @min-[680px]:grid-cols-6"
      aria-label="Skills by area"
    >
      {values.map((v, i) => {
        const low = v.id === weakest.id;
        return (
          <li
            key={v.id}
            title={`${v.got} of ${v.target} ${v.unit}`}
            className={cn('rounded-xl px-3 py-3', low ? 'bg-warn-soft' : 'bg-surface-2/70')}
          >
            <p
              className={cn('truncate text-caption font-medium', low ? 'text-warn' : 'text-muted')}
            >
              {v.label}
            </p>
            <p className="mt-1 text-body font-semibold tabular-nums">
              {v.got}
              <span className="text-small font-normal text-faint">/{v.target}</span>
            </p>
            <span className="mt-2 block h-1 overflow-hidden rounded-full bg-line/70">
              <motion.span
                className={cn('block h-full rounded-full', low ? 'bg-warn' : 'bg-accent')}
                initial={{ width: 0 }}
                animate={{ width: `${v.pct * 100}%` }}
                transition={
                  reduce ? { duration: 0 } : { duration: 0.8, delay: 0.05 * i, ease: EASE_OUT }
                }
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
