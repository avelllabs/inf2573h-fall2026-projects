import { cn } from '@/lib/utils';

/**
 * Flat illustrations for the Practice scenarios. Each one is drawn from a handful of rounded shapes
 * in the scenario's tint: `--t` is the ink, `--tb` the paper, and `--card` the highlight. No
 * outlines, no gradients, so they sit quietly beside the type.
 */
export function ScenarioArt({
  id,
  tint,
  className,
}: {
  id: string;
  tint: string;
  className?: string;
}) {
  const Art = ART[id] || Generic;
  return (
    <div
      className={cn(
        `tint-${tint} relative overflow-hidden rounded-field`,
        'bg-[var(--tb)]',
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 200 110" className="block h-full w-full" role="presentation">
        <Art />
      </svg>
    </div>
  );
}

const ink = 'var(--t)';
const paper = 'var(--card)';
const soft = { fill: ink, opacity: 0.18 } as const;

/** A simple person: head and rounded shoulders. */
function Person({
  x,
  y,
  s = 1,
  fill = ink,
  opacity = 1,
}: {
  x: number;
  y: number;
  s?: number;
  fill?: string;
  opacity?: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={fill} opacity={opacity}>
      <circle cx="0" cy="-22" r="11" />
      <path d="M-20 22 C-20 2 -11 -4 0 -4 C11 -4 20 2 20 22 Z" />
    </g>
  );
}

function Ground() {
  return <ellipse cx="100" cy="98" rx="78" ry="5" {...soft} />;
}

/* Introducing yourself: one person, a speech bubble with a name line. */
function Introduce() {
  return (
    <>
      <Ground />
      <Person x={72} y={74} s={1.3} />
      <path
        d="M104 24 h66 a8 8 0 0 1 8 8 v22 a8 8 0 0 1 -8 8 h-50 l-12 10 v-10 h-4 a8 8 0 0 1 -8 -8 v-22 a8 8 0 0 1 8 -8 z"
        fill={paper}
      />
      <rect x="114" y="34" width="34" height="5" rx="2.5" fill={ink} />
      <rect x="114" y="45" width="50" height="5" rx="2.5" fill={ink} opacity="0.35" />
      <circle cx="40" cy="30" r="4" {...soft} />
      <circle cx="30" cy="48" r="2.5" {...soft} />
    </>
  );
}

/* Coffee chat: two cups on a table, steam rising. */
function Cup({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <path d="M0 58 h40 l-4 26 a6 6 0 0 1 -6 5 h-20 a6 6 0 0 1 -6 -5 z" fill={paper} />
      <path d="M40 62 h7 a8 8 0 0 1 0 16 h-9 l1 -6 h8 a2 2 0 0 0 0 -4 h-7 z" fill={paper} />
      <rect x="4" y="62" width="32" height="6" fill={ink} opacity="0.35" />
      <path
        d="M14 48 c-4 -6 4 -8 0 -14 M24 48 c-4 -6 4 -8 0 -14"
        stroke={ink}
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
        opacity="0.5"
      />
    </g>
  );
}
function Coffee() {
  return (
    <>
      <rect x="22" y="88" width="156" height="8" rx="4" fill={ink} />
      <rect x="40" y="96" width="6" height="10" fill={ink} opacity="0.5" />
      <rect x="154" y="96" width="6" height="10" fill={ink} opacity="0.5" />
      <Cup x={48} />
      <Cup x={110} />
      <circle cx="100" cy="30" r="5" {...soft} />
    </>
  );
}

/* Thoughtful questions: a big bubble with a question mark, smaller bubbles answering. */
function Questions() {
  return (
    <>
      <Ground />
      <Person x={38} y={80} s={1.1} opacity={0.9} />
      <path
        d="M70 18 h70 a10 10 0 0 1 10 10 v30 a10 10 0 0 1 -10 10 h-40 l-14 12 v-12 h-16 a10 10 0 0 1 -10 -10 v-30 a10 10 0 0 1 10 -10 z"
        fill={paper}
      />
      <text
        x="105"
        y="56"
        textAnchor="middle"
        fontSize="36"
        fontWeight="800"
        fill={ink}
        fontFamily="inherit"
      >
        ?
      </text>
      <rect x="158" y="56" width="30" height="16" rx="8" fill={ink} opacity="0.3" />
      <rect x="166" y="78" width="22" height="12" rx="6" fill={ink} opacity="0.18" />
    </>
  );
}

/* Awkward pause: two people, a cloud, and an ellipsis between them. */
function Pause() {
  return (
    <>
      <Ground />
      <Person x={48} y={80} s={1.1} />
      <Person x={152} y={80} s={1.1} opacity={0.55} />
      <path
        d="M78 42 a14 14 0 0 1 26 -6 a10 10 0 0 1 18 8 a8 8 0 0 1 -2 16 h-40 a9 9 0 0 1 -2 -18 z"
        fill={paper}
      />
      <circle cx="90" cy="50" r="3.2" fill={ink} />
      <circle cx="100" cy="50" r="3.2" fill={ink} opacity="0.6" />
      <circle cx="110" cy="50" r="3.2" fill={ink} opacity="0.3" />
      <circle cx="100" cy="78" r="3" {...soft} />
    </>
  );
}

/* Follow up: a paper plane on a dotted arc, a note with a tick. */
function FollowUp() {
  return (
    <>
      <path
        d="M30 84 C60 40 110 36 150 48"
        stroke={ink}
        strokeWidth="3"
        strokeDasharray="1 8"
        strokeLinecap="round"
        fill="none"
        opacity="0.5"
      />
      <g transform="translate(152 46) rotate(-18)">
        <path d="M0 0 l34 -12 l-14 30 l-8 -11 z" fill={ink} />
        <path d="M0 0 l12 7 l8 11 l-6 -16 z" fill={ink} opacity="0.6" />
      </g>
      <rect x="22" y="56" width="52" height="40" rx="6" fill={paper} />
      <rect x="30" y="66" width="30" height="4" rx="2" fill={ink} opacity="0.3" />
      <rect x="30" y="76" width="22" height="4" rx="2" fill={ink} opacity="0.3" />
      <circle cx="66" cy="88" r="9" fill={ink} />
      <path
        d="M61 88 l3.5 3.5 l7 -7"
        stroke={paper}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </>
  );
}

/* Potential mentor: a smaller figure looking up to a taller one, a star above them. */
function Mentor() {
  return (
    <>
      <Ground />
      <Person x={62} y={84} s={1} opacity={0.85} />
      <Person x={134} y={78} s={1.35} />
      <path
        d="M134 14 l5 10 l11 1.5 l-8 7.5 l2 11 l-10 -5.5 l-10 5.5 l2 -11 l-8 -7.5 l11 -1.5 z"
        fill={ink}
        opacity="0.45"
      />
      <path
        d="M78 70 C90 64 98 62 110 64"
        stroke={ink}
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
        opacity="0.45"
      />
      <circle cx="34" cy="34" r="3" {...soft} />
    </>
  );
}

/* Keeping the thread: two people joined by a looping line with a knot. */
function Thread() {
  return (
    <>
      <Ground />
      <Person x={44} y={82} s={1.1} />
      <Person x={156} y={82} s={1.1} />
      <path
        d="M62 54 C80 20 100 90 118 54 C126 40 138 44 138 56"
        stroke={ink}
        strokeWidth="3.5"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="100" cy="56" r="7" fill={paper} />
      <circle cx="100" cy="56" r="3.5" fill={ink} />
      <circle cx="100" cy="22" r="3" {...soft} />
    </>
  );
}

function Generic() {
  return (
    <>
      <Ground />
      <Person x={100} y={80} s={1.3} />
    </>
  );
}

const ART: Record<string, () => React.JSX.Element> = {
  'introduce-yourself': Introduce,
  'start-coffee-chat': Coffee,
  'thoughtful-questions': Questions,
  'awkward-pause': Pause,
  'follow-up-after-meeting': FollowUp,
  'reach-out-to-mentor': Mentor,
  'maintain-relationship': Thread,
};
