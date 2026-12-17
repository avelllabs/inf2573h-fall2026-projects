import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './theme.css';
import { DesignMode } from '@/components/design-mode';
import { DesignOverrides } from '@/components/design-overrides';
import { MobileKeyboard } from '@/components/mobile-keyboard';

const figtree = localFont({
  src: '../../node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2',
  variable: '--font-figtree',
  display: 'swap',
  weight: '300 900',
});
const url = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
/** Explicit so every route, including static ones, renders at device width on phones. */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f6fa' },
    { media: '(prefers-color-scheme: dark)', color: '#0b1220' },
  ],
};
export const metadata: Metadata = {
  metadataBase: new URL(url),
  title: { default: 'Grid AI', template: '%s · Grid AI' },
  description:
    'Grid helps students and early-career professionals prepare for, learn from and build on the professional conversations that shape their careers.',
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: 'Grid',
    title: 'Grid',
    description:
      'Prepare for, learn from and build on the professional conversations that shape your career.',
    images: [{ url: '/opengraph-image', width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Grid',
    images: ['/opengraph-image'],
  },
};
// Applies the saved theme before first paint so there is no flash.
const themeScript = `try{var t=localStorage.getItem('grid:theme');var d=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark')}catch(e){}`;
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={figtree.variable}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-brand focus:px-4 focus:py-2 focus:text-brand-fg"
        >
          Skip to content
        </a>
        {children}
        {/* Published Edit page changes apply everywhere; the editor itself is dev-only. */}
        <DesignOverrides />
        <MobileKeyboard />
        {process.env.NODE_ENV === 'development' && <DesignMode />}
      </body>
    </html>
  );
}
