import { ImageResponse } from 'next/og';
import { markSvg, wordmarkSvg } from '@/components/brand';

export const alt = 'Grid: walk in ready, walk out remembered.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const src = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

export default function Image() {
  const word = wordmarkSvg({ height: 100 });
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background: '#f4f5f8',
        padding: '84px 96px',
        color: '#0b1526',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 26 }}>
        {}
        <img src={src(markSvg({ size: 92 }))} width={92} height={92} alt="" />
        {}
        <img src={src(word)} width={Number(word.match(/width="(\d+)"/)?.[1])} height={100} alt="" />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'flex',
            fontSize: 84,
            fontWeight: 700,
            lineHeight: 1.02,
            letterSpacing: -4,
          }}
        >
          The connection is
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: 84,
            fontWeight: 700,
            lineHeight: 1.02,
            letterSpacing: -4,
          }}
        >
          just the beginning.
        </div>
        <div style={{ display: 'flex', fontSize: 30, marginTop: 28, color: '#475467' }}>
          Plan the chat, keep what they said, send the thank-you.
        </div>
      </div>
    </div>,
    size,
  );
}
