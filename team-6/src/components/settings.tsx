'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AudioLines,
  Bell,
  Check,
  CreditCard,
  Copy,
  Download,
  KeyRound,
  Linkedin,
  LogOut,
  Play,
  Plug,
  Save,
  ShieldCheck,
  Square,
  SunMoon,
  UserRound,
} from 'lucide-react';
import { useWorkspace, jsonRequest } from './workspace';
import { Button } from './ui/button';
import { Chip, Face, Field, PageHeader, SectionHead, Segmented, Switch, useToast } from './ui/kit';
import { useSpeaking } from './use-voice';
import { setVoiceChoice, voiceChoice, type VoiceChoice } from '@/lib/voices';
import { cn } from '@/lib/utils';
import { personPayload } from './ask-for-chat';
import { PRODUCT } from '@/lib/product';
import { siteUrl } from '@/lib/env';
import { monthlyCycles, plans } from '@/lib/entitlements';
import { connectMcp, type McpSession } from '@/lib/mcp/client';
import type { LinkedInIdentity } from '@/lib/mcp/linkedin';
import { fromExport } from '@/lib/professional';
import { DEFAULT_ENGAGEMENT, type EngagementPrefs } from '@/lib/engagement';
import type { RecKind } from '@/lib/recommend';
import { GOALS, INTERESTS, OFFERS, STYLES, type Badge } from '@/lib/circle';
import type { Prefs } from '@/lib/types';
const DEFAULT_PREFS: Prefs = {
  stage: '',
  goals: [],
  interests: [],
  offers: [],
  styles: [],
  rhythm: 2,
  open_to_new: true,
};
import { markdownExport } from '@/lib/export';
export function Settings({ billingEnabled }: { billingEnabled: boolean }) {
  const { state, command, demo } = useWorkspace();
  const router = useRouter();
  const [form, setForm] = useState({ ...state.profile });
  const [prefs, setPrefs] = useState<Prefs>({ ...DEFAULT_PREFS, ...(state.profile.prefs || {}) });
  const pick = (key: 'goals' | 'interests' | 'offers' | 'styles', items: Badge[], max: number) => (
    <div className="flex flex-wrap gap-1.5">
      {items.map((b) => (
        <Chip
          key={b.id}
          label={b.label}
          icon={b.icon}
          tint={b.tint}
          size="sm"
          pressed={prefs[key].includes(b.label)}
          onToggle={() =>
            setPrefs((p) => ({
              ...p,
              [key]: p[key].includes(b.label)
                ? p[key].filter((x) => x !== b.label)
                : [...p[key], b.label].slice(-max),
            }))
          }
        />
      ))}
    </div>
  );
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState('');
  async function save() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      new Intl.DateTimeFormat('en', { timeZone: form.timezone });
      const { name, background, goal, timezone, onboarded } = form;
      await command({
        action: 'profile',
        payload: { name, background, goal, timezone, onboarded, prefs },
      });
      setMessage('Your changes are saved.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function exportData(format: 'json' | 'markdown') {
    if (!demo) {
      const anchor = document.createElement('a');
      anchor.href = '/api/account?format=' + format;
      anchor.download = '';
      anchor.click();
      return;
    }
    const text = format === 'json' ? JSON.stringify(state, null, 2) : markdownExport(state);
    const blob = new Blob([text], {
      type: format === 'json' ? 'application/json' : 'text/markdown',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `grid-export.${format === 'json' ? 'json' : 'md'}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setMessage('Your export is ready.');
  }
  async function signOut() {
    await jsonRequest('/api/auth', { mode: 'logout' });
    router.push('/login');
    router.refresh();
  }
  async function remove() {
    setBusy(true);
    setError('');
    try {
      await jsonRequest('/api/account', { confirm });
      if (demo) localStorage.removeItem(`grid:${state.profile.id}`);
      for (const key of Object.keys(sessionStorage)) {
        if (
          key.includes(state.profile.id) ||
          state.chats.some((c) => key === 'grid:followup:' + c.id)
        )
          sessionStorage.removeItem(key);
      }
      router.push('/login');
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader title="Settings" />
      {PRODUCT.publicProfile && <PublicProfile />}
      <SettingsLayout>
        {(active) => (
          <>
            {active === 'profile' && (
              <section id="profile" aria-labelledby="profile-title">
                <h2 id="profile-title" className="text-section">
                  Profile
                </h2>
                <p className="mt-1 text-ui text-muted">
                  Grid uses this to order suggestions and to shape prep. Nobody else sees it.
                </p>
                <form
                  className="card mt-4 flex flex-col gap-5 p-5 md:p-6"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void save();
                  }}
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    {(['name', 'timezone', 'goal', 'background'] as const).map((key) => (
                      <Field
                        key={key}
                        label={
                          {
                            name: 'Your name',
                            background: 'A line about you',
                            goal: 'Your goal right now',
                            timezone: 'Time zone',
                          }[key]
                        }
                        hint={
                          {
                            name: undefined,
                            background:
                              'For example: Switching from marketing into product design.',
                            goal: 'The one thing you are working toward. Suggestions that fit it come first.',
                            timezone: 'For example America/Toronto. Sets “today” and quiet hours.',
                          }[key]
                        }
                        className={key === 'background' || key === 'goal' ? 'sm:col-span-2' : ''}
                      >
                        {(fid) => (
                          <input
                            id={fid}
                            className="field"
                            value={form[key]}
                            maxLength={key === 'timezone' ? 100 : 1000}
                            onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                            placeholder={key === 'timezone' ? 'America/Toronto' : ''}
                          />
                        )}
                      </Field>
                    ))}
                  </div>
                  <div className="flex flex-col gap-4 border-t border-line pt-5">
                    {(
                      [
                        ['What you’re here for', 'goals', GOALS, 3],
                        ['What you’re into', 'interests', INTERESTS, 12],
                      ] as const
                    ).map(([label, key, items, max]) => (
                      <div key={key}>
                        <h3 className="mb-2 font-sans text-ui font-semibold tracking-normal">
                          {label}
                        </h3>
                        {pick(key, items, max)}
                      </div>
                    ))}
                    <details className="group">
                      <summary className="flex h-11 cursor-pointer list-none items-center gap-2 text-ui font-semibold text-accent">
                        More about you (optional)
                        <span className="text-small font-normal text-muted">
                          what you can help with, how you like to meet
                        </span>
                      </summary>
                      <div className="mt-2 flex flex-col gap-4">
                        {(
                          [
                            ['What you can help with', 'offers', OFFERS, 8],
                            ['How you like to connect', 'styles', STYLES, 6],
                          ] as const
                        ).map(([label, key, items, max]) => (
                          <div key={key}>
                            <h3 className="mb-2 font-sans text-ui font-semibold tracking-normal">
                              {label}
                            </h3>
                            {pick(key, items, max)}
                          </div>
                        ))}
                      </div>
                    </details>
                    {PRODUCT.discover && (
                      <Switch
                        checked={prefs.open_to_new}
                        onChange={() => setPrefs((p) => ({ ...p, open_to_new: !p.open_to_new }))}
                        label="Show me people I might click with"
                        hint="Suggested connections on Home and in Discover."
                      />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
                    <p
                      className="text-small font-semibold text-accent"
                      role="status"
                      aria-live="polite"
                    >
                      {message}
                    </p>
                    <Button disabled={busy}>
                      <Save size={14} aria-hidden="true" /> Save changes
                    </Button>
                  </div>
                  {error && (
                    <p className="text-small text-danger" role="alert">
                      {error}
                    </p>
                  )}
                </form>
              </section>
            )}
            {active === 'account' && (
              <section id="account" aria-labelledby="account-title">
                <h2 id="account-title" className="text-section">
                  Account
                </h2>
                <p className="mt-1 text-ui text-muted">
                  {demo
                    ? 'You’re using the demo. Everything stays in this browser.'
                    : 'How you sign in, and leaving Grid.'}
                </p>
                <div className="card mt-4 divide-y divide-line">
                  <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 md:px-6">
                    <div className="min-w-0">
                      <h3 className="text-body">Sign out</h3>
                      <p className="mt-0.5 text-ui text-muted">Sign out of Grid on this device.</p>
                    </div>
                    <Button variant="secondary" size="sm" onClick={() => void signOut()}>
                      <LogOut size={15} aria-hidden="true" /> Sign out
                    </Button>
                  </div>
                  <div className="px-5 py-4 md:px-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-body text-danger">Delete account</h3>
                        <p className="mt-0.5 text-ui text-muted">
                          Permanently removes all your Grid data. Export first if you want to keep
                          anything.
                        </p>
                      </div>
                      {!deleting && (
                        <Button variant="danger" size="sm" onClick={() => setDeleting(true)}>
                          Delete account…
                        </Button>
                      )}
                    </div>
                    {deleting && (
                      <div className="mt-4 flex flex-col gap-3">
                        <Field label="Type DELETE to confirm. This can’t be undone.">
                          {(fid) => (
                            <input
                              id={fid}
                              className="field"
                              value={confirm}
                              onChange={(e) => setConfirm(e.target.value)}
                              autoComplete="off"
                            />
                          )}
                        </Field>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="danger"
                            disabled={confirm !== 'DELETE' || busy}
                            onClick={() => void remove()}
                          >
                            Delete permanently
                          </Button>
                          <Button
                            variant="ghost"
                            onClick={() => {
                              setDeleting(false);
                              setConfirm('');
                            }}
                          >
                            Keep my account
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}
            {active === 'plan' && <PlanSettings billingEnabled={billingEnabled} />}
            {active === 'suggestions' && <RecommendationSettings />}
            {active === 'voice' && <VoiceSettings />}
            {active === 'appearance' && <AppearanceSettings />}
            {active === 'connectors' && <Connectors />}
            {active === 'linkedin' && <LinkedInSettings />}
            {active === 'data' && (
              <section id="data" aria-labelledby="data-title">
                <h2 id="data-title" className="text-section">
                  Data and privacy
                </h2>
                <p className="mt-1 flex items-start gap-2 text-ui text-muted">
                  <ShieldCheck
                    size={16}
                    className="mt-0.5 shrink-0 text-accent"
                    aria-hidden="true"
                  />
                  <span>
                    Your notes are private and never used to train AI models. Grid never scrapes
                    profiles, records conversations or sends messages.{' '}
                    <Link className="font-semibold text-accent" href="/privacy">
                      Privacy policy
                    </Link>
                  </span>
                </p>
                <div className="card mt-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 md:px-6">
                    <div className="min-w-0">
                      <h3 className="text-body">Export everything</h3>
                      <p className="mt-0.5 text-ui text-muted">
                        People, conversations, notes, reflections and preferences.
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="secondary" size="sm" onClick={() => exportData('json')}>
                        <Download size={15} aria-hidden="true" /> JSON
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => exportData('markdown')}>
                        <Download size={15} aria-hidden="true" /> Markdown
                      </Button>
                    </div>
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </SettingsLayout>
    </>
  );
}

/** The plans, and the one this account is on. Shown in every environment; upgrades need billing. */
function PlanSettings({ billingEnabled }: { billingEnabled: boolean }) {
  const { state, demo } = useWorkspace();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const sub = state.subscription;
  const current = sub.plan === 'pro' ? 'pro' : 'free';
  const isDemo = sub.status === 'demo';
  const canPay = billingEnabled && !demo;
  const renews =
    current === 'pro' && sub.current_period_end && !isDemo
      ? new Date(sub.current_period_end).toLocaleDateString(undefined, {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      : null;
  const used = monthlyCycles(state.chats);
  async function billing(action: 'checkout' | 'portal') {
    setBusy(true);
    try {
      const data = await jsonRequest('/api/billing', { action, interval: 'monthly' });
      if (data.url) window.location.href = data.url;
    } catch (e) {
      toast({ text: (e as Error).message });
      setBusy(false);
    }
  }
  const note = isDemo
    ? 'This demo account is on Pro, so every feature is open.'
    : !canPay
      ? 'Upgrades aren’t available in this preview. Everything here stays in this browser.'
      : current === 'pro'
        ? renews
          ? `Your plan renews on ${renews}.`
          : 'Thanks for supporting Grid.'
        : 'Upgrade any time. You can cancel from here whenever you like.';
  return (
    <section id="plan" aria-labelledby="plan-title">
      <h2 id="plan-title" className="text-section">
        Plan
      </h2>
      <p className="mt-1 text-ui text-muted">
        You’re on <span className="font-semibold text-fg">{plans[current].name}</span>. {note}
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {(['free', 'pro'] as const).map((id) => {
          const p = plans[id];
          const mine = id === current;
          return (
            <div
              key={id}
              className={cn(
                'card flex flex-col p-5 md:p-6',
                mine && 'border-accent ring-1 ring-accent',
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-title">{p.name}</h3>
                {mine && (
                  <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-caption font-semibold text-accent">
                    Current plan
                  </span>
                )}
              </div>
              <p className="mt-2">
                <span className="text-page">${p.monthly}</span>
                <span className="text-ui text-muted">
                  {p.monthly ? ` / month, or $${p.yearly} a year` : ' forever'}
                </span>
              </p>
              <ul className="mt-4 flex flex-1 flex-col gap-2">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2 text-ui">
                    <Check size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                    {f}
                  </li>
                ))}
              </ul>
              {mine && id === 'free' && (
                <p className="mt-4 text-caption text-muted">
                  This month: {Math.min(used, p.cycles)} of {p.cycles} prep cycles ·{' '}
                  {Math.min(state.people.length, p.people)} of {p.people} people
                </p>
              )}
              {canPay && !isDemo && (
                <div className="mt-5">
                  {mine && id === 'pro' && sub.stripe_customer_id ? (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void billing('portal')}
                    >
                      Manage billing
                    </Button>
                  ) : !mine && id === 'pro' ? (
                    <Button disabled={busy} onClick={() => void billing('checkout')}>
                      Upgrade to Pro
                    </Button>
                  ) : null}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

const GROUPS = [
  {
    label: 'Account',
    items: [
      ['profile', 'Profile', UserRound],
      ['plan', 'Plan', CreditCard],
      ['account', 'Account', KeyRound],
    ],
  },
  {
    label: 'Preferences',
    items: [
      ['suggestions', 'Notifications', Bell],
      ['voice', 'Voice', AudioLines],
      ['appearance', 'Appearance', SunMoon],
    ],
  },
  {
    label: 'Integrations',
    items: [
      ['connectors', 'Connectors', Plug],
      ['linkedin', 'LinkedIn', Linkedin],
    ],
  },
  { label: 'System', items: [['data', 'Data and privacy', ShieldCheck]] },
] as const;
type SectionId = (typeof GROUPS)[number]['items'][number][0];
const IDS = GROUPS.flatMap((g) => g.items.map((i) => i[0])) as SectionId[];

/**
 * Settings as most products lay it out: grouped sections on the left, one section at a time on the
 * right. The URL hash names the section, so links like /app/settings#connectors still land there.
 */
function SettingsLayout({ children }: { children: (active: SectionId) => React.ReactNode }) {
  const [active, setActive] = useState<SectionId>('profile');
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.slice(1) as SectionId;
      if (IDS.includes(h)) setActive(h);
    };
    queueMicrotask(read);
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  const go = (id: SectionId) => (e: React.MouseEvent) => {
    e.preventDefault();
    setActive(id);
    history.replaceState(null, '', '#' + id);
    window.scrollTo({ top: 0 });
  };
  return (
    <div className="grid gap-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12">
      <nav aria-label="Settings" className="max-lg:-mx-4 max-lg:overflow-x-auto max-lg:px-4">
        <div className="flex gap-1 lg:sticky lg:top-6 lg:flex-col lg:gap-6">
          {GROUPS.map((g) => (
            <div key={g.label} className="contents lg:block">
              <p className="mb-1.5 hidden px-3 text-caption font-semibold uppercase tracking-wide text-faint lg:block">
                {g.label}
              </p>
              <ul className="contents lg:flex lg:flex-col lg:gap-0.5">
                {g.items.map(([id, label, Icon]) => (
                  <li key={id} className="shrink-0">
                    <a
                      href={`#${id}`}
                      onClick={go(id)}
                      aria-current={active === id ? 'page' : undefined}
                      className={cn(
                        'flex h-9 items-center gap-2.5 whitespace-nowrap rounded-field px-3 text-ui transition-colors',
                        active === id
                          ? 'bg-accent-soft font-semibold text-accent-strong dark:text-accent'
                          : 'text-muted hover:bg-surface-2 hover:text-fg',
                      )}
                    >
                      <Icon size={16} aria-hidden="true" className="max-lg:hidden" />
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </nav>
      <div className="min-w-0 max-w-3xl">{children(active)}</div>
    </div>
  );
}

/** The practice partner's voice: a woman's or a man's, with a short preview. */
function VoiceSettings() {
  const [v, setV] = useState<VoiceChoice>('woman');
  useEffect(() => queueMicrotask(() => setV(voiceChoice())), []);
  const { say, speaking, stop } = useSpeaking();
  const choose = (next: VoiceChoice) => {
    setVoiceChoice(next);
    setV(next);
    window.dispatchEvent(new Event('grid:voice'));
  };
  return (
    <section id="voice" aria-labelledby="voice-title">
      <h2 id="voice-title" className="text-section">
        Voice
      </h2>
      <p className="mt-1 max-w-[62ch] text-ui text-muted">
        The voice of the person you rehearse with. Their lines are always shown as captions too.
      </p>
      <div className="card mt-4 flex flex-wrap items-center justify-between gap-4 px-5 py-4 md:px-6">
        <div className="min-w-0">
          <h3 className="text-body">Practice partner</h3>
          <p className="mt-0.5 text-ui text-muted">You can also switch during a rehearsal.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Practice partner voice"
            value={v}
            onChange={choose}
            options={[
              { value: 'woman', label: 'Woman' },
              { value: 'man', label: 'Man' },
            ]}
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              speaking
                ? stop()
                : say('Hi, thanks for making time today. What would you like to talk about?')
            }
          >
            {speaking ? (
              <Square size={13} aria-hidden="true" />
            ) : (
              <Play size={13} aria-hidden="true" />
            )}
            {speaking ? 'Stop' : 'Preview'}
          </Button>
        </div>
      </div>
    </section>
  );
}

/** Light, dark, or follow the system. */
function AppearanceSettings() {
  const [t, setT] = useState<'light' | 'dark' | 'system'>('system');
  useEffect(
    () =>
      queueMicrotask(() => {
        try {
          const v = localStorage.getItem('grid:theme');
          setT(v === 'light' || v === 'dark' ? v : 'system');
        } catch {
          /* stays on system */
        }
      }),
    [],
  );
  const choose = (next: 'light' | 'dark' | 'system') => {
    setT(next);
    try {
      if (next === 'system') localStorage.removeItem('grid:theme');
      else localStorage.setItem('grid:theme', next);
    } catch {
      /* applies for this visit only */
    }
    const dark =
      next === 'dark' ||
      (next === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
  };
  return (
    <section id="appearance" aria-labelledby="appearance-title">
      <h2 id="appearance-title" className="text-section">
        Appearance
      </h2>
      <p className="mt-1 text-ui text-muted">Saved on this device.</p>
      <div className="card mt-4 flex flex-wrap items-center justify-between gap-4 px-5 py-4 md:px-6">
        <div className="min-w-0">
          <h3 className="text-body">Theme</h3>
          <p className="mt-0.5 text-ui text-muted">System follows your device’s setting.</p>
        </div>
        <Segmented
          label="Theme"
          value={t}
          onChange={choose}
          options={[
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
            { value: 'system', label: 'System' },
          ]}
        />
      </div>
    </section>
  );
}

/** What other people on Grid see: your name and what you are about. Progress stays private. */
function PublicProfile() {
  const { state } = useWorkspace();
  const p = state.profile;
  return (
    <section className="mb-10" aria-labelledby="public-title">
      <SectionHead
        id="public-title"
        title="Public profile"
        aside="Your progress is never shown here"
      />
      <div className="card flex flex-wrap items-center gap-5 p-6">
        <Face name={p.name || 'You'} size={64} />
        <div className="min-w-0 flex-1 basis-[240px]">
          <h3 className="text-section">{p.name || 'Your name'}</h3>
          <p className="mt-0.5 text-ui text-muted">
            {p.background || 'Add a line about yourself in Profile below.'}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(p.prefs?.interests || []).slice(0, 4).map((i) => (
              <Chip key={i} label={i} size="sm" />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Where suggestions may reach you. Pushes and the digest are off unless you turn them on. */
function RecommendationSettings() {
  const { state, command } = useWorkspace();
  const p = state.profile;
  const e = { ...DEFAULT_ENGAGEMENT, ...(p.engagement || {}) };
  const save = (patch: Partial<EngagementPrefs>) =>
    void command({
      action: 'profile',
      payload: {
        name: p.name,
        background: p.background,
        goal: p.goal,
        timezone: p.timezone,
        onboarded: p.onboarded,
        engagement: { ...e, ...patch },
      },
    });
  const kinds: [RecKind, string][] = [
    ['prep', 'Prep before a chat'],
    ['capture', 'Notes after a chat'],
    ['event_capture', 'Notes after an event'],
    ['commitment', 'Things you said you’d do'],
    ['reflect', 'Reflecting on a chat'],
    ['follow_up', 'Thank-yous and follow-ups'],
    ['practice', 'Practice'],
    ['reconnect', 'Check-in rhythms you set'],
    ['intro', 'Intro ideas'],
    ['skill', 'Skills to explore'],
    ['ask', 'Asks for a chat'],
    ['new_role', 'New roles from LinkedIn'],
  ];
  return (
    <section id="suggestions" aria-labelledby="suggestions-title">
      <h2 id="suggestions-title" className="text-section">
        Suggestions and reminders
      </h2>
      <p className="mt-1 max-w-[62ch] text-ui text-muted">
        Grid suggests at most three things on Home, and only when a conversation, note or promise
        gives it a reason. Nothing interrupts you unless you turn it on. Changes save as you go.
      </p>
      <div className="card mt-4 divide-y divide-line">
        <div className="px-5 py-4 md:px-6">
          <h3 className="text-body">What Grid may suggest</h3>
          <p className="mt-0.5 text-ui text-muted">Turn off any kind you don’t want.</p>
          <div
            className="mt-3 flex flex-wrap gap-1.5"
            role="group"
            aria-label="Kinds of suggestion"
          >
            {kinds.map(([k, label]) => (
              <Chip
                key={k}
                label={label}
                icon={null}
                size="sm"
                pressed={!e.mutedKinds.includes(k)}
                onToggle={() =>
                  save({
                    mutedKinds: e.mutedKinds.includes(k)
                      ? e.mutedKinds.filter((x) => x !== k)
                      : [...e.mutedKinds, k],
                  })
                }
              />
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-3 px-5 py-4 md:px-6">
          <h3 className="text-body">When Grid may reach you outside the app</h3>
          <Switch
            plain
            checked={e.notifications === 'urgent-only'}
            onChange={() =>
              save({ notifications: e.notifications === 'off' ? 'urgent-only' : 'off' })
            }
            label="Remind me before a chat I planned"
            hint="Only within 24 hours of the chat. At most one a day. Never 9pm–8am."
          />
          <Switch
            plain
            checked={e.digest === 'weekly'}
            onChange={() => save({ digest: e.digest === 'off' ? 'weekly' : 'off' })}
            label="Weekly summary"
            hint="Sundays. Skipped when there’s nothing worth your time."
          />
          <p className="text-small text-muted">
            Grid keeps these choices now. Sending reminders and summaries isn’t switched on yet.
          </p>
        </div>
      </div>
    </section>
  );
}

function Row({
  title,
  detail,
  action,
  children,
}: {
  title: string;
  detail: React.ReactNode;
  action: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 md:px-6">
      <div className="min-w-0 flex-1 basis-[260px]">
        <h3 className="text-body">{title}</h3>
        <p className="mt-0.5 text-ui text-muted">{detail}</p>
        {children}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">{action}</div>
    </li>
  );
}

/**
 * LinkedIn, in one place: what you've brought in, whose backgrounds you've kept, where it's used,
 * and a way to remove all of it. Grid never connects to the account; everything here came from a
 * file you chose or text you pasted.
 */
function LinkedInSettings() {
  const { state, command } = useWorkspace();
  const toast = useToast();
  const mine = state.profile.professional || [];
  const withBackground = state.people.filter(
    (p) => (p.background || []).length > 0 || !!p.linkedin_url,
  );
  const asks = state.people.filter((p) => p.ask && p.ask.status !== 'declined');
  const waiting = asks.filter((p) => p.ask?.status === 'waiting').length;
  const latest = mine
    .map((i) => i.importedAt)
    .sort()
    .at(-1);
  const count = (field: string) => mine.filter((i) => i.field === field).length;
  const [busy, setBusy] = useState(false);

  async function clearBackgrounds(includeMine: boolean) {
    const what = includeMine
      ? 'everything you brought in from LinkedIn (your details, and the backgrounds and profile links you saved for people)'
      : `the backgrounds and profile links you saved for ${withBackground.length} ${withBackground.length === 1 ? 'person' : 'people'}`;
    if (!confirm(`Remove ${what}? Your people, chats and asks stay.`)) return;
    setBusy(true);
    try {
      for (const p of withBackground)
        await command({
          action: 'person',
          payload: { ...personPayload(p), background: [], linkedin_url: '' },
        });
      if (includeMine)
        await command({
          action: 'profile',
          payload: {
            name: state.profile.name,
            background: state.profile.background,
            goal: state.profile.goal,
            timezone: state.profile.timezone,
            onboarded: state.profile.onboarded,
            professional: [],
          },
        });
      toast({
        text: includeMine ? 'Removed everything from LinkedIn.' : 'Removed saved backgrounds.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="linkedin" aria-labelledby="linkedin-title">
      <h2 id="linkedin-title" className="flex items-center gap-2 text-section">
        <Linkedin size={19} className="text-[#0a66c2] dark:text-[#70b5f9]" aria-hidden="true" />
        LinkedIn
      </h2>
      <p className="mt-1 max-w-[62ch] text-ui text-muted">
        What you’ve brought in from LinkedIn, and where Grid uses it. Grid never connects to your
        account, looks anyone up, or sends anything. It only reads files you choose and text you
        paste.
      </p>
      <ul className="card mt-4 divide-y divide-line">
        <Row
          title="Your details"
          detail={
            mine.length
              ? `${count('position')} roles, ${count('education')} schools, ${count('skill')} skills${latest ? `. Last added ${new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(latest))}` : ''}.`
              : 'Your experience, education and skills, from your LinkedIn data export or profile.'
          }
          action={
            <Button asChild size="sm" variant={mine.length ? 'secondary' : 'primary'}>
              <Link href="/app/settings/professional">
                {mine.length ? 'Review' : 'Bring them in'}
              </Link>
            </Button>
          }
        >
          <p className="mt-1.5 text-small text-muted">
            Used for: what you have in common with people, your opener, and practice.
          </p>
        </Row>
        <Row
          title="Backgrounds you’ve kept"
          detail={
            withBackground.length
              ? `From the profiles you pasted or uploaded for ${withBackground.length} ${withBackground.length === 1 ? 'person' : 'people'}.`
              : 'Add someone’s background from their page, or when you add a person. Only what you paste.'
          }
          action={
            withBackground.length ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => void clearBackgrounds(false)}
              >
                Remove all
              </Button>
            ) : (
              <Button asChild size="sm" variant="secondary">
                <Link href="/app/connect?add=1">Add a person</Link>
              </Button>
            )
          }
        >
          {withBackground.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {withBackground.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/app/people/${p.id}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line py-0.5 pl-0.5 pr-2.5 text-small font-medium hover:border-line-strong"
                  >
                    <Face name={p.name} size={20} /> {p.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1.5 text-small text-muted">
            Used for: their path, a question for your plan, and your note when you ask for a chat.
          </p>
        </Row>
        <Row
          title="New roles among your people"
          detail="Upload a newer Connections.csv from your LinkedIn export. Grid compares it only with people already in Grid."
          action={
            <Button asChild size="sm" variant="secondary">
              <Link href="/app/settings/professional">Upload</Link>
            </Button>
          }
        />
        <Row
          title="Asks for a chat"
          detail={
            asks.length
              ? `${asks.length} ${asks.length === 1 ? 'ask' : 'asks'}, ${waiting} waiting for a reply.`
              : 'When you ask someone for a chat from their page, it waits under Asked in Conversations.'
          }
          action={
            <Button asChild size="sm" variant="secondary">
              <Link href="/app/engage">Conversations</Link>
            </Button>
          }
        />
      </ul>
      {(mine.length > 0 || withBackground.length > 0) && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void clearBackgrounds(true)}
          className="mt-3 h-9 rounded-full px-3 text-small font-semibold text-danger hover:bg-danger-soft"
        >
          Remove everything from LinkedIn
        </button>
      )}
    </section>
  );
}

type McpToken = { id: string; label: string; created_at: string; last_used_at: string | null };

/**
 * Connectors (MCP). Grid is an MCP server: connect Claude Desktop, Claude Code or claude.ai and
 * Claude can read your people, conversations and promises, and mark a promise done or move a
 * chat on the board when you ask. LinkedIn sits here as the next connector; until LinkedIn opens
 * connection data to apps like Grid, it comes in through your data export.
 */
function Connectors() {
  const toast = useToast();
  const [tokens, setTokens] = useState<McpToken[] | null>(null);
  const [demo, setDemo] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    jsonRequest('/api/mcp/tokens')
      .then((r) => {
        setTokens(r.tokens);
        setDemo(!!r.demo);
      })
      .catch(() => setTokens([]));
  }, []);
  // The deployed site's address (same on server and client, so no hydration mismatch).
  const url = `${siteUrl}/api/mcp`;
  const token = fresh || (demo ? 'demo' : '<your token>');
  const code = `claude mcp add --transport http grid ${url} --header "Authorization: Bearer ${token}"
claude mcp add --transport http grid-linkedin ${url}/linkedin --header "Authorization: Bearer ${token}"`;
  const desktop = JSON.stringify(
    {
      mcpServers: {
        grid: {
          command: 'npx',
          args: ['-y', 'mcp-remote', url, '--header', `Authorization: Bearer ${token}`],
        },
        'grid-linkedin': {
          command: 'npx',
          args: [
            '-y',
            'mcp-remote',
            `${url}/linkedin`,
            '--header',
            `Authorization: Bearer ${token}`,
          ],
        },
      },
    },
    null,
    2,
  );
  const create = async () => {
    setBusy(true);
    try {
      const r = await jsonRequest('/api/mcp/tokens', { label: 'Claude' });
      setFresh(r.token);
      if (!r.demo) setTokens((await jsonRequest('/api/mcp/tokens')).tokens);
    } catch (e) {
      toast({ text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (id: string) => {
    const res = await fetch('/api/mcp/tokens', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    if (res.ok) setTokens((t) => (t || []).filter((x) => x.id !== id));
    else toast({ text: 'Could not revoke the token.' });
  };
  const copy = (text: string) =>
    void navigator.clipboard.writeText(text).then(() => toast({ text: 'Copied' }));
  return (
    <section id="connectors" aria-labelledby="connectors-title">
      <h2 id="connectors-title" className="flex items-center gap-2 text-section">
        <Plug size={18} aria-hidden="true" /> Connectors
      </h2>
      <p className="mt-1 max-w-[62ch] text-ui text-muted">
        Grid speaks MCP, the open standard Claude uses for connectors. Connect it and Claude can
        answer from your own people, conversations and promises, and keep them up to date when you
        ask.
      </p>
      <ul className="card mt-4 divide-y divide-line">
        <Row
          title="Claude (MCP)"
          detail={
            tokens?.length
              ? `${tokens.length} active ${tokens.length === 1 ? 'token' : 'tokens'}.`
              : 'Read people, chats, promises and Grid’s suggestions. Mark promises done and move chats on the board. Never sends anything.'
          }
          action={
            <Button size="sm" onClick={() => void create()} disabled={busy}>
              {fresh ? 'Create another token' : 'Connect Claude'}
            </Button>
          }
        >
          {fresh && (
            <p className="mt-3 rounded-field bg-surface-2 p-3 text-small">
              <span className="font-semibold">Your token, shown once:</span>{' '}
              <code className="break-all">{fresh}</code>
            </p>
          )}
          <div className="mt-3 flex flex-col gap-3 text-small">
            <Snippet label="Claude Code" text={code} onCopy={copy} />
            <Snippet
              label="Claude Desktop (claude_desktop_config.json)"
              text={desktop}
              onCopy={copy}
            />
            <p className="text-muted">
              claude.ai custom connectors use OAuth sign-in, which Grid does not offer yet. Use
              Claude Desktop or Claude Code for now.
            </p>
          </div>
          {tokens && tokens.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5 text-small">
              {tokens.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{t.label}</span>
                  <span className="text-muted">
                    made {new Date(t.created_at).toLocaleDateString()}
                    {t.last_used_at
                      ? `, last used ${new Date(t.last_used_at).toLocaleDateString()}`
                      : ', not used yet'}
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => void revoke(t.id)}>
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Row>
        <LinkedInConnectorRow url={`${url}/linkedin`} />
      </ul>
    </section>
  );
}

/**
 * Grid's LinkedIn connector (MCP), live: this row is an MCP client of /api/mcp/linkedin. It shows
 * what the connector can read (your LinkedIn sign-in and imported connections) and lets you import
 * or replace your Connections.csv.
 */
function LinkedInConnectorRow({ url }: { url: string }) {
  const toast = useToast();
  const [state, setState] = useState<
    | { kind: 'loading' }
    | { kind: 'error'; message: string }
    | { kind: 'ready'; me: LinkedInIdentity; total: number; tools: string[]; server: string }
  >({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<McpSession | null>(null);
  const refresh = async (s?: McpSession) => {
    try {
      const mcp = s || session || (await connectMcp('/api/mcp/linkedin'));
      setSession(mcp);
      const me = await mcp.call<LinkedInIdentity>('get_profile');
      const list = await mcp.call<{ total: number }>('list_connections', { limit: 1 });
      setState({
        kind: 'ready',
        me,
        total: list.total,
        tools: mcp.tools.map((t) => t.name),
        server: `${mcp.server.title || mcp.server.name} ${mcp.server.version}`,
      });
    } catch (e) {
      setState({ kind: 'error', message: (e as Error).message });
    }
  };
  useEffect(() => {
    queueMicrotask(() => void refresh());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const upload = async (files: FileList | null) => {
    if (!files?.length || !session) return;
    setBusy(true);
    try {
      const parsed = fromExport(
        await Promise.all([...files].map(async (f) => ({ name: f.name, text: await f.text() }))),
      ).connections;
      if (!parsed.length) throw new Error('No connections found. Choose Connections.csv.');
      const out = await session.call<{ saved: number }>('import_connections', {
        connections: parsed.map((c) => ({
          name: c.name,
          position: c.position || '',
          company: c.company || '',
        })),
      });
      toast({ text: `Saved ${out.saved} connections through the connector.` });
      await refresh(session);
    } catch (e) {
      toast({ text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const ready = state.kind === 'ready' ? state : null;
  const sample = ready?.me.signed_in_with === 'sample';
  return (
    <Row
      title="LinkedIn (MCP connector)"
      detail={
        state.kind === 'loading'
          ? 'Connecting to Grid’s LinkedIn connector…'
          : state.kind === 'error'
            ? `The connector didn’t answer: ${state.message}`
            : sample
              ? `Connected. The sample workspace shows ${state.total} sample connections; sign in to import your own.`
              : `Connected. ${
                  state.me.connected
                    ? `LinkedIn sign-in: ${state.me.name ?? 'linked'}.`
                    : `You signed in with ${state.me.signed_in_with}, so there’s no LinkedIn profile to read.`
                } ${state.total ? `${state.total} connections saved from your export.` : 'No connections imported yet.'}`
      }
      action={
        <label
          className={cn(
            'inline-flex h-9 cursor-pointer items-center rounded-full border border-line px-3.5 text-ui font-semibold hover:border-line-strong',
            (busy || !ready || sample) && 'pointer-events-none opacity-50',
          )}
        >
          {busy
            ? 'Importing…'
            : ready?.total
              ? 'Replace Connections.csv'
              : 'Import Connections.csv'}
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(e) => {
              void upload(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
      }
    >
      {ready && (
        <p className="mt-2 text-small text-muted">
          Server {ready.server} at <code className="break-all">{url}</code> · tools:{' '}
          {ready.tools.join(', ')}. LinkedIn only shares connection lists with approved partners, so
          the connector reads your sign-in and the export you choose. It never posts or sends.
        </p>
      )}
    </Row>
  );
}

function Snippet({
  label,
  text,
  onCopy,
}: {
  label: string;
  text: string;
  onCopy: (t: string) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">{label}</span>
        <Button size="sm" variant="ghost" onClick={() => onCopy(text)} aria-label={`Copy ${label}`}>
          <Copy size={13} aria-hidden="true" /> Copy
        </Button>
      </div>
      <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded-field bg-surface-2 p-3 text-caption">
        {text}
      </pre>
    </div>
  );
}
