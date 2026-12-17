import Link from 'next/link';
import { cn } from '@/lib/utils';

/*
 * Grid's identity: the radar.
 *
 * The mark is the same picture as the network map: you at the centre, rings for how recently you
 * talked, and a few people sitting on them. Drawn on a 120 grid, centred at (60, 60). Strokes and
 * dots are thick enough to survive at favicon size. The wordmark is a bold geometric "grid" with
 * flat-cut terminals; the dot of its i is a plain round dot.
 */

const n = (v: number) => +v.toFixed(2);
const RADAR_RINGS = [
  { r: 24, o: 0.6 },
  { r: 42, o: 0.35 },
];
const PEOPLE: [number, number][] = [
  [78.4, 44.6],
  [42.3, 21.9],
  [23.6, 81.0],
];

/** The centre mark: a four-point sparkle on the 120 grid. */
export const SPARK =
  'M60 42 C62.2 54.5 65.5 57.8 78 60 C65.5 62.2 62.2 65.5 60 78 C57.8 65.5 54.5 62.2 42 60 C54.5 57.8 57.8 54.5 60 42 Z';

/** The radar's parts, in any colour: `ink` for rings and dots, `cut` for the gap round each dot. */
function radar(ink: string, cut: string) {
  return [
    ...RADAR_RINGS.map(
      (g) =>
        `<circle cx="60" cy="60" r="${g.r}" fill="none" stroke="${ink}" stroke-width="5" stroke-opacity="${g.o}"/>`,
    ),
    ...PEOPLE.map(
      ([x, y]) =>
        `<circle cx="${n(x)}" cy="${n(y)}" r="7.5" fill="${ink}" stroke="${cut}" stroke-width="4"/>`,
    ),
    // You, at the centre, as a sparkle: Grid's AI works from your circle outwards.
    `<path d="${SPARK}" fill="${ink}"/>`,
  ].join('');
}

export function Mark({
  size = 26,
  className,
  title,
}: {
  size?: number | string;
  className?: string;
  /** Set only when the mark stands alone and must be announced. */
  title?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      className={cn('shrink-0', className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <rect width="120" height="120" rx="27" fill="var(--brand)" />
      <g dangerouslySetInnerHTML={{ __html: radar('#fff', 'var(--brand)') }} />
    </svg>
  );
}

/** The radar without the tile, for round buttons (Ask Grid). `cut` matches the button's fill. */
export function MarkGlyph({
  size = 28,
  className,
  cut = 'var(--brand)',
}: {
  size?: number;
  className?: string;
  cut?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="12 12 96 96"
      className={cn('shrink-0', className)}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: radar('currentColor', cut) }}
    />
  );
}

/* ---------- The wordmark: stroke 12 on x-height 62, flat-cut terminals, round overshoot ---------- */
const S = 12;
const XH = 62;
const BASE = 88;
const TOP = BASE - XH;
const ASC = -2;
const RC = XH / 2 - S / 2;
const OV = 0.9;
const CY = BASE - XH / 2;
const H = S / 2;
const GX = 31;
const SG = GX + RC;
const SR = SG + S + 13;
const RA = 13;
const ARM = SR + RA + 11;
const SI = ARM + 10 + H;
const DX = SI + H + 11 + XH / 2;
const SD = DX + RC;
const W = SD + H;
const RINGS = [GX, DX];
const STROKES = [
  `M${SG} ${TOP}V${BASE + 3}A20 20 0 0 1 ${SG - 20} ${BASE + 23}H${GX - 6}`,
  `M${SR} ${BASE}V${TOP}`,
  `M${SR} ${TOP + H + RA}A${RA} ${RA} 0 0 1 ${SR + RA} ${TOP + H}H${ARM}`,
  `M${SI} ${BASE}V${TOP}`,
  `M${SD} ${BASE}V${ASC}`,
];
// A plain round dot on the i, a touch wider than the stem so it reads as the same weight.
const DOT = { cx: SI, cy: TOP - 8 - 8, r: 8 };
const VIEWBOX = `-4 -4 ${W + 8} 128`;
const RATIO = (W + 8) / 128;

export function Wordmark({
  className,
  accent = 'var(--accent)',
}: {
  className?: string;
  /** Colour of the dot on the i. */
  accent?: string;
}) {
  // Letters take the current text colour; the dot takes the accent, so both follow light/dark.
  return (
    <svg
      viewBox={VIEWBOX}
      className={cn('h-[1.12em] w-auto shrink-0 overflow-visible', className)}
      style={{ aspectRatio: `${RATIO}` }}
      aria-hidden="true"
    >
      <g fill="none" stroke="currentColor" strokeWidth={S} strokeLinecap="butt">
        {RINGS.map((cx) => (
          <circle key={cx} cx={cx} cy={CY} r={RC + OV / 2} />
        ))}
        {STROKES.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <circle cx={DOT.cx} cy={DOT.cy} r={DOT.r} fill={accent} />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      aria-label="Grid home"
      className={cn('inline-flex items-center gap-[0.4em] text-page text-fg', className)}
    >
      <Mark size="1.06em" />
      <Wordmark />
    </Link>
  );
}

/** The mark as standalone SVG markup, for the favicon and the share image. */
export function markSvg({ size = 120, tile = '#1552d0' }: { size?: number; tile?: string } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 120 120"><rect width="120" height="120" rx="27" fill="${tile}"/>${radar('#fff', tile)}</svg>`;
}
/** The wordmark as standalone SVG markup. */
export function wordmarkSvg({ height = 64, ink = '#0b1526', accent = '#1552d0' } = {}) {
  const rings = RINGS.map((cx) => `<circle cx="${cx}" cy="${CY}" r="${RC + OV / 2}"/>`).join('');
  const strokes = STROKES.map((d) => `<path d="${d}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(height * RATIO)}" height="${height}" viewBox="${VIEWBOX}"><g fill="none" stroke="${ink}" stroke-width="${S}" stroke-linecap="butt">${rings}${strokes}</g><circle cx="${DOT.cx}" cy="${DOT.cy}" r="${DOT.r}" fill="${accent}"/></svg>`;
}
