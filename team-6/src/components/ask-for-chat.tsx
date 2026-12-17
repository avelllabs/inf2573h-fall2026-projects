'use client';
/*
 * Ask for a chat: the step before the loop. Grid drafts the LinkedIn note (300 characters) or a
 * message from what's on record, you edit it, copy it and send it from LinkedIn yourself. The ask
 * is recorded only when you say you sent it, and then it waits under Asked in Conversations.
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Copy, Linkedin, PenLine, RotateCcw, Send, Sparkles } from 'lucide-react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { Sheet, useToast } from './ui/kit';
import { TheirBackground } from './their-background';
import { INVITE_LIMIT, askTopics, draftAsk, type AskFormat } from '@/lib/ask';
import { linkedinHref } from '@/lib/linkedin';
import type { Ask, Person } from '@/lib/types';
import { cn } from '@/lib/utils';

export function personPayload(p: Person) {
  return {
    id: p.id,
    name: p.name,
    role: p.role,
    company: p.company,
    met: p.met,
    notes: p.notes,
    interests: p.interests,
    looking_for: p.looking_for,
    can_help_with: p.can_help_with,
    rhythm_days: p.rhythm_days ?? null,
  };
}

export function AskForChat({
  person,
  open,
  onClose,
  nudge = false,
}: {
  person: Person;
  open: boolean;
  onClose: () => void;
  /** Follow up on an ask that has gone quiet. */
  nudge?: boolean;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        nudge ? `Nudge ${person.name.split(' ')[0]}` : `Ask ${person.name.split(' ')[0]} for a chat`
      }
    >
      {open && <Body person={person} onClose={onClose} nudge={nudge} />}
    </Sheet>
  );
}

