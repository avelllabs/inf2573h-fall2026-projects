// Lily of the valley. Colours come from the colour theme (the --art-* inks)
export function LilyArt({ className }: { className?: string }) {
  const bells = [
    [292, 150, 18],
    [324, 170, 16],
    [350, 196, 14],
    [262, 186, 19],
    [244, 228, 17],
    [372, 230, 12],
  ];
  return (
    <svg viewBox="0 0 480 560" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="480" height="560" fill="var(--art-bg)" />
      <circle cx="96" cy="104" r="70" fill="var(--art-blob-a)" opacity="0.55" />
      <circle cx="404" cy="470" r="110" fill="var(--art-blob-b)" opacity="0.5" />
      <path d="M150 560 C120 430 100 330 140 200 C180 290 200 420 190 560 Z" fill="var(--art-leaf-2)" transform="translate(8 6)" />
      <path d="M150 560 C120 430 100 330 140 200 C180 290 200 420 190 560 Z" fill="var(--art-leaf)" />
      <path d="M228 560 C232 420 250 300 300 130" stroke="var(--art-stem-2)" strokeWidth="7" fill="none" transform="translate(5 4)" />
      <path d="M228 560 C232 420 250 300 300 130" stroke="var(--art-stem)" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M300 130 C330 140 360 170 380 230" stroke="var(--art-stem)" strokeWidth="3" fill="none" />
      {bells.map(([x, y, r], i) => (
        <g key={i}>
          <path d={`M${x - r} ${y} Q${x} ${y + r * 2.2} ${x + r} ${y} Q${x} ${y - r * 0.7} ${x - r} ${y} Z`} fill="var(--art-bell-2)" transform="translate(5 5)" />
          <path d={`M${x - r} ${y} Q${x} ${y + r * 2.2} ${x + r} ${y} Q${x} ${y - r * 0.7} ${x - r} ${y} Z`} fill="var(--art-bell)" />
          <path d={`M${x - r * 0.6} ${y + r * 0.9} l${r * 0.3} ${r * 0.5} l${r * 0.3} -${r * 0.4} l${r * 0.3} ${r * 0.4} l${r * 0.3} -${r * 0.5}`} stroke="var(--art-bell)" strokeWidth="2" fill="none" />
        </g>
      ))}
      <path d="M300 560 C320 460 360 380 430 330 C420 420 380 500 340 560 Z" fill="var(--art-leaf)" opacity="0.9" />
    </svg>
  );
}
