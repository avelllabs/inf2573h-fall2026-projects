import Link from 'next/link';
import { ArrowUpRight, ArrowRight } from 'lucide-react';
export function Brand() {
  return (
    <Link prefetch={false} href="/" className="brand" aria-label="Grid home">
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
        <rect width="26" height="26" rx="8" fill="#4b2ee0" />
        <circle cx="9" cy="10" r="4" fill="#ffd166" />
        <circle cx="17" cy="10" r="4" fill="#ff7aa8" />
        <circle cx="13" cy="17" r="4" fill="#7ee2b8" />
      </svg>
      <span>
        grid<span className="brand-dot">.</span>
      </span>
    </Link>
  );
}
export function MarketingHeader() {
  return (
    <header className="marketing-header">
      <Brand />
      <nav aria-label="Main navigation">
        <Link prefetch={false} href="/#how-it-works">
          How it works
        </Link>
        <Link prefetch={false} href="/pricing">
          Pricing
        </Link>
        <Link prefetch={false} href="/guides/how-to-prepare-for-a-coffee-chat">
          Field notes
        </Link>
      </nav>
      <div className="header-actions">
        <Link prefetch={false} className="text-link" href="/login">
          Log in
        </Link>
        <Link prefetch={false} className="button button-primary button-small" href="/login">
          Get started <ArrowUpRight size={16} />
        </Link>
      </div>
    </header>
  );
}
export function MarketingFooter() {
  return (
    <footer className="marketing-footer">
      <div>
        <Brand />
        <p>Your people, kept close.</p>
      </div>
      <nav aria-label="Footer">
        <Link prefetch={false} href="/pricing">
          Pricing
        </Link>
        <Link prefetch={false} href="/privacy">
          Privacy
        </Link>
        <Link prefetch={false} href="/terms">
          Terms
        </Link>
        <a href={`mailto:${process.env.SUPPORT_EMAIL || 'grid.ai.toronto@gmail.com'}`}>
          Get in touch <ArrowUpRight size={13} />
        </a>
      </nav>
      <small>© {new Date().getFullYear()} Grid. Made for human conversations.</small>
    </footer>
  );
}
export function CTA({
  children = 'Get started',
  href = '/login',
}: {
  children?: React.ReactNode;
  href?: string;
}) {
  return (
    <Link prefetch={false} className="button button-primary" href={href}>
      {children}
      <ArrowRight size={17} />
    </Link>
  );
}
