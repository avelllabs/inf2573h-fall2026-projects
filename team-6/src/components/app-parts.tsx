'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import { Copy, Check, LoaderCircle, Sparkles, ArrowUpRight, PenLine } from 'lucide-react';
import { useWorkspace } from './workspace';
import { Face, Status } from './ui/kit';
import { cn } from '@/lib/utils';
import type { ActionItem, Chat } from '@/lib/types';
export { PageHeader as PageHeading, EmptyState } from './ui/kit';

export function CopyButton({
  text,
  label = 'Copy',
  className,
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);
  return (
    <button
      type="button"
      className={cn(
        'pressable inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-small font-semibold text-muted hover:text-fg',
        className,
      )}
      aria-label={`${label} to clipboard`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          setError(true);
        }
      }}
    >
      {copied ? <Check size={14} className="text-success" /> : <Copy size={14} />}
      <span aria-live="polite">{error ? 'Select to copy' : copied ? 'Copied' : label}</span>
    </button>
  );
}
/*
 * Provenance, one visual language across Grid:
 *   violet sparkle + AI surface  = Grid drafted this (card-insight, text-ai-ink)
 *   plain ink                    = your own words
 *   pen                          = Grid drafted it, you changed it
 * Blue stays for actions, so "Grid wrote this" never reads as "click this".
 */
