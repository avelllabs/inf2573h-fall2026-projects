'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Home,
  Users,
  MessagesSquare,
  Sprout,
  Settings,
  LogOut,
  Search,
  Moon,
  Sun,
  Plus,
  UserPlus,
  CalendarClock,
  ClipboardList,
  PartyPopper,
  Link2,
  Send,
  HandHelping,
  Sparkles,
} from 'lucide-react';
import { Brand } from './brand';
import { useWorkspace, jsonRequest } from './workspace';
import { Button } from './ui/button';
import { Face, Kbd, Sheet, Skeleton, ToastProvider } from './ui/kit';
import { CommandPalette } from './command-palette';
import { ENTERING_KEY, LoadingScreen } from './loading-screen';
import { AskGridLauncher, AskGridPanel, AskGridProvider, useAskGrid } from './ask-grid';
import { Tour } from './tour';
import { cn } from '@/lib/utils';
import { keys } from '@/lib/storage';

/** Four sections. Each existing feature lives in exactly one of them. */
const links = [
  { href: '/app', label: 'Home', icon: Home, match: ['/app'] },
  {
    href: '/app/engage',
    label: 'Conversations',
    icon: MessagesSquare,
    match: ['/app/engage', '/app/chats'],
  },
  {
    href: '/app/connect',
    label: 'People',
    icon: Users,
    match: ['/app/connect', '/app/people'],
  },
  { href: '/app/learn', label: 'Learn', icon: Sprout, match: ['/app/learn', '/app/progress'] },
];
const isActive = (item: (typeof links)[number], path: string) =>
  item.href === '/app' ? path === '/app' : item.match.some((m) => path.startsWith(m));

/** Main column. Shifts left while the Ask Grid pane is open so the pane sits beside the page, not over it. */
function ContentFrame({
  onboarding,
  children,
}: {
  onboarding: boolean;
  children: React.ReactNode;
}) {
  const { open } = useAskGrid();
  return (
    <div
      className={cn(
        'flex min-h-dvh flex-col overflow-x-clip transition-[padding] duration-300 ease-[var(--ease-out-expo)]',
        !onboarding && 'lg:pl-[248px]',
        open && 'lg:pr-[436px]',
      )}
    >
      {children}
    </div>
  );
}