function Body({ person, onClose, nudge }: { person: Person; onClose: () => void; nudge: boolean }) {
  const { state, command } = useWorkspace();
  const toast = useToast();
  const first = person.name.split(' ')[0];
  const topics = useMemo(() => askTopics(person), [person]);
  const [topic, setTopic] = useState(topics[0] || '');
  const [format, setFormat] = useState<AskFormat>(nudge ? 'nudge' : 'invite');
  const draft = useMemo(
    () => draftAsk({ me: state.profile, person, topic, format }),
    [state.profile, person, topic, format],
  );
  const [edited, setEdited] = useState<string | null>(null);
  const text = edited ?? draft.text;
  const over = format !== 'message' && text.length > INVITE_LIMIT;
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  async function sent() {
    setSaving(true);
    const now = new Date().toISOString();
    const ask: Ask = nudge
      ? { ...(person.ask as Ask), nudged_at: now }
      : { at: now, channel: format === 'invite' ? 'invite' : 'linkedin', status: 'waiting' };
    try {
      await command({ action: 'person', payload: { ...personPayload(person), ask } });
      toast({
        text: nudge
          ? `Nudge to ${first} noted.`
          : `Asked ${first}. It waits under Asked in Conversations until they reply.`,
        undo: () =>
          command({
            action: 'person',
            payload: { ...personPayload(person), ask: person.ask ?? null },
          }),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {!nudge && (
        <p className="-mt-1 text-ui leading-relaxed text-muted">
          A short, specific ask with a real reason is easy to say yes to. Grid drafts it from what
          you have on record. You edit it, and you send it from LinkedIn.
        </p>
      )}

      {!nudge && !(person.background || []).length && <TheirBackground person={person} compact />}

      {!nudge && (
        <div>
          <label htmlFor="ask-topic" className="text-ui font-semibold">
            What would you like to learn from {first}?
          </label>
          <input
            id="ask-topic"
            className="field mt-1.5"
            value={topic}
            maxLength={140}
            onChange={(e) => {
              setTopic(e.target.value);
              setEdited(null);
            }}
            placeholder="how you moved into product design"
          />
          {topics.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {topics.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTopic(t);
                    setEdited(null);
                  }}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-left text-small transition-colors',
                    topic === t
                      ? 'border-fg bg-fg text-bg'
                      : 'border-line text-muted hover:border-line-strong hover:text-fg',
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {!nudge && (
        <div
          role="radiogroup"
          aria-label="Where you'll send it"
          className="inline-flex w-fit gap-1 rounded-full bg-surface-2 p-1 text-small font-semibold"
        >
          {(
            [
              ['invite', 'Connection note'],
              ['message', 'LinkedIn message'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={format === id}
              onClick={() => {
                setFormat(id);
                setEdited(null);
              }}
              className={cn(
                'rounded-full px-3.5 py-1.5 transition-colors',
                format === id
                  ? 'bg-surface text-fg shadow-[0_1px_2px_rgb(11_21_38/0.08)]'
                  : 'text-muted hover:text-fg',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label htmlFor="ask-text" className="text-ui font-semibold">
            {format === 'invite' ? 'Your note' : format === 'nudge' ? 'Your nudge' : 'Your message'}
          </label>
          {edited === null ? (
            <span className="inline-flex h-6 items-center gap-1 rounded-full bg-ai-mark px-2 text-caption font-semibold text-ai-ink ring-1 ring-inset ring-ai-line">
              <Sparkles size={11} aria-hidden="true" /> Drafted by Grid
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <span className="inline-flex h-6 items-center gap-1 rounded-full bg-surface-2 px-2 text-caption font-semibold text-muted">
                <PenLine size={11} aria-hidden="true" /> Edited by you
              </span>
              <button
                type="button"
                onClick={() => setEdited(null)}
                className="inline-flex items-center gap-1 text-caption font-semibold text-muted hover:text-fg"
              >
                <RotateCcw size={11} aria-hidden="true" /> Grid’s draft
              </button>
            </span>
          )}
        </div>
        <textarea
          id="ask-text"
          className={cn(
            'field text-body leading-relaxed',
            format === 'message' ? 'min-h-[220px]' : 'min-h-[132px]',
            edited === null && 'border-ai-line bg-ai-mark/30',
            over && 'border-danger',
          )}
          value={text}
          onChange={(e) => setEdited(e.target.value)}
        />
        <div className="mt-1.5 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          {draft.basis.length > 0 ? (
            <p className="text-caption text-muted">
              <span className="font-semibold text-ai-ink">Built from:</span>{' '}
              {draft.basis.map((b) => b.label).join(' · ')}
            </p>
          ) : (
            <p className="text-caption text-muted">
              Add their background or your own LinkedIn details for a warmer note.
            </p>
          )}
          {format !== 'message' && (
            <span
              className={cn(
                'text-caption tabular-nums',
                over ? 'font-semibold text-danger' : 'text-muted',
              )}
              aria-live="polite"
            >
              {text.length} / {INVITE_LIMIT}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-line pt-4">
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            disabled={!text.trim()}
            onClick={async () => {
              const ok = await copy();
              setCopied(true);
              toast({ text: ok ? 'Copied.' : 'Could not copy.' });
            }}
          >
            <Copy size={15} aria-hidden="true" /> Copy
          </Button>
          <Button
            disabled={over || !text.trim()}
            onClick={async () => {
              const ok = await copy();
              window.open(
                linkedinHref(format === 'message' ? 'linkedin' : 'invite', person.linkedin_url),
                '_blank',
                'noopener',
              );
              setCopied(true);
              toast({
                text: ok
                  ? `Copied. Paste it into ${format === 'invite' ? 'Connect, then Add a note' : 'your message'}.`
                  : 'Could not copy. Select the text and copy it.',
              });
            }}
          >
            <Linkedin size={15} aria-hidden="true" />
            {person.linkedin_url ? `Copy and open ${first}’s profile` : 'Copy and open LinkedIn'}
            <ArrowUpRight size={14} aria-hidden="true" />
          </Button>
        </div>
        {!person.linkedin_url && (
          <p className="text-caption text-muted">
            Add {first}’s profile link to open it directly.{' '}
            <Link href={`/app/people/${person.id}`} className="font-semibold text-accent">
              Add it on their page
            </Link>
          </p>
        )}
        {copied && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-field bg-surface-2 px-3.5 py-3">
            <p className="text-ui">
              {nudge ? 'Sent the nudge?' : `Sent it to ${first}?`}{' '}
              <span className="text-muted">Grid never sends anything for you.</span>
            </p>
            <Button size="sm" onClick={() => void sent()} disabled={saving}>
              <Send size={14} aria-hidden="true" /> {nudge ? 'Yes, I nudged' : 'Yes, mark as asked'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
