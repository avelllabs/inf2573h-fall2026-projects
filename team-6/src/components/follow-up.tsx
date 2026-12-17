'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  CircleAlert,
  CircleCheck,
  Clock,
  Copy,
  Linkedin,
  Mail,
  MessageSquare,
  Paperclip,
  RotateCcw,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { Face, Segmented, useToast } from './ui/kit';
import { AIFooter, formatDate, AIBadge } from './app-parts';
import {
  CHANNELS,
  CLOSES,
  TONES,
  attachments,
  channelOf,
  checks,
  compose,
  defaults,
  ingredients,
  openHref,
  type ChannelId,
  type Composed,
  type FollowUpSettings,
  type Ingredient,
} from '@/lib/followup';
import { THANKS_WINDOW_DAYS } from '@/lib/board';
import type { Chat, Person } from '@/lib/types';
import { cn } from '@/lib/utils';

const ICON: Record<ChannelId, typeof Mail> = {
  email: Mail,
  linkedin: Linkedin,
  invite: UserPlus,
  text: MessageSquare,
};
const GROUPS: { kind: Ingredient['kind']; label: string }[] = [
  { kind: 'thanks', label: 'Thank them for' },
  { kind: 'promise', label: 'What you promised' },
  { kind: 'offer', label: 'What they offered' },
];
const CLOSE_SHORT: Record<string, string> = {
  update: 'Keep in touch',
  meet: 'Talk again',
  none: 'Just thanks',
};

/**
 * Follow up, as three decisions the user can make in seconds (where, what, how) and one message Grid
 * writes from them. Grid never sends anything: it opens the message where it will be sent, then asks.
 */