export function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    queueMicrotask(() => setDark(document.documentElement.classList.contains('dark')));
  }, []);
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('grid:theme', next ? 'dark' : 'light');
    } catch {
      /* Theme falls back to system preference. */
    }
  };
  return { dark, toggle };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const reduce = useReducedMotion();
  const { state, ready, error, reload } = useWorkspace();
  const [palette, setPalette] = useState(false);
  const [adding, setAdding] = useState(false);
  const { dark, toggle } = useTheme();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const onboarding = ready && !state.profile.onboarded;
  // Setup lives on Home. Any other app page opened before it's finished (a shared link, a bookmark)
  // would show without nav and no way back, so it goes to setup first.
  useEffect(() => {
    if (onboarding && path !== '/app') router.replace('/app');
  }, [onboarding, path, router]);
  // After login, hold a branded splash until the workspace has loaded (and for long enough to read).
  const [entering, setEntering] = useState(false);
  const [minElapsed, setMinElapsed] = useState(false);
  useEffect(() => {
    let flagged = false;
    try {
      flagged = sessionStorage.getItem(ENTERING_KEY) === '1';
      sessionStorage.removeItem(ENTERING_KEY);
    } catch {}
    if (flagged) queueMicrotask(() => setEntering(true));
  }, []);
  const [maxElapsed, setMaxElapsed] = useState(false);
  useEffect(() => {
    if (!entering) return;
    const t = setTimeout(() => setMinElapsed(true), 1400);
    // Never hold the page hostage: if the workspace is slow, lift the splash anyway.
    const cap = setTimeout(() => setMaxElapsed(true), 4000);
    return () => {
      clearTimeout(t);
      clearTimeout(cap);
    };
  }, [entering]);
  const splash = entering && !maxElapsed && !(ready && minElapsed) && !error;
  const [account, setAccount] = useState('');
  useEffect(() => {
    // Read after mount so server and client markup match.
    queueMicrotask(() => {
      try {
        setAccount(localStorage.getItem(keys.account) || '');
      } catch {}
    });
  }, []);
  async function signOut() {
    try {
      localStorage.removeItem(keys.account);
    } catch {}
    await jsonRequest('/api/auth', { mode: 'logout' });
    router.push('/login');
    router.refresh();
  }
  return (
    <ToastProvider>
      <AskGridProvider>
        <AnimatePresence>{splash && <LoadingScreen key="splash" resume />}</AnimatePresence>
        <div className="min-h-dvh">
          {!onboarding && (
            <aside className="card fixed inset-y-3 left-3 z-30 hidden w-[232px] flex-col px-3 py-5 lg:flex">
              <Brand className="px-2" />
              <button
                onClick={() => setPalette(true)}
                className="mt-6 flex h-9 w-full items-center gap-2 rounded-[var(--radius-control)] border border-line px-3 text-small text-muted transition-colors hover:border-line-strong hover:text-fg"
              >
                <Search size={15} />
                <span>Search and jump to</span>
                <Kbd className="ml-auto">⌘K</Kbd>
              </button>
              <nav aria-label="Workspace" className="mt-6 flex flex-col gap-px" data-tour="nav">
                {links.map((item) => {
                  const on = isActive(item, path);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={on ? 'page' : undefined}
                      className={cn(
                        // Active is a quiet tint with blue text: the page you're on, not a call to action.
                        'relative flex h-10 items-center gap-2.5 rounded-[var(--radius-control)] px-3 text-ui font-semibold transition-colors',
                        on
                          ? 'text-accent-strong dark:text-accent'
                          : 'text-muted hover:bg-surface-2 hover:text-fg',
                      )}
                    >
                      {on && (
                        <motion.span
                          layoutId="nav-pill"
                          className="absolute inset-0 rounded-[var(--radius-control)] bg-accent-soft"
                          transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                        />
                      )}
                      <item.icon size={17} strokeWidth={2} className="relative" />
                      <span className="relative">{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
              <div className="mt-auto flex flex-col gap-1 pt-6">
                <Link
                  href="/app/settings"
                  className={cn(
                    'flex h-10 items-center gap-2.5 rounded-[var(--radius-control)] px-3 text-ui font-semibold transition-colors',
                    path === '/app/settings'
                      ? 'bg-accent-soft text-accent-strong dark:text-accent'
                      : 'text-muted hover:bg-surface-2 hover:text-fg',
                  )}
                >
                  <Settings size={16} strokeWidth={1.75} /> Settings
                </Link>
                <button
                  onClick={toggle}
                  className="flex h-10 items-center gap-2.5 rounded-[var(--radius-control)] px-3 text-ui font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-fg"
                  aria-pressed={dark}
                >
                  {dark ? (
                    <Sun size={16} strokeWidth={1.75} />
                  ) : (
                    <Moon size={16} strokeWidth={1.75} />
                  )}{' '}
                  {dark ? 'Light mode' : 'Dark mode'}
                </button>
                <div className="mt-3 flex items-center gap-2.5 border-t border-line pt-3">
                  <Face name={state.profile.name || 'You'} size={30} />
                  <div className="min-w-0">
                    <p className="flex min-w-0 items-center gap-1.5 text-small font-medium">
                      <span className="truncate">{state.profile.name || 'Your workspace'}</span>
                      {state.subscription.status === 'demo' &&
                        state.subscription.plan === 'pro' && (
                          <span className="shrink-0 rounded-full border border-line bg-surface px-1.5 text-caption leading-[18px] font-semibold text-muted">
                            Pro
                          </span>
                        )}
                    </p>
                    <p className="truncate text-caption text-muted">
                      {account || 'Your workspace'}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Sign out"
                    className="ml-auto"
                    onClick={signOut}
                  >
                    <LogOut size={15} />
                  </Button>
                </div>
              </div>
            </aside>
          )}
          <ContentFrame onboarding={onboarding}>
            {!onboarding && (
              <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-glass-line bg-glass px-4 backdrop-blur-xl lg:hidden">
                <Brand />
                <div className="flex items-center gap-1">
                  {/* On phones Ask Grid lives here instead of as a floating button. */}
                  <AskGridHeaderButton />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Search"
                    onClick={() => setPalette(true)}
                  >
                    <Search size={18} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
                    onClick={toggle}
                  >
                    {dark ? <Sun size={18} /> : <Moon size={18} />}
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Settings" asChild>
                    <Link href="/app/settings">
                      <Settings size={18} />
                    </Link>
                  </Button>
                </div>
              </header>
            )}
            <main
              id="main"
              className={cn(
                // From lg up the gap to the nav card equals the gap to the window's right edge (44px:
                // the card ends 4px short of the column, so 40px + 4px on the left). Past 1320px the
                // page centres in the space beside the nav, so both sides grow together.
                'mx-auto w-full max-w-[1320px] flex-1 px-5 pb-28 pt-7 md:px-10 md:pt-10 lg:pl-[40px] lg:pr-[44px] lg:pt-12 lg:pb-28',
                onboarding && 'max-w-3xl lg:mx-auto',
              )}
            >
              {error && (
                <div
                  className="mb-4 flex items-center justify-between gap-3 rounded-field bg-danger-soft px-4 py-3 text-ui text-danger"
                  role="alert"
                >
                  {error}
                  <button className="font-medium underline" onClick={() => void reload()}>
                    Try again
                  </button>
                </div>
              )}
              {!ready || splash ? (
                // While the splash is up the page waits here, so its entrance plays once the splash lifts
                // instead of running unseen behind it.
                <div
                  className="flex flex-col gap-4"
                  role="status"
                  aria-label="Loading your network"
                >
                  <Skeleton className="h-20" />
                  <Skeleton className="h-40" />
                  <Skeleton className="h-64" />
                </div>
              ) : (
                <AnimatePresence mode="wait" initial={entering}>
                  <motion.div
                    key={path}
                    className="stagger"
                    initial={reduce ? false : { opacity: 0, y: entering ? 18 : 10 }}
                    animate={{
                      opacity: 1,
                      y: 0,
                      transition: {
                        duration: entering ? 0.5 : 0.28,
                        ease: [0.16, 1, 0.3, 1],
                      },
                    }}
                    exit={
                      reduce
                        ? undefined
                        : { opacity: 0, y: -6, transition: { duration: 0.12, ease: 'easeIn' } }
                    }
                  >
                    {children}
                  </motion.div>
                </AnimatePresence>
              )}
            </main>
            {!onboarding && (
              <nav
                aria-label="Workspace"
                className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-end border-t border-line bg-surface px-2 pb-[max(6px,env(safe-area-inset-bottom))] pt-1.5 lg:hidden"
              >
                {links.slice(0, 2).map((item) => (
                  <MobileNavLink key={item.href} item={item} on={isActive(item, path)} />
                ))}
                <button
                  type="button"
                  aria-label="Add something"
                  aria-haspopup="dialog"
                  onClick={() => setAdding(true)}
                  className="pressable mx-auto -mt-5 flex h-14 w-14 items-center justify-center rounded-full bg-brand text-brand-fg ring-4 ring-surface"
                >
                  <Plus size={26} strokeWidth={2.25} />
                </button>
                {links.slice(2).map((item) => (
                  <MobileNavLink key={item.href} item={item} on={isActive(item, path)} />
                ))}
              </nav>
            )}
            <Sheet open={adding} onClose={() => setAdding(false)} title="Add">
              <ul className="grid grid-cols-2 gap-2">
                {ADD_ACTIONS.map((a) => (
                  <li key={a.href}>
                    <Link
                      href={a.href}
                      scroll={false}
                      onClick={() => setAdding(false)}
                      className="card interactive flex h-full flex-col gap-3 p-4"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent">
                        <a.icon size={18} />
                      </span>
                      <span>
                        <span className="block text-body font-semibold">{a.label}</span>
                        <span className="block text-small text-muted">{a.hint}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Sheet>
          </ContentFrame>
          <CommandPalette open={palette} onClose={() => setPalette(false)} />
          <AskGridPanel />
          <AskGridLauncher />
          <Tour />
        </div>
      </AskGridProvider>
    </ToastProvider>
  );
}

/** Everything you can add, in one place for the mobile + button. */
const ADD_ACTIONS = [
  { href: '/app/connect?add=1', label: 'Add a person', hint: 'Someone you met', icon: UserPlus },
  {
    href: '/app/chats/new?mode=prep',
    label: 'Plan a chat',
    hint: 'Prepare for a conversation',
    icon: CalendarClock,
  },
  {
    href: '/app/chats/new?mode=debrief',
    label: 'Add notes from a chat',
    hint: 'Notes from a chat you had',
    icon: ClipboardList,
  },
  { href: '/app?compose=win', label: 'Record a win', hint: 'Celebrate someone', icon: PartyPopper },
  { href: '/app?compose=intro', label: 'Make an intro', hint: 'Connect two people', icon: Link2 },
  { href: '/app?compose=check_in', label: 'Log a check-in', hint: 'A quick hello', icon: Send },
  {
    href: '/app?compose=help',
    label: 'Note some help',
    hint: 'Given or received',
    icon: HandHelping,
  },
];

/** Phone header entry point for Ask Grid; the floating launcher is desktop-only. */
function AskGridHeaderButton() {
  const { openPanel } = useAskGrid();
  return (
    <Button
      size="sm"
      data-tour="ask"
      aria-label="Open Ask Grid"
      onClick={() => openPanel()}
      // Grid's context-aware AI: it reads your people, chats and promises. Solid, as in V2, so it is
      // always findable.
      className="mr-1 h-8 gap-1.5 px-3 text-small"
    >
      <Sparkles size={14} aria-hidden="true" /> Ask Grid AI
    </Button>
  );
}

function MobileNavLink({
  item,
  on,
}: {
  item: {
    href: string;
    label: string;
    icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
  };
  on: boolean;
}) {
  return (
    <Link
      href={item.href}
      aria-current={on ? 'page' : undefined}
      className={cn(
        'flex flex-col items-center gap-0.5 py-1 text-caption font-semibold',
        on ? 'text-accent' : 'text-muted',
      )}
    >
      <span
        className={cn(
          'flex h-8 w-14 items-center justify-center rounded-[var(--radius-control)] transition-colors',
          on && 'bg-accent-soft',
        )}
      >
        <item.icon size={20} strokeWidth={2} />
      </span>
      {item.label}
    </Link>
  );
}
