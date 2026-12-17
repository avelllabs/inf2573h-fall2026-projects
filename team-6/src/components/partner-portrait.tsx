import { faceTint } from './ui/kit';
import { cn } from '@/lib/utils';

/*
 * An illustrated portrait for a fictional practice partner, in the same flat style as the scenario
 * art: a few rounded shapes, no gradients. It is deliberately a drawing, so it reads as a practice
 * character rather than a photo of someone. Real people (rehearsing a real chat) never get one; they
 * keep their initials.
 */
const SKIN = ['#f2d3bd', '#e6b998', '#c98f6b', '#a86d4b', '#7a4a32', '#f5dcc8'];
const HAIR = ['#2b2220', '#4a3326', '#6b4a2f', '#1c1c24', '#8a5a3c', '#3a2a24'];
const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

export function PartnerPortrait({
  name,
  size = 96,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const h = hash(name);
  const skin = SKIN[h % SKIN.length];
  const hair = HAIR[(h >> 3) % HAIR.length];
  const style = (h >> 6) % 3;
  const tint = faceTint(name);
  return (
    <span
      aria-hidden="true"
      className={cn(`tint-${tint} inline-block shrink-0 overflow-hidden rounded-[28%]`, className)}
      style={{ width: size, height: size, background: 'var(--tb)' }}
    >
      <svg viewBox="0 0 100 100" width={size} height={size} role="presentation">
        {/* long hair sits behind the shoulders */}
        {style === 1 && <path d="M28 44c0-18 10-28 22-28s22 10 22 28v34H28z" fill={hair} />}
        {/* shoulders */}
        <path d="M14 100c2-20 17-30 36-30s34 10 36 30z" fill="var(--t)" opacity="0.85" />
        <path d="M42 66h16v10c0 4-4 7-8 7s-8-3-8-7z" fill={skin} />
        {/* head */}
        <ellipse cx="50" cy="45" rx="17" ry="20" fill={skin} />
        {/* hair */}
        {style === 0 && (
          <path d="M33 42c0-13 8-21 17-21s17 8 17 21c-4-7-10-10-17-10s-13 3-17 10z" fill={hair} />
        )}
        {style === 1 && (
          <path d="M32 44c1-14 8-22 18-22s17 8 18 22c-6-8-11-12-18-12s-12 4-18 12z" fill={hair} />
        )}
        {style === 2 && (
          <>
            <circle cx="50" cy="20" r="8" fill={hair} />
            <path d="M33 42c0-12 8-19 17-19s17 7 17 19c-5-6-10-9-17-9s-12 3-17 9z" fill={hair} />
          </>
        )}
        {/* a quiet face: eyes and a small smile */}
        <circle cx="43.5" cy="47" r="1.6" fill="#2b2220" opacity="0.75" />
        <circle cx="56.5" cy="47" r="1.6" fill="#2b2220" opacity="0.75" />
        <path
          d="M45 55c3 2.5 7 2.5 10 0"
          stroke="#2b2220"
          strokeOpacity="0.55"
          strokeWidth="1.6"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
