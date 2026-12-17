'use client';
import { useId, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  Link2,
  MessageCircle,
  PartyPopper,
  Sparkles,
} from 'lucide-react';
import type { SsoProviders } from '@/lib/env';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { Brand } from './brand';
import { ENTERING_KEY, LoadingScreen } from './loading-screen';
import { Face, Field } from './ui/kit';
import { jsonRequest } from './workspace';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';
import { hasRealWorkspace, keys } from '@/lib/storage';
import { openDemo } from './open-demo';

type Mode = 'login' | 'signup';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Forget an earlier walk-through for this account id, so a new account always gets it. */
function clearWalkthrough(id: string) {
  for (const k of [`grid:tour:${id}`, `grid:tour-li:${id}`]) localStorage.removeItem(k);
}

const EXISTS = 'You already have a Grid account with this email. Log in instead.';

export function LoginForm({
  demoAllowed,
  sample = false,
  sso,
  initialMode = 'login',
  teamUrl = 'mailto:grid.ai.toronto@gmail.com',
}: {
  demoAllowed: boolean;
  /** "Try our demo today": email only. We email a demo link, and the demo can be opened straight away. */
  sample?: boolean;
  /** Where "Talk to our team" goes. */
  teamUrl?: string;
  sso: SsoProviders;
  initialMode?: Mode;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<{ email?: boolean; password?: boolean }>({});
  const [busy, setBusy] = useState(false);
  const [entering, setEntering] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  /** Set once a demo was requested: whether the email went out. */
  const [demoSent, setDemoSent] = useState<null | { sent: boolean; note?: string }>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const tabsId = useId();

  const emailError = !email.trim()
    ? 'Enter your email address.'
    : !EMAIL.test(email.trim())
      ? 'That doesn’t look like an email address. Check for a typo.'
      : '';
  const passwordError = sample ? '' : !password ? 'Enter your password.' : '';
  // Local accounts: the prototype (no real auth) and the sample workspace both work this way.
  const prototype = demoAllowed || sample;

  // Switching tabs clears stale validation and server messages.
  function switchMode(m: Mode) {
    if (m === mode) return;
    setMode(m);
    setTouched({});
    setError('');
    setMessage('');
  }

  async function submit() {
    setTouched({ email: true, password: true });
    setError('');
    setMessage('');
    if (emailError) return emailRef.current?.focus();
    if (passwordError) return passwordRef.current?.focus();
    setBusy(true);
    try {
      if (sample) {
        // Email the demo link (and a way to talk to the team); the demo opens from here too.
        try {
          const data = await jsonRequest('/api/demo', { email: email.trim() });
          setDemoSent({ sent: !!data.sent });
        } catch (e) {
          setDemoSent({ sent: false, note: (e as Error).message });
        }
        return;
      }
      if (prototype) {
        const data = await jsonRequest('/api/auth', {
          mode: sample ? 'sample' : mode,
          email: email.trim(),
          password,
        });
        const key = keys.workspace(data.id);
        if (mode === 'signup' && !sample && hasRealWorkspace(data.id)) {
          // This email already has an account in this browser: don't wipe it, send them to log in.
          setMode('login');
          setTouched({});
          setError(EXISTS);
          return;
        }
        if (sample) {
          // "Try it with sample data" always opens the full sample: someone a few weeks in, with
          // people, past chats, notes, promises, practice and skills. Never a half-used or emptied
          // copy left from an earlier visit in this browser.
          localStorage.removeItem(key);
          localStorage.setItem(keys.sample, 'yes');
        } else if (mode === 'signup') {
          // A brand new account starts empty and goes through onboarding, the resume step and
          // the walk-through, even if this browser saw the same email before.
          localStorage.removeItem(key);
          localStorage.removeItem(keys.sample);
          clearWalkthrough(data.id);
        } else if (!hasRealWorkspace(data.id)) {
          // An existing account always lands in a lived-in workspace. If this browser has no
          // real data for it yet, load the account's people, conversations and open next steps.
          localStorage.removeItem(key);
          localStorage.setItem(keys.sample, 'yes');
        }
        localStorage.setItem(keys.account, email.trim());
        try {
          sessionStorage.setItem(ENTERING_KEY, '1');
        } catch {}
        setEntering(true);
        router.push(data.url);
        router.refresh();
        return;
      }
      const data = await jsonRequest('/api/auth', { mode, email: email.trim(), password });
      if (data.id && mode === 'signup') {
        // The server opened a fresh local workspace: start it empty, straight into onboarding.
        localStorage.removeItem(keys.workspace(data.id));
        localStorage.removeItem(keys.sample);
        clearWalkthrough(data.id);
        localStorage.setItem(keys.account, email.trim());
      }
      if (data.url) {
        router.push(data.url);
        router.refresh();
      } else setMessage(data.message);
    } catch (e) {
      const msg = (e as Error).message;
      // An existing account: switch to Log in, keep the email they typed, and say why.
      if (/already have a Grid account/i.test(msg)) {
        setMode('login');
        setTouched({});
        setPassword('');
      }
      setError(msg);
    } finally {
      setBusy(false);
    }
  }
  async function enterDemo() {
    setBusy(true);
    setError('');
    try {
      const url = await openDemo();
      setEntering(true);
      router.push(url);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  /** Optional: a one-time sign-in link by email, for people who'd rather skip the password. */
  async function emailLink() {
    setTouched((t) => ({ ...t, email: true }));
    setError('');
    setMessage('');
    if (emailError) return emailRef.current?.focus();
    setBusy(true);
    try {
      const data = await jsonRequest('/api/auth', { mode: 'email', email: email.trim() });
      setMessage(data.message || 'Check your inbox for your sign-in link.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function single(provider: 'google' | 'linkedin' | 'microsoft' | 'sso') {
    if (provider === 'sso' && (emailError || !email.trim())) {
      setTouched((t) => ({ ...t, email: true }));
      setError('Enter your school or work email above, then choose school or work SSO.');
      emailRef.current?.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await jsonRequest('/api/auth', {
        mode: provider,
        ...(provider === 'sso' ? { email: email.trim() } : {}),
      });
      window.location.assign(data.url);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const showEmailError = touched.email && emailError;
  const showPasswordError = touched.password && passwordError;

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <AnimatePresence>{entering && <LoadingScreen key="splash" />}</AnimatePresence>
      <aside className="relative hidden overflow-hidden bg-ink bg-[radial-gradient(70%_60%_at_100%_0%,#3b6fe0_0%,transparent_60%),radial-gradient(60%_50%_at_0%_100%,#5b4fd6_0%,transparent_60%)] px-[64px] py-[48px] text-white xl:px-[96px] lg:flex lg:flex-col lg:justify-between">
        <Brand className="relative text-white" />
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        >
          <h1 className="relative max-w-md text-display text-white">
            The connection is just <span className="text-[#a9c4ff]">the beginning.</span>
          </h1>
          <p className="relative mt-5 max-w-sm text-title leading-relaxed text-white/80">
            Keep track of what you discussed, what you agreed to do, and when to follow up. Nothing
            is sent without your approval.
          </p>
          <ul className="mt-10 grid max-w-md gap-3" aria-label="What Grid helps with">
            {[
              {
                icon: PartyPopper,
                who: 'Nina Okafor',
                text: 'Promoted to senior analyst',
                tag: 'Milestone',
                delay: 0.15,
              },
              {
                icon: Link2,
                who: 'Maya & Jordan',
                text: 'Introduced last week. They have met.',
                tag: 'Introduction',
                delay: 0.3,
              },
              {
                icon: Sparkles,
                who: 'You',
                text: 'Next time: agree on a next step',
                tag: 'Reflection',
                delay: 0.45,
              },
            ].map((c) => (
              <motion.li
                key={c.who}
                initial={reduce ? false : { opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: c.delay, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                className="flex items-center gap-3 rounded-card border border-white/15 bg-white/10 p-3.5 backdrop-blur"
              >
                <Face name={c.who} size={40} className="ring-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-body font-semibold text-white">{c.who}</p>
                  <p className="truncate text-ui text-white/75">{c.text}</p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-caption font-bold text-white">
                  <c.icon size={12} aria-hidden="true" /> {c.tag}
                </span>
              </motion.li>
            ))}
          </ul>
        </motion.div>
        <p className="relative text-small text-white/70">
          Your data stays yours. Export it at any time.
        </p>
      </aside>
      <main
        id="main"
        className="flex items-center justify-center px-5 py-10"
        aria-labelledby={headingId}
      >
        <div className="w-full max-w-sm">
          <Brand className="mb-8 lg:hidden" />
          {prototype && !sample && (
            <div
              role="tablist"
              aria-label="Log in or create an account"
              className="mb-6 grid grid-cols-2 rounded-full bg-surface-2 p-1"
              id={tabsId}
            >
              {(
                [
                  ['login', 'Log in'],
                  ['signup', 'Create account'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  id={`${tabsId}-${m}`}
                  aria-selected={mode === m}
                  aria-controls={`${tabsId}-panel`}
                  tabIndex={mode === m ? 0 : -1}
                  onClick={() => switchMode(m)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                      e.preventDefault();
                      const next = m === 'login' ? 'signup' : 'login';
                      switchMode(next);
                      document.getElementById(`${tabsId}-${next}`)?.focus();
                    }
                  }}
                  className={cn(
                    'pressable relative h-11 rounded-full text-body font-semibold',
                    mode === m ? 'text-fg' : 'text-muted hover:text-fg',
                  )}
                >
                  {mode === m && (
                    <motion.span
                      layoutId="auth-tab"
                      className="absolute inset-0 rounded-full bg-surface ring-1 ring-line"
                      transition={
                        reduce ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 38 }
                      }
                    />
                  )}
                  <span className="relative">{label}</span>
                </button>
              ))}
            </div>
          )}
          <h2 id={headingId} className="text-page leading-tight">
            {sample
              ? demoSent
                ? demoSent.sent
                  ? 'Check your inbox'
                  : 'Your demo is ready'
                : 'Try our demo today'
              : mode === 'signup'
                ? 'Create your account'
                : 'Log in to Grid'}
          </h2>
          <p className="mt-1.5 text-body text-muted">
            {sample
              ? demoSent
                ? demoSent.sent
                  ? `We sent a link to ${email.trim()}. Or open the demo now.`
                  : demoSent.note ||
                    'We couldn’t send the email just now, but you can open the demo here.'
                : 'Enter your email and we’ll send you a link to a demo account that’s been using Grid for a couple of months. You can open it straight away too.'
              : mode === 'signup'
                ? 'Setup takes about a minute.'
                : 'Enter your details to continue.'}
          </p>
          {!sample && (sso.google || sso.linkedin || sso.microsoft || sso.saml) && (
            <>
              <div className="mt-6 grid gap-2" role="group" aria-label="Continue with">
                {(
                  [
                    ['linkedin', sso.linkedin, <LinkedInMark key="l" />, 'LinkedIn'],
                    ['google', sso.google, <GoogleMark key="g" />, 'Google'],
                    ['microsoft', sso.microsoft, <MicrosoftMark key="m" />, 'Microsoft'],
                  ] as const
                )
                  .filter(([, on]) => on)
                  .map(([id, , mark, name]) => (
                    <Button
                      key={id}
                      variant="secondary"
                      size="lg"
                      className="w-full"
                      disabled={busy}
                      onClick={() => void single(id)}
                    >
                      {mark} Continue with {name}
                    </Button>
                  ))}
                {sso.saml && (
                  <Button
                    variant="ghost"
                    size="lg"
                    className="w-full"
                    disabled={busy}
                    onClick={() => void single('sso')}
                  >
                    <Building2 size={16} aria-hidden="true" /> School or work SSO
                  </Button>
                )}
              </div>
              <div
                className="my-5 flex items-center gap-3 text-small text-muted"
                aria-hidden="true"
              >
                <span className="h-px flex-1 bg-line" />
                or with email
                <span className="h-px flex-1 bg-line" />
              </div>
            </>
          )}
          {sample && demoSent ? (
            <div className="mt-6 flex flex-col gap-3">
              <Button
                size="lg"
                className="w-full"
                onClick={() => void enterDemo()}
                disabled={busy}
                aria-busy={busy}
              >
                {busy ? 'One moment…' : 'Open the demo'}
                {!busy && <ArrowRight size={16} aria-hidden="true" />}
              </Button>
              <a
                href={teamUrl}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-line bg-surface text-ui font-semibold text-fg transition-colors hover:border-line-strong"
              >
                <MessageCircle size={16} aria-hidden="true" />
                Talk to our team
              </a>
              <button
                type="button"
                onClick={() => {
                  setDemoSent(null);
                  setTouched({});
                }}
                className="self-center text-ui font-semibold text-accent hover:text-accent-strong"
              >
                Use a different email
              </button>
            </div>
          ) : (
            <form
              data-enter-submits
              id={`${tabsId}-panel`}
              role={prototype ? 'tabpanel' : undefined}
              aria-labelledby={prototype ? `${tabsId}-${mode}` : undefined}
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
              className={cn(
                'flex flex-col gap-4',
                (sample || !(sso.google || sso.linkedin || sso.microsoft || sso.saml)) && 'mt-6',
              )}
            >
              <Field label="Email address" error={showEmailError ? emailError : undefined}>
                {(fid) => (
                  <input
                    ref={emailRef}
                    id={fid}
                    className="field"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoFocus
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    // Leaving an empty field isn't a mistake: only check it once something's typed (or on
                    // submit). Otherwise the error appears mid-click and pushes the links out from under
                    // the pointer, so "Create an account" needed two clicks.
                    onBlur={() => email.trim() && setTouched((t) => ({ ...t, email: true }))}
                    aria-invalid={showEmailError ? true : undefined}
                    aria-describedby={showEmailError ? `${fid}-error` : undefined}
                    required
                  />
                )}
              </Field>
              {!sample && (
                <Field label="Password" error={showPasswordError ? passwordError : undefined}>
                  {(fid) => (
                    <div className="relative">
                      <input
                        ref={passwordRef}
                        id={fid}
                        className="field pr-12"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        onBlur={() => password && setTouched((t) => ({ ...t, password: true }))}
                        aria-invalid={showPasswordError ? true : undefined}
                        aria-describedby={showPasswordError ? `${fid}-error` : undefined}
                        required
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        aria-pressed={showPassword}
                        onClick={() => setShowPassword((v) => !v)}
                        className="pressable absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"
                      >
                        {showPassword ? (
                          <EyeOff size={18} aria-hidden="true" />
                        ) : (
                          <Eye size={18} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  )}
                </Field>
              )}
              {/* Same row in both modes so the button never jumps when you switch tabs. */}
              {!sample && (
                <p
                  className={cn(
                    '-mt-1 text-right text-ui',
                    (mode !== 'login' || sample) && 'hidden',
                  )}
                  aria-hidden={mode !== 'login'}
                >
                  <button
                    tabIndex={mode === 'login' ? 0 : -1}
                    type="button"
                    className="font-semibold text-accent transition-colors hover:text-accent-strong"
                    onClick={() => {
                      if (emailError) {
                        setTouched((t) => ({ ...t, email: true }));
                        emailRef.current?.focus();
                        return;
                      }
                      if (!prototype) return void emailLink();
                      setMessage(
                        `If an account exists for ${email.trim()}, we’ve emailed a link to reset your password.`,
                      );
                    }}
                  >
                    Forgot your password?
                  </button>
                </p>
              )}
              <Button
                size="lg"
                // Stays off until the email is valid (and, with passwords, one is typed).
                disabled={busy || !!emailError || !!passwordError}
                type="submit"
                aria-busy={busy}
                className="mt-1 w-full"
              >
                {busy
                  ? 'One moment…'
                  : sample
                    ? 'Try our demo today'
                    : mode === 'signup'
                      ? 'Create account'
                      : 'Log in'}
                {!busy && <ArrowRight size={16} aria-hidden="true" />}
              </Button>
              {!prototype && (
                <button
                  type="button"
                  onClick={() => void emailLink()}
                  disabled={busy}
                  className="-mt-1 self-center text-ui font-semibold text-accent hover:text-accent-strong disabled:opacity-60"
                >
                  Email me a sign-in link instead
                </button>
              )}
            </form>
          )}
          <p role="status" aria-live="polite" className="mt-4 min-h-5 text-ui text-fg">
            {message}
          </p>
          {error && (
            <p
              className="mt-2 rounded-field bg-danger-soft px-4 py-3 text-ui font-medium text-danger"
              role="alert"
            >
              {error}
            </p>
          )}
          {/* Shown in every mode, so people can always find the other path. */}
          {
            <p className="mt-4 text-ui text-muted">
              {sample ? (
                <>
                  Want your own account?{' '}
                  <a
                    href="/login?mode=signup"
                    className="font-semibold text-accent transition-colors hover:text-accent-strong"
                  >
                    Create one
                  </a>
                </>
              ) : mode === 'signup' ? (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    className="font-semibold text-accent transition-colors hover:text-accent-strong"
                    onClick={() => switchMode('login')}
                  >
                    Log in
                  </button>
                </>
              ) : (
                <>
                  Don’t have an account?{' '}
                  <button
                    type="button"
                    className="font-semibold text-accent transition-colors hover:text-accent-strong"
                    onClick={() => switchMode('signup')}
                  >
                    Create an account
                  </button>
                </>
              )}
            </p>
          }
          <p className="mt-6 text-small text-muted">
            By continuing, you agree to our{' '}
            <a href="/terms" className="font-medium text-fg underline underline-offset-4">
              Terms
            </a>{' '}
            and{' '}
            <a href="/privacy" className="font-medium text-fg underline underline-offset-4">
              Privacy Policy
            </a>
            .
          </p>
        </div>
      </main>
    </div>
  );
}

/** Provider marks: plain, recognisable, decorative (the button text names the provider). */
function LinkedInMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#0A66C2"
        d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"
      />
    </svg>
  );
}
function MicrosoftMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="0" y="0" width="7.5" height="7.5" fill="#f25022" />
      <rect x="8.5" y="0" width="7.5" height="7.5" fill="#7fba00" />
      <rect x="0" y="8.5" width="7.5" height="7.5" fill="#00a4ef" />
      <rect x="8.5" y="8.5" width="7.5" height="7.5" fill="#ffb900" />
    </svg>
  );
}
function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.5 5.8c4.4-4 6.8-10 6.8-17.2z"
      />
      <path
        fill="#FBBC05"
        d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.2 0-11.5-4.2-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"
      />
    </svg>
  );
}