export function AIBadge({
  state = 'drafted',
  label,
  className,
}: {
  state?: 'drafted' | 'edited' | 'working';
  label?: string;
  className?: string;
}) {
  const text =
    label ||
    (state === 'edited'
      ? 'Edited by you'
      : state === 'working'
        ? 'Grid is drafting'
        : 'Drafted by Grid');
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-caption font-semibold',
        state === 'edited'
          ? 'bg-surface-2 text-muted'
          : 'bg-ai-mark text-ai-ink ring-1 ring-inset ring-ai-line',
        className,
      )}
    >
      {state === 'edited' ? (
        <PenLine size={12} aria-hidden="true" />
      ) : state === 'working' ? (
        <LoaderCircle size={12} className="animate-spin" aria-hidden="true" />
      ) : (
        <Sparkles size={12} aria-hidden="true" />
      )}
      {text}
    </span>
  );
}
export function AIFooter({ mock = false, text }: { mock?: boolean; text?: string }) {
  return (
    <p className="mt-4 flex flex-wrap items-center gap-1.5 text-caption text-muted">
      <Sparkles size={12} className="text-ai-ink" aria-hidden="true" />
      {text || 'Drafted by Grid. Check it before you use it.'}
      {mock && (
        <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-caption font-semibold">
          Sample draft
        </span>
      )}
    </p>
  );
}
export function Generation({ name, kind }: { name: string; kind: 'prep' | 'debrief' }) {
  const [step, setStep] = useState(0);
  const lines =
    kind === 'prep'
      ? [
          `Reading your past chats with ${name}…`,
          'Finding a focus for your conversation…',
          'Putting your pocket prep together…',
        ]
      : [
          'Reading your notes, line by line…',
          'Pulling out what you learned and promised…',
          'Linking each point back to your words…',
        ];
  useEffect(() => {
    const id = setInterval(() => setStep((s) => Math.min(s + 1, 2)), 2800);
    return () => clearInterval(id);
  }, []);
  return (
    <div
      className="card-insight my-4 flex items-center gap-3.5 p-4"
      role="status"
      aria-live="polite"
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ai-mark text-ai-ink">
        <Sparkles size={17} className="animate-pulse" aria-hidden="true" />
      </span>
      <div>
        <p className="text-ui font-semibold text-ai-ink">{lines[step]}</p>
        <p className="text-caption text-muted">Your words are safe. This may take a moment.</p>
      </div>
    </div>
  );
}
export function formatDate(value: string | null, timezone = 'UTC') {
  if (!value) return 'No date set';
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    timeZone: timezone,
  }).format(new Date(value));
}
export function ChatRow({ chat }: { chat: Chat }) {
  const { state } = useWorkspace();
  const p = state.people.find((p) => p.id === chat.person_id);
  return (
    <Link
      className="group flex items-center justify-between gap-4 border-b border-line py-4 last:border-0"
      href={`/app/chats/${chat.id}`}
    >
      <span className="flex items-center gap-3">
        <Face name={p?.name || 'Unknown'} size={38} />
        <span>
          <span className="block text-ui font-semibold transition-colors group-hover:text-accent">
            {p?.name || 'Unknown person'}
          </span>
          <span className="block text-small text-muted">
            {p?.role}
            {p?.company ? ` · ${p.company}` : ''}
          </span>
        </span>
      </span>
      <span className="flex items-center gap-3 text-right">
        <span>
          <Status tone={chat.status === 'prepped' ? 'accent' : 'neutral'}>
            {chat.status === 'prepped' ? 'Ready to chat' : 'Reflected'}
          </Status>
          <span className="mt-1 block text-caption text-muted">
            {formatDate(chat.scheduled_at || chat.created_at, state.profile.timezone)}
          </span>
        </span>
        <ArrowUpRight size={15} className="text-muted" />
      </span>
    </Link>
  );
}
export function ActionList({ items, dates = false }: { items: ActionItem[]; dates?: boolean }) {
  const { state, command } = useWorkspace();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  async function save(a: ActionItem, done: boolean, due_at?: string | null) {
    setBusy(a.id);
    setError('');
    try {
      await command({
        action: 'action',
        payload: { id: a.id, done, ...(due_at !== undefined ? { due_at } : {}) },
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  return (
    <>
      <ul className="divide-y divide-line">
        {items.map((a) => (
          <motion.li layout key={a.id} className="flex items-start gap-3 py-3">
            <input
              aria-label={`Mark ${a.text} ${a.done ? 'open' : 'done'}`}
              type="checkbox"
              checked={a.done}
              disabled={busy === a.id}
              onChange={() => void save(a, !a.done)}
              className="mt-1 h-4.5 w-4.5 accent-accent"
            />
            <div className="flex-1">
              <p className={cn('text-ui', a.done && 'text-muted line-through')}>{a.text}</p>
              <p className="text-caption text-muted">
                {a.owner === 'them' ? 'Their next step' : 'Your next step'} ·{' '}
                {state.people.find((p) => p.id === a.person_id)?.name}
                {a.due_hint ? ` · ${a.due_hint}` : ''}
              </p>
            </div>
            {dates && (
              <input
                aria-label={`Due date for ${a.text}`}
                type="date"
                className="field h-8 w-[140px] px-2 py-1 text-caption"
                value={a.due_at?.slice(0, 10) || ''}
                disabled={busy === a.id}
                onChange={(e) =>
                  void save(
                    a,
                    a.done,
                    e.target.value ? new Date(`${e.target.value}T12:00:00`).toISOString() : null,
                  )
                }
              />
            )}
          </motion.li>
        ))}
      </ul>
      {error && (
        <p className="text-small text-danger" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
export function useDraft<T>(key: string, initial: T) {
  const [draft, setDraft] = useState<T>(initial);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const raw = sessionStorage.getItem(key);
        if (raw) setDraft(JSON.parse(raw));
      } catch {
        /* Draft recovery is optional. */
      }
      setLoaded(true);
    });
  }, [key]);
  useEffect(() => {
    if (loaded) {
      try {
        sessionStorage.setItem(key, JSON.stringify(draft));
      } catch {
        /* Keep current input in memory. */
      }
    }
  }, [key, draft, loaded]);
  function clear() {
    sessionStorage.removeItem(key);
  }
  // `loaded` lets callers apply URL-driven overrides after any stored draft has been restored.
  return [draft, setDraft, clear, loaded] as const;
}
