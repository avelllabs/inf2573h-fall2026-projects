import { cn } from '@/lib/utils';

/**
 * Small flat scenes for empty states, in the same language as the practice illustrations: a few
 * rounded shapes in the accent colour, no outlines. Each is about 120×72 and sits beside the copy.
 */
export type EmptyScene = 'calendar' | 'feed' | 'people' | 'map' | 'notes' | 'spark';

const ink = 'var(--accent)';
const paper = 'var(--card)';
const faint = { fill: ink, opacity: 0.16 } as const;

function Person({
  x,
  y,
  s = 1,
  opacity = 1,
}: {
  x: number;
  y: number;
  s?: number;
  opacity?: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={ink} opacity={opacity}>
      <circle cx="0" cy="-16" r="8" />
      <path d="M-14 16 C-14 2 -8 -3 0 -3 C8 -3 14 2 14 16 Z" />
    </g>
  );
}

/* A calendar page with one date circled and an empty slot waiting. */
function Calendar() {
  return (
    <>
      <rect x="22" y="12" width="76" height="56" rx="8" fill={paper} />
      <rect x="22" y="12" width="76" height="14" rx="8" fill={ink} opacity="0.85" />
      <rect x="22" y="20" width="76" height="6" fill={ink} opacity="0.85" />
      {[0, 1, 2, 3].map((c) =>
        [0, 1].map((r) => (
          <rect
            key={`${c}${r}`}
            x={30 + c * 17}
            y={33 + r * 15}
            width="11"
            height="9"
            rx="2.5"
            {...faint}
          />
        )),
      )}
      <circle cx="69.5" cy="52.5" r="8" fill="none" stroke={ink} strokeWidth="2.5" />
      <circle cx="102" cy="22" r="4" {...faint} />
    </>
  );
}

/* Three feed rows, the first one about to be written. */
function Feed() {
  return (
    <>
      {[0, 1, 2].map((r) => (
        <g key={r} opacity={1 - r * 0.3}>
          <circle cx="26" cy={18 + r * 20} r="7" fill={ink} opacity="0.35" />
          <rect
            x="40"
            y={13 + r * 20}
            width={r === 0 ? 56 : 40}
            height="5"
            rx="2.5"
            fill={ink}
            opacity="0.5"
          />
          <rect x="40" y={22 + r * 20} width="30" height="4" rx="2" {...faint} />
        </g>
      ))}
      <rect x="86" y="10" width="2.5" height="12" rx="1" fill={ink}>
        <animate attributeName="opacity" values="1;0;1" dur="1.1s" repeatCount="indefinite" />
      </rect>
    </>
  );
}

/* Two people and a dotted link, with a plus where a third would go. */
function People() {
  return (
    <>
      <Person x={34} y={42} />
      <Person x={86} y={42} opacity={0.55} />
      <path
        d="M48 32 C58 22 64 22 72 30"
        stroke={ink}
        strokeWidth="2"
        strokeDasharray="1 5"
        strokeLinecap="round"
        fill="none"
        opacity="0.6"
      />
      <circle cx="60" cy="14" r="8" fill={ink} />
      <path d="M60 10 v8 M56 14 h8" stroke={paper} strokeWidth="2" strokeLinecap="round" />
    </>
  );
}

/* A single centre node with faint empty orbits around it. */
function MapScene() {
  return (
    <>
      <circle
        cx="60"
        cy="36"
        r="30"
        fill="none"
        stroke={ink}
        strokeWidth="1.5"
        strokeDasharray="2 6"
        opacity="0.4"
      />
      <circle
        cx="60"
        cy="36"
        r="18"
        fill="none"
        stroke={ink}
        strokeWidth="1.5"
        strokeDasharray="2 6"
        opacity="0.55"
      />
      <circle cx="60" cy="36" r="8" fill={ink} />
      <circle cx="88" cy="26" r="3.5" {...faint} />
      <circle cx="36" cy="54" r="3.5" {...faint} />
    </>
  );
}

/* A notepad with a pen. */
function Notes() {
  return (
    <>
      <rect x="30" y="10" width="54" height="56" rx="7" fill={paper} />
      <rect x="40" y="22" width="34" height="4" rx="2" fill={ink} opacity="0.5" />
      <rect x="40" y="32" width="26" height="4" rx="2" {...faint} />
      <rect x="40" y="42" width="30" height="4" rx="2" {...faint} />
      <g transform="translate(78 50) rotate(40)">
        <rect x="-3" y="-20" width="6" height="26" rx="2" fill={ink} />
        <path d="M-3 6 L0 13 L3 6 Z" fill={ink} opacity="0.6" />
      </g>
    </>
  );
}

/* A spark: something is about to happen. */
function Spark() {
  return (
    <>
      <path d="M60 12 l6 16 l16 6 l-16 6 l-6 16 l-6 -16 l-16 -6 l16 -6 z" fill={ink} />
      <circle cx="90" cy="20" r="3" {...faint} />
      <circle cx="30" cy="54" r="2.5" {...faint} />
    </>
  );
}

const SCENES: Record<EmptyScene, () => React.JSX.Element> = {
  calendar: Calendar,
  feed: Feed,
  people: People,
  map: MapScene,
  notes: Notes,
  spark: Spark,
};

export function EmptyArt({ scene, className }: { scene: EmptyScene; className?: string }) {
  const Scene = SCENES[scene];
  return (
    <svg
      viewBox="0 0 120 72"
      className={cn('block h-[72px] w-[120px] shrink-0', className)}
      aria-hidden="true"
    >
      <Scene />
    </svg>
  );
}
