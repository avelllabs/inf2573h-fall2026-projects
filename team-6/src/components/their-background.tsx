'use client';
/*
 * Their background: what someone's public LinkedIn profile says, only if you paste it.
 * Grid reads the paste line by line, you tick what to keep, and every fact keeps its source and
 * date. Kept facts feed three things: their path (a better question than "what do you do?"),
 * what you share (from your own LinkedIn details), and the question Grid adds to your plan.
 */
import { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Briefcase,
  ClipboardPaste,
  GraduationCap,
  Link2,
  Linkedin,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { formatDate } from './app-parts';
import { useToast } from './ui/kit';
import { latestMove, lowerTitle, rolesOf, sharedGround, type Read } from '@/lib/linkedin';
import { LinkedInIntake } from './linkedin-intake';
import type { BackgroundFact, Person } from '@/lib/types';
import { cn } from '@/lib/utils';

const KIND_LABEL: Record<BackgroundFact['kind'], string> = {
  headline: 'Headline',
  role: 'Experience',
  education: 'Education',
  skill: 'Skills',
};

function factLine(f: Pick<BackgroundFact, 'kind' | 'text' | 'org' | 'years'>) {
  if (f.kind === 'role') return [f.text, f.org].filter(Boolean).join(' at ');
  if (f.kind === 'education')
    return [f.org, f.text !== 'Studied' ? f.text : ''].filter(Boolean).join(', ');
  return f.text;
}

function payloadOf(p: Person) {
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

export function TheirBackground({
  person,
  compact = false,
}: {
  person: Person;
  /** In Plan a chat: a lighter frame, the question preview, no section heading. */
  compact?: boolean;
}) {
  const { state, command } = useWorkspace();
  const toast = useToast();
  const first = person.name.split(' ')[0];
  const facts = person.background || [];
  const mine = state.profile.professional || [];
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState<Read | null>(null);
  const [keep, setKeep] = useState<Set<number>>(new Set());
  const [keepUrl, setKeepUrl] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const shared = sharedGround(mine, facts);
  const move = latestMove(facts);
  const roles = rolesOf(facts);
  const headline = facts.find((f) => f.kind === 'headline');
  const schools = facts.filter((f) => f.kind === 'education');
  const skills = facts.filter((f) => f.kind === 'skill');
  const added = facts[0]?.added_at;

  function onRead(r: Read) {
    setRead(r);
    setKeep(new Set(r.facts.map((_, i) => i)));
    setKeepUrl(!!r.url);
  }
  async function save(next: BackgroundFact[], url?: string) {
    setSaving(true);
    try {
      await command({
        action: 'person',
        payload: {
          ...payloadOf(person),
          background: next,
          linkedin_url: url ?? person.linkedin_url ?? '',
        },
      });
    } finally {
      setSaving(false);
    }
  }
  async function keepChosen() {
    if (!read) return;
    const now = new Date().toISOString();
    const chosen: BackgroundFact[] = read.facts
      .filter((_, i) => keep.has(i))
      .map((f) => ({ ...f, id: crypto.randomUUID(), added_at: now }));
    await save(chosen, keepUrl && read.url ? read.url : undefined);
    toast({ text: `Saved ${chosen.length} detail${chosen.length === 1 ? '' : 's'} to ${first}.` });
    setRead(null);
    setOpen(false);
  }
  async function removeAll() {
    await save([], '');
    toast({ text: `Removed ${first}’s background.` });
  }

  /* ---------------------------------------------------------------- paste + review */
  const intake = (
    <div className="flex flex-col gap-3">
      {!read ? (
        <LinkedInIntake first={first} onRead={onRead} onCancel={() => setOpen(false)} />
      ) : read.facts.length === 0 ? (
        <div className="rounded-field bg-surface-2 px-3.5 py-3 text-ui">
          <p className="font-semibold">Grid couldn’t find profile details in that text.</p>
          <p className="mt-1 text-muted">
            Copy from the top of their profile down to Education, including the dates, then try
            again.
          </p>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="mt-3"
            onClick={() => setRead(null)}
          >
            Paste again
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-small text-muted">
            Grid found {read.facts.length} detail{read.facts.length === 1 ? '' : 's'}. Untick
            anything you don’t want to keep.
          </p>
          {(['headline', 'role', 'education', 'skill'] as const).map((k) => {
            const rows = read.facts.map((f, i) => ({ f, i })).filter((x) => x.f.kind === k);
            if (!rows.length) return null;
            return (
              <fieldset key={k}>
                <legend className="mb-1 text-caption font-semibold text-muted">
                  {KIND_LABEL[k]}
                </legend>
                <ul className="flex flex-col">
                  {rows.map(({ f, i }) => (
                    <li key={i}>
                      <label className="flex cursor-pointer items-start gap-2.5 rounded-field px-1.5 py-1.5 text-ui hover:bg-surface-2">
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                          checked={keep.has(i)}
                          onChange={() =>
                            setKeep((s) => {
                              const n = new Set(s);
                              if (n.has(i)) n.delete(i);
                              else n.add(i);
                              return n;
                            })
                          }
                        />
                        <span className="min-w-0">
                          {factLine(f)}
                          {f.years && <span className="text-muted"> · {f.years}</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            );
          })}
          {read.url && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-field px-1.5 py-1.5 text-ui hover:bg-surface-2">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                checked={keepUrl}
                onChange={() => setKeepUrl((v) => !v)}
              />
              <span className="min-w-0">
                Save their profile link, so follow-ups open on {first}’s profile
                <span className="block truncate text-caption text-muted">{read.url}</span>
              </span>
            </label>
          )}
          <p className="flex items-center gap-1.5 text-caption text-muted">
            <ClipboardPaste size={12} aria-hidden="true" /> Saved as “from their profile, as you
            pasted it”, with today’s date. You can remove it any time.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setRead(null)}>
              Back
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void keepChosen()}
              disabled={saving || (keep.size === 0 && !(keepUrl && read.url))}
            >
              Keep {keep.size} detail{keep.size === 1 ? '' : 's'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  /* ---------------------------------------------------------------- empty */
  if (!facts.length)
    return (
      <div
        className={cn(
          compact
            ? 'mt-3 rounded-card border border-dashed border-line-strong px-4 py-3'
            : 'card p-4 lg:p-5',
        )}
      >
        {!compact && <h2 className="mb-2 text-title">{first}’s background</h2>}
        {!open ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex w-full items-start gap-3 text-left"
          >
            <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-2">
              <Linkedin size={15} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-ui font-semibold">
                Add {first}’s background from LinkedIn
                <span className="ml-1.5 font-normal text-muted">optional</span>
              </span>
              <span className="block text-small leading-snug text-muted">
                Paste their public profile. Grid finds what you share and a better question to ask.
              </span>
            </span>
          </button>
        ) : (
          intake
        )}
      </div>
    );

  /* ---------------------------------------------------------------- kept */
  const limit = compact ? 2 : 3;
  const shownRoles = showAll ? roles : roles.slice(0, limit);
  return (
    <section
      className={cn(compact ? 'mt-3 rounded-card bg-surface-2/60 px-4 py-3' : 'card p-4 lg:p-5')}
      aria-label={`${first}’s background`}
    >
      <div className="flex items-center justify-between gap-2">
        {compact ? (
          <p className="flex items-center gap-1.5 text-caption font-semibold text-muted">
            <ClipboardPaste size={12} aria-hidden="true" /> From {first}’s profile, as you pasted it
          </p>
        ) : (
          <h2 className="text-title">{first}’s background</h2>
        )}
        {person.linkedin_url && (
          <a
            href={person.linkedin_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1 text-small font-semibold text-accent hover:underline"
          >
            <Linkedin size={13} aria-hidden="true" /> Profile
            <ArrowUpRight size={12} aria-hidden="true" />
          </a>
        )}
      </div>

      {headline && !compact && (
        <p className="mt-2 text-ui font-medium leading-snug">{headline.text}</p>
      )}

      {roles.length > 0 && (
        <ol className="relative mt-3 flex flex-col gap-2.5 pl-4">
          <span
            className="absolute bottom-1.5 left-[3px] top-1.5 w-px bg-line-strong"
            aria-hidden="true"
          />
          {shownRoles.map((r, i) => (
            <li key={r.id} className="relative text-ui">
              <span
                className={cn(
                  'absolute -left-4 top-[6px] h-[7px] w-[7px] rounded-full',
                  i === 0 ? 'bg-fg' : 'bg-line-strong',
                )}
                aria-hidden="true"
              />
              <span className="font-semibold">{r.text}</span>
              {r.org && <span className="text-muted"> at {r.org}</span>}
              {r.years && <span className="block text-caption text-muted">{r.years}</span>}
            </li>
          ))}
          {roles.length > limit && (
            <li>
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="text-small font-semibold text-muted hover:text-fg"
              >
                {showAll ? 'Show fewer' : `Show ${roles.length - limit} more`}
              </button>
            </li>
          )}
        </ol>
      )}

      {!compact && (schools.length > 0 || skills.length > 0) && (
        <div className="mt-3 flex flex-col gap-1.5 text-ui">
          {schools.map((s) => (
            <p key={s.id} className="flex items-start gap-2">
              <GraduationCap size={14} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
              <span>
                {factLine(s)}
                {s.years && <span className="text-muted"> · {s.years}</span>}
              </span>
            </p>
          ))}
          {skills.length > 0 && (
            <p className="flex items-start gap-2">
              <Briefcase size={14} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
              <span className="text-muted">{skills.map((s) => s.text).join(', ')}</span>
            </p>
          )}
        </div>
      )}

      {/* What you share: your own LinkedIn details against theirs. */}
      {shared.length > 0 ? (
        <div className="mt-3 border-t border-line pt-3">
          <p className="flex items-center gap-1.5 text-caption font-semibold text-muted">
            <Link2 size={12} aria-hidden="true" /> In common
          </p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {shared.map((c) => (
              <li
                key={c.kind + c.label}
                className="rounded-full border border-line bg-surface px-2.5 py-1 text-small font-medium"
                title="From your LinkedIn details and the profile you pasted"
              >
                {c.detail}
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-caption text-muted">
            From your LinkedIn details and {first}’s profile. Nothing else is compared.
          </p>
        </div>
      ) : !mine.length ? (
        <p className="mt-3 border-t border-line pt-3 text-small text-muted">
          <Link
            href="/app/settings/professional"
            className="font-semibold text-accent hover:underline"
          >
            Bring in your own LinkedIn details
          </Link>{' '}
          to see what you and {first} share.
        </p>
      ) : null}

      {move && (
        <div className="mt-3 rounded-field bg-ai-mark px-3 py-2.5 ring-1 ring-inset ring-ai-line">
          <p className="flex items-center gap-1.5 text-caption font-semibold text-ai-ink">
            <Sparkles size={11} aria-hidden="true" />{' '}
            {compact ? 'Grid adds to your plan' : 'Worth asking'}
          </p>
          <p className="mt-1 text-ui leading-snug">
            What made you move from {lowerTitle(move.from.text)}
            {move.from.org ? ` at ${move.from.org}` : ''} to{' '}
            {move.to.org || lowerTitle(move.to.text)}?
          </p>
          <p className="mt-0.5 text-caption text-muted">
            Why: their path, from the profile you pasted.
          </p>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-caption text-muted">
        <span>
          {added ? `Pasted ${formatDate(added, state.profile.timezone)}` : ''}
          {added && ' · '}
          {facts.length} detail{facts.length === 1 ? '' : 's'}
        </span>
        <span className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="font-semibold hover:text-fg"
          >
            {open ? 'Close' : 'Paste again'}
          </button>
          <button
            type="button"
            onClick={() => void removeAll()}
            className="inline-flex items-center gap-1 font-semibold hover:text-fg"
            disabled={saving}
          >
            <Trash2 size={12} aria-hidden="true" /> Remove
          </button>
        </span>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-3 border-t border-line pt-3">
              <div className="mb-2 flex justify-end">
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setOpen(false)}
                  className="text-muted hover:text-fg"
                >
                  <X size={14} />
                </button>
              </div>
              {intake}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