export function FollowUp({ chat, person }: { chat: Chat; person: Person }) {
  const { state, command, demo } = useWorkspace();
  const toast = useToast();
  const list = useMemo(
    () => ingredients(chat, person, state.action_items),
    [chat, person, state.action_items],
  );
  const [settings, setSettings] = useState<FollowUpSettings>(
    () =>
      chat.follow_up || {
        channel: 'email',
        tone: 'warm',
        close: 'update',
        include: defaults(list),
      },
  );
  const include = list.filter((x) => settings.include.includes(x.id));
  const chatDate = chat.scheduled_at || chat.created_at;
  const built = compose({
    channel: settings.channel,
    tone: settings.tone,
    close: settings.close,
    include,
    person,
    me: state.profile.name,
    chatDate,
  });
  // The body the user sees. It follows the choices until the user types; then their words win.
  const [body, setBody] = useState(() => chat.follow_up_draft_edit ?? built.body);
  const [subject, setSubject] = useState(() => chat.follow_up?.subject ?? built.subject);
  const [base, setBase] = useState<Composed>(() => built);
  const ch = channelOf(settings.channel);
  const edited = body !== base.body || (ch.subject && subject !== base.subject);
  const [aiBusy, setAiBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [close, setClose] = useState<string[]>([]);

  // Save quietly a beat after the last change. No "Save" button: a draft is never lost.
  const saved = useRef(JSON.stringify({ body, subject, settings }));
  useEffect(() => {
    const next = JSON.stringify({ body, subject, settings });
    if (next === saved.current) return;
    const t = setTimeout(() => {
      saved.current = next;
      void command({
        action: 'chat',
        payload: {
          id: chat.id,
          follow_up_draft_edit: body,
          follow_up: { ...settings, subject },
        },
      }).catch(() => {});
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body, subject, settings]);

  function change(next: Partial<FollowUpSettings>) {
    const s = { ...settings, ...next };
    setSettings(s);
    if (edited) return;
    const c = compose({
      channel: s.channel,
      tone: s.tone,
      close: s.close,
      include: list.filter((x) => s.include.includes(x.id)),
      person,
      me: state.profile.name,
      chatDate,
    });
    setBody(c.body);
    setSubject(c.subject);
    setBase(c);
  }
  function rebuild() {
    const before = { body, subject };
    setBody(built.body);
    setSubject(built.subject);
    setBase(built);
    toast({
      text: 'Rewritten from your choices.',
      undo: () => {
        setBody(before.body);
        setSubject(before.subject);
      },
    });
  }
  function toggle(id: string) {
    change({
      include: settings.include.includes(id)
        ? settings.include.filter((x) => x !== id)
        : [...settings.include, id],
    });
  }
  async function rewriteWithAI() {
    setAiBusy(true);
    try {
      const res = await fetch('/api/ai/followup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chat.id, settings, ...(demo ? { demoState: state } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not rewrite right now.');
      const before = { body, subject };
      setBody(data.body);
      setSubject(data.subject);
      setBase({ body: data.body, subject: data.subject });
      toast({
        text: 'Rewritten. Read it once before you send.',
        undo: () => {
          setBody(before.body);
          setSubject(before.subject);
        },
      });
    } catch (e) {
      toast({ text: (e as Error).message });
    } finally {
      setAiBusy(false);
    }
  }

  const list2 = checks({ body, subject, channel: settings.channel, person, include });
  const attach = settings.channel === 'email' ? attachments(include) : [];
  const promises = include.filter((x) => x.actionId);
  const f = person.name.split(' ')[0];
  const [now] = useState(() => Date.now());
  const days = Math.floor((now - new Date(chatDate).getTime()) / 86400000);
  const live = !demo && chat.ai_mode === 'live';

  async function copy() {
    try {
      await navigator.clipboard.writeText(body);
      return true;
    } catch {
      return false;
    }
  }
  function sentPrompt() {
    setClose(promises.map((p) => p.actionId!));
    setConfirming(true);
  }
  async function markSent(sent: boolean, done: string[] = []) {
    const now = new Date().toISOString();
    await command({
      action: 'chat',
      payload: {
        id: chat.id,
        follow_up_sent: sent,
        follow_up_draft_edit: body,
        follow_up: {
          ...settings,
          subject,
          sent_at: sent ? now : null,
          sent_via: sent ? settings.channel : null,
        },
      },
    });
    for (const id of done) await command({ action: 'action', payload: { id, done: sent } });
  }

  if (chat.follow_up_sent)
    return (
      <Sent
        chat={chat}
        person={person}
        body={body}
        subject={subject}
        onUndo={() => void markSent(false)}
      />
    );

  const lateTone = days >= THANKS_WINDOW_DAYS;
  const inMessage = list.filter((x) => settings.include.includes(x.id)).length;
  return (
    <div>
      {/* What this is and how urgent, then one line on how it works. */}
      <div className="mb-7 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="text-page leading-tight tracking-[-0.01em]">Follow up with {f}</h2>
          <p className="mt-1.5 max-w-[60ch] text-body text-muted">
            Pick what to say from your notes. Grid writes it, you send it.
          </p>
        </div>
        <span
          className={cn(
            'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-small font-semibold',
            lateTone ? 'bg-warn-mark/12 text-warn' : 'bg-surface-2 text-muted',
          )}
        >
          <Clock size={14} aria-hidden="true" />
          {days <= 0
            ? 'Chat was today'
            : days === 1
              ? 'Chat was yesterday'
              : `${days} days since your chat`}
          {lateTone && <span className="font-normal opacity-80">· still worth sending</span>}
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* The message, shaped like where it will land. */}
        <section aria-label={`Message to ${f}`} className="min-w-0">
          <div className="card overflow-hidden">
            {/* Where it goes: a property of the message, so it sits on the message. */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2.5 sm:px-4">
              <div role="radiogroup" aria-label="Send it by" className="flex flex-wrap gap-1">
                {CHANNELS.map((c) => {
                  const I = ICON[c.id];
                  const on = settings.channel === c.id;
                  return (
                    <label
                      key={c.id}
                      title={c.hint}
                      className={cn(
                        'pressable inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-small font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40',
                        on ? 'bg-fg text-bg' : 'text-muted hover:bg-surface-2 hover:text-fg',
                      )}
                    >
                      <input
                        type="radio"
                        name="channel"
                        value={c.id}
                        checked={on}
                        onChange={() => change({ channel: c.id })}
                        className="sr-only"
                      />
                      <I size={14} aria-hidden="true" />
                      {c.label}
                    </label>
                  );
                })}
              </div>
              {live && (
                <Button variant="ghost" size="sm" disabled={aiBusy} onClick={rewriteWithAI}>
                  <Sparkles size={14} aria-hidden="true" />
                  {aiBusy ? 'Rewriting…' : 'Rewrite with AI'}
                </Button>
              )}
            </div>
            <div className="flex items-center gap-3 border-b border-line px-6 py-2.5 text-ui">
              <span className="w-14 shrink-0 text-muted">To</span>
              <Face name={person.name} size={22} />
              <span className="min-w-0 flex-1 truncate">
                <span className="font-semibold">{person.name}</span>
                {person.role && <span className="text-muted"> · {person.role}</span>}
              </span>
              <span className="hidden shrink-0 text-small text-muted sm:inline">{ch.hint}</span>
            </div>
            {ch.subject && (
              <label className="flex items-center gap-3 border-b border-line px-6">
                <span className="w-14 shrink-0 text-ui text-muted">Subject</span>
                <input
                  value={subject}
                  maxLength={300}
                  onChange={(e) => setSubject(e.target.value)}
                  className="h-11 min-w-0 flex-1 bg-transparent text-body font-semibold outline-none"
                />
              </label>
            )}
            {attach.length > 0 && (
              // An empty attachment slot, where the file will go, so it can't be forgotten.
              <div className="border-b border-line px-6 py-3">
                <p className="inline-flex max-w-full items-start gap-2 rounded-[10px] border border-dashed border-warn-mark/60 bg-warn-mark/8 px-3 py-2 text-small">
                  <Paperclip size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-warn" />
                  <span>
                    <span className="font-semibold">Attach before you send:</span>{' '}
                    {attach.join('; ')}
                  </span>
                </p>
              </div>
            )}
            {/* Who wrote the message, right where it is: Grid's draft until you change a word. */}
            <div className="flex items-center gap-2 px-6 pt-4">
              <AIBadge state={edited ? 'edited' : 'drafted'} />
            </div>
            <Letter
              body={body}
              onChange={setBody}
              include={include}
              active={active}
              limit={ch.limit}
              label={`Message to ${f}`}
            />

            <AnimatePresence initial={false}>
              {edited && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-6 py-2.5 text-small">
                    <PenLineDot />
                    <span className="text-muted">
                      Edited by you. Changing the choices keeps your words.
                    </span>
                    <button
                      type="button"
                      onClick={rebuild}
                      className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
                    >
                      <RotateCcw size={13} aria-hidden="true" /> Rewrite from choices
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* How it sounds: adjusted at the foot of the message, like a composer toolbar. */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line bg-surface-2/50 px-4 py-3 sm:px-6">
              <div className="flex items-center gap-2">
                <span className="text-small font-semibold text-muted">Tone</span>
                <Segmented
                  label="Tone"
                  value={settings.tone}
                  onChange={(v) => change({ tone: v })}
                  options={TONES.map((t) => ({ value: t.id, label: t.label }))}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-small font-semibold text-muted">Ending</span>
                <Segmented
                  label="Ending"
                  value={settings.close}
                  onChange={(v) => change({ close: v })}
                  options={CLOSES.map((c) => ({ value: c.id, label: CLOSE_SHORT[c.id] }))}
                />
              </div>
            </div>
          </div>

          {/* A careful friend's read, then the send. Checks read the text as it is now. */}
          <div className="mt-4 flex flex-col gap-4 rounded-card border border-line bg-surface px-4 py-4 sm:px-5">
            <ul className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Before you send">
              {list2.map((c) => (
                <li key={c.id} className="flex items-center gap-1.5 text-small" title={c.tip}>
                  {c.ok ? (
                    <CircleCheck size={15} aria-hidden="true" className="text-success" />
                  ) : (
                    <CircleAlert size={15} aria-hidden="true" className="text-warn" />
                  )}
                  <span className={c.ok ? 'text-fg/80' : 'font-semibold'}>{c.label}</span>
                </li>
              ))}
            </ul>
            {list2.some((c) => !c.ok && c.tip) && (
              <div className="-mt-2 flex flex-col gap-0.5">
                {list2
                  .filter((c) => !c.ok && c.tip)
                  .map((c) => (
                    <p key={c.id} className="text-small text-muted">
                      {c.tip}
                    </p>
                  ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
              <Button variant="ghost" onClick={sentPrompt}>
                <Check size={15} aria-hidden="true" /> Mark as sent
              </Button>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                {settings.channel !== 'text' && (
                  <Button
                    variant="secondary"
                    onClick={async () => {
                      const ok = await copy();
                      toast({ text: ok ? 'Message copied.' : 'Could not copy.' });
                    }}
                  >
                    <Copy size={15} aria-hidden="true" /> Copy
                  </Button>
                )}
                {settings.channel === 'email' ? (
                  <Button asChild>
                    <a href={openHref('email', { subject, body })} onClick={() => sentPrompt()}>
                      <Mail size={15} aria-hidden="true" /> Open in email
                    </a>
                  </Button>
                ) : settings.channel === 'text' ? (
                  <Button
                    onClick={async () => {
                      const ok = await copy();
                      toast({
                        text: ok ? 'Copied. Paste it into your messages.' : 'Could not copy.',
                      });
                      sentPrompt();
                    }}
                  >
                    <Copy size={15} aria-hidden="true" /> Copy message
                  </Button>
                ) : (
                  <Button
                    onClick={async () => {
                      const ok = await copy();
                      window.open(
                        openHref(settings.channel, { subject, body }, person.linkedin_url),
                        '_blank',
                        'noopener',
                      );
                      toast({
                        text: ok
                          ? `Copied. Paste it into ${settings.channel === 'invite' ? 'the invitation note' : 'your chat with ' + f}.`
                          : 'Could not copy.',
                      });
                      sentPrompt();
                    }}
                  >
                    <Linkedin size={15} aria-hidden="true" />{' '}
                    {person.linkedin_url
                      ? `Copy and open ${f}’s profile`
                      : 'Copy and open LinkedIn'}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>

            <AnimatePresence>
              {confirming && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                  role="group"
                  aria-label="Mark as sent"
                >
                  <div className="rounded-[12px] bg-surface-2 p-4">
                    <p className="text-ui font-semibold">Did it go out?</p>
                    {promises.length > 0 && (
                      <div className="mt-2 flex flex-col gap-1">
                        <p className="text-small text-muted">It keeps these promises too:</p>
                        {promises.map((p) => (
                          <label key={p.id} className="flex items-start gap-2.5 text-ui">
                            <input
                              type="checkbox"
                              className="mt-[3px] h-4 w-4 accent-accent"
                              checked={close.includes(p.actionId!)}
                              onChange={() =>
                                setClose((c) =>
                                  c.includes(p.actionId!)
                                    ? c.filter((x) => x !== p.actionId)
                                    : [...c, p.actionId!],
                                )
                              }
                            />
                            Mark done: {p.label}
                          </label>
                        ))}
                      </div>
                    )}
                    <div className="mt-3.5 flex flex-wrap justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                        Not yet
                      </Button>
                      <Button
                        size="sm"
                        onClick={async () => {
                          const done = close;
                          await markSent(true, done);
                          toast({
                            text: `Sent to ${f}. Loop closed.`,
                            undo: () => void markSent(false, done),
                          });
                        }}
                      >
                        <Check size={14} aria-hidden="true" /> Yes, mark as sent
                      </Button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <AIFooter
            mock={demo || chat.ai_mode === 'mock'}
            text="Written by Grid from your notes. Grid never sends anything for you."
          />
        </section>

        {/* Your notes, as the controls beside the work. Each colour matches its line in the message. */}
        <section
          aria-labelledby="fu-notes"
          className="rounded-card border border-line bg-surface-2/40 p-4 max-lg:order-first lg:sticky lg:top-6 lg:self-start lg:p-5"
        >
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h3 id="fu-notes" className="text-body font-semibold">
              From your notes
            </h3>
            {list.length > 0 && (
              <span className="text-small text-muted">
                {inMessage} of {list.length} in the message
              </span>
            )}
          </div>
          {list.length === 0 ? (
            <p className="rounded-card border border-dashed border-line-strong p-4 text-ui text-muted">
              Nothing specific in your notes yet, so this will be a short thank-you.
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              {GROUPS.map((g) => {
                const items = list.filter((x) => x.kind === g.kind);
                if (!items.length) return null;
                return (
                  <div key={g.kind}>
                    <p className="mb-1.5 flex items-center gap-2 text-small font-semibold text-muted">
                      <span
                        aria-hidden="true"
                        className={cn('h-2 w-2 rounded-full', KIND[g.kind].dot)}
                      />
                      {g.label}
                    </p>
                    <ul className="flex flex-col gap-1.5">
                      {items.map((x) => {
                        const on = settings.include.includes(x.id);
                        const quote =
                          x.source.quote.replace(/[.!?]$/, '').toLowerCase() !==
                          x.label.toLowerCase()
                            ? x.source.quote
                            : null;
                        return (
                          <li key={x.id}>
                            <label
                              onMouseEnter={() => setActive(x.id)}
                              onMouseLeave={() => setActive(null)}
                              className={cn(
                                'group flex cursor-pointer items-start gap-3 rounded-[12px] border px-3 py-2.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40',
                                on
                                  ? cn('bg-surface', KIND[g.kind].border)
                                  : 'border-dashed border-line-strong bg-transparent hover:bg-surface',
                              )}
                            >
                              <input
                                type="checkbox"
                                checked={on}
                                onChange={() => toggle(x.id)}
                                onFocus={() => setActive(x.id)}
                                onBlur={() => setActive(null)}
                                className="sr-only"
                              />
                              <span
                                aria-hidden="true"
                                className={cn(
                                  'mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors',
                                  on
                                    ? cn('border-transparent text-white', KIND[g.kind].fill)
                                    : 'border-line-strong bg-surface',
                                )}
                              >
                                {on && <Check size={12} strokeWidth={3} />}
                              </span>
                              <span className="min-w-0">
                                <span
                                  className={cn(
                                    'block text-ui font-medium leading-snug',
                                    on ? 'text-fg' : 'text-muted',
                                  )}
                                >
                                  {x.label}
                                </span>
                                {quote && (
                                  <span className="mt-1 line-clamp-2 block text-small leading-snug text-muted">
                                    “{quote}”
                                  </span>
                                )}
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
          {list.length > 0 && (
            <p className="mt-4 border-t border-line pt-3 text-caption leading-snug text-muted">
              Point at a note to find its line in the message.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

/** Colours for what each line is. The same colour marks the note and its sentence. */
const KIND: Record<
  Ingredient['kind'],
  { dot: string; fill: string; border: string; mark: string; on: string }
> = {
  // Grid phrases the thanks from your note, so it takes the "Grid wrote this" violet; blue stays
  // for things you press.
  thanks: {
    dot: 'bg-ai-ink',
    fill: 'bg-ai-ink',
    border: 'border-ai-line',
    mark: 'bg-ai-mark',
    on: 'bg-ai-mark ring-1 ring-ai-line',
  },
  promise: {
    dot: 'bg-warn-mark',
    fill: 'bg-warn-mark',
    border: 'border-warn-mark/50',
    mark: 'bg-warn-mark/14',
    on: 'bg-warn-mark/28 ring-1 ring-warn-mark/70',
  },
  offer: {
    dot: 'bg-success',
    fill: 'bg-success',
    border: 'border-success/50',
    mark: 'bg-success/12',
    on: 'bg-success/25 ring-1 ring-success/60',
  },
};

/** Where each chosen note shows up in the text, so the source of every line is visible. */
function spans(body: string, include: Ingredient[]) {
  const lower = body.toLowerCase();
  const out: { start: number; end: number; x: Ingredient }[] = [];
  for (const x of include) {
    const needles = [x.line, x.line.replace(/[.!?]$/, '')];
    if (x.kind === 'offer') needles.push('I’d love your feedback when you have a moment.');
    for (const n of needles) {
      const i = lower.indexOf(n.toLowerCase());
      if (i >= 0 && !out.some((o) => i < o.end && i + n.length > o.start)) {
        out.push({ start: i, end: i + n.length, x });
        break;
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * The message body. A plain textarea sits over a mirror of the same text, so the lines that came from
 * your notes are tinted without turning the editor into rich text.
 */
function Letter({
  body,
  onChange,
  include,
  active,
  limit,
  label,
}: {
  body: string;
  onChange: (v: string) => void;
  include: Ingredient[];
  active: string | null;
  limit: number | null;
  label: string;
}) {
  const marks = spans(body, include);
  const parts: React.ReactNode[] = [];
  let at = 0;
  marks.forEach((m, i) => {
    if (m.start > at) parts.push(body.slice(at, m.start));
    parts.push(
      <mark
        key={i}
        className={cn(
          'rounded-[4px] text-transparent transition-colors duration-200',
          active === m.x.id ? KIND[m.x.kind].on : KIND[m.x.kind].mark,
        )}
      >
        {body.slice(m.start, m.end)}
      </mark>,
    );
    at = m.end;
  });
  parts.push(body.slice(at) + '\n');
  const type =
    'col-start-1 row-start-1 whitespace-pre-wrap break-words max-w-[calc(72ch+3rem)] px-6 py-5 text-body leading-[1.75]';
  return (
    <div className="relative grid">
      <div aria-hidden="true" className={cn(type, 'pointer-events-none text-transparent')}>
        {parts}
      </div>
      <textarea
        aria-label={label}
        value={body}
        onChange={(e) => onChange(e.target.value)}
        maxLength={limit ?? 10000}
        spellCheck
        className={cn(
          type,
          'relative min-h-[260px] w-full resize-none overflow-hidden bg-transparent text-fg caret-accent outline-none [field-sizing:content]',
        )}
      />
    </div>
  );
}

function PenLineDot() {
  return <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />;
}

/** After it went: what was sent, where, and the loops still open with this person. */
function Sent({
  chat,
  person,
  body,
  subject,
  onUndo,
}: {
  chat: Chat;
  person: Person;
  body: string;
  subject: string;
  onUndo: () => void;
}) {
  const { state, command } = useWorkspace();
  const f = person.name.split(' ')[0];
  const via = chat.follow_up?.sent_via ? channelOf(chat.follow_up.sent_via) : null;
  const at = chat.follow_up?.sent_at;
  const open = state.action_items.filter(
    (a) => a.person_id === person.id && a.owner === 'me' && !a.done,
  );
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-8">
      <div className="card overflow-hidden">
        <div className="flex items-start gap-3 border-b border-line bg-success/5 px-5 py-4">
          <CircleCheck size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-success" />
          <div className="min-w-0 flex-1">
            <h2 className="text-title leading-tight">Follow-up sent to {f}</h2>
            <p className="mt-0.5 text-ui text-muted">
              {via
                ? `By ${via.id === 'invite' ? 'LinkedIn invitation' : via.label.toLowerCase()}`
                : 'Marked as sent'}
              {at ? ` · ${formatDate(at, state.profile.timezone)}` : ''}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onUndo}>
            Not sent
          </Button>
        </div>
        <div className="px-5 py-4">
          <p className="mb-2 text-small font-semibold text-muted">What you sent</p>
          {subject && via?.subject && <p className="mb-2 text-body font-semibold">{subject}</p>}
          <p className="whitespace-pre-line text-body leading-[1.65] text-fg/85">
            {body || chat.debrief_json?.follow_up_draft}
          </p>
        </div>
      </div>
      <aside className="flex flex-col gap-3">
        <div className="card p-5">
          <p className="text-small font-semibold">Still open with {f}</p>
          {open.length ? (
            <ul className="mt-2 flex flex-col gap-1.5 text-ui">
              {open.map((a) => (
                <li key={a.id}>
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      className="mt-[3px] h-4 w-4 shrink-0 accent-accent"
                      checked={false}
                      onChange={() =>
                        void command({ action: 'action', payload: { id: a.id, done: true } })
                      }
                    />
                    {a.text}
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-ui text-muted">Nothing. Every promise is kept.</p>
          )}
          <Link
            href={`/app/people/${person.id}`}
            className="mt-3 inline-flex items-center gap-1 text-small font-semibold text-accent hover:underline"
          >
            {person.name.split(' ')[0]}’s page <ArrowUpRight size={13} aria-hidden="true" />
          </Link>
        </div>
      </aside>
    </div>
  );
}
