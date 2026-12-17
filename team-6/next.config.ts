import type { NextConfig } from 'next';
// Sites allowed to embed Grid in an iframe (a deck, a Framer site): space- or comma-separated
// origins, or * for any site.
const embedOrigins =
  (process.env.EMBED_ALLOWED_ORIGINS || '*')
    .split(/[\s,]+/)
    .filter(Boolean)
    .join(' ') || '*';
const config: NextConfig = {
  poweredByHeader: false,
  // Old section URLs keep working. People, Circle and Discover live in Connect; Growth and Grow are Learn.
  async redirects() {
    return [
      { source: '/app/people', destination: '/app/connect', permanent: false },
      { source: '/app/circle', destination: '/app/connect?view=map', permanent: false },
      { source: '/app/discover', destination: '/app/connect?tab=discover', permanent: false },
      { source: '/app/progress', destination: '/app/learn', permanent: false },
      { source: '/app/grow', destination: '/app/learn', permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Set EMBED_ALLOWED_ORIGINS to the embedding sites before a public launch.
          {
            key: 'Content-Security-Policy',
            value: `frame-ancestors ${embedOrigins === '*' ? '*' : `'self' ${embedOrigins}`}`,
          },
        ],
      },
    ];
  },
};
export default config;
