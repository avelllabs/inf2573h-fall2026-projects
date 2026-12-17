'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Clock,
  MapPin,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import {
  Chip,
  EmptyState,
  Face,
  Faces,
  PageHeader,
  Skeleton,
  Segmented,
  Status,
  useToast,
} from './ui/kit';
import { discover, mutualInterests, INTERESTS } from '@/lib/circle';
import { canCreate } from '@/lib/entitlements';
import { DAY, EASE_OUT, firstName } from '@/lib/utils';
import { keys, readJson, writeJson } from '@/lib/storage';

type Status = 'requested' | 'accepted' | 'saved' | 'dismissed';
type Record_ = Partial<Record<string, { status: Status; at: string }>>;
type Lens = 'all' | 'mentor' | 'shared' | 'coffee';
const LENSES: { id: Lens; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'shared', label: 'Shares your interests' },
  { id: 'mentor', label: 'Can mentor' },
  { id: 'coffee', label: 'Open to coffee' },
];

export function Discover({ embedded = false }: { embedded?: boolean }) {
  const { state, command } = useWorkspace();
  const toast = useToast();
  const reduce = useReducedMotion();
  const key = keys.discover(state.profile.id);
  const suggestions = useMemo(() => discover(state.profile.prefs), [state.profile.prefs]);
  const [records, setRecords] = useState<Record_>({});
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<'suggested' | 'requested' | 'saved'>('suggested');
  const [lens, setLens] = useState<Lens>('all');
  const [interest, setInterest] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    queueMicrotask(() => {
      const saved = readJson<Record_>(key);
      if (saved) setRecords(saved);
      else if (state.subscription.status === 'demo') {
        // An active account has a little history here already.
        const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
        setRecords({
          s4: { status: 'accepted', at: ago(1) },
          s3: { status: 'requested', at: ago(3) },
          s7: { status: 'saved', at: ago(5) },
        });
      }
      setLoaded(true);
    });
  }, [key, state.subscription.status]);
  useEffect(() => {
    if (loaded) writeJson(key, records);
  }, [records, key, loaded]);
  function set(id: string, status: Status | null) {
    setRecords((r) => {
      const n = { ...r };
      if (status) n[id] = { status, at: new Date().toISOString() };
      else delete n[id];
      return n;
    });
  }
  const statusOf = (id: string) => records[id]?.status;
  const q = query.trim().toLowerCase();
  const visible = suggestions.filter((p) => {
    const st = statusOf(p.id);
    if (tab === 'suggested' && st && st !== 'saved') return false;
    if (tab === 'requested' && st !== 'requested' && st !== 'accepted') return false;
    if (tab === 'saved' && st !== 'saved') return false;
    if (lens === 'shared' && !p.shared.length) return false;
    if (
      lens === 'mentor' &&
      !p.offers.some((o) =>
        ['Mentoring', 'Resume review', 'Mock interviews', 'Portfolio feedback'].includes(o),
      )
    )
      return false;
    if (lens === 'coffee' && !p.styles.includes('Coffee')) return false;
    if (interest && !p.interests.includes(interest)) return false;
    if (
      q &&
      ![p.name, p.role, p.company, p.location, ...p.interests].join(' ').toLowerCase().includes(q)
    )
      return false;
    return true;
  });
  const counts = useMemo(() => {
    const c = { suggested: 0, requested: 0, saved: 0 };
    suggestions.forEach((p) => {
      const st = records[p.id]?.status;
      if (!st || st === 'saved') c.suggested++;
      if (st === 'requested' || st === 'accepted') c.requested++;
      if (st === 'saved') c.saved++;
    });
    return c;
  }, [suggestions, records]);
  const interests = useMemo(
    () =>
      INTERESTS.map((i) => i.label).filter((l) => suggestions.some((p) => p.interests.includes(l))),
    [suggestions],
  );
  const mutual = useMemo(
    () => new Map(suggestions.map((p) => [p.id, mutualInterests(p, state)])),
    [suggestions, state],
  );
  const inCircle = useMemo(() => new Set(state.people.map((p) => p.name)), [state.people]);

  async function addToCircle(p: (typeof suggestions)[number]) {
    if (state.people.some((x) => x.name === p.name))
      return toast({ text: `${p.name} is already in your network.` });
    if (!canCreate(state.subscription.plan, 'people', state.people.length))
      return toast({
        text: 'You have reached the limit for people right now.',
      });
    const id = crypto.randomUUID();
    await command({
      action: 'person',
      payload: {
        id,
        name: p.name,
        role: p.role,
        company: p.company,
        met: 'Connected on Grid',
        notes: p.line,
        interests: p.interests,
        can_help_with: p.offers.join(', '),
        looking_for: '',
      },
    });
    toast({
      text: `${firstName(p.name)} added to your network.`,
      undo: () => command({ action: 'deletePerson', payload: { id } }),
    });
  }

  return (
    <>
      {embedded ? (
        <p className="mb-5 flex flex-wrap items-center gap-x-2 text-body text-muted">
          <ShieldCheck size={14} aria-hidden="true" /> People who share your interests. Connections
          are mutual: both of you have to accept.
        </p>
      ) : (
        <PageHeader
          title="Discover"
          description="People on Grid who share your interests and goals. Connections are mutual: both people have to accept, and declined requests are never shown."
        >
          <span className="chip-surface inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-ui font-medium text-muted">
            <ShieldCheck size={14} aria-hidden="true" /> Mutual connections only
          </span>
        </PageHeader>
      )}
      {!state.profile.prefs?.interests.length && (
        <p className="mb-4 rounded-field bg-accent-soft px-4 py-3 text-ui text-accent">
          Add a few interests in{' '}
          <Link href="/app/settings" className="font-semibold underline underline-offset-4">
            Settings
          </Link>{' '}
          to improve your matches.
        </p>
      )}
      {/* One toolbar: which list, a search, and an interest filter. Lenses sit underneath as chips. */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented
          label="Discover sections"
          value={tab}
          onChange={(v) => setTab(v as typeof tab)}
          options={[
            { value: 'suggested' as const, label: `Suggested · ${counts.suggested}` },
            { value: 'requested' as const, label: `Requests · ${counts.requested}` },
            { value: 'saved' as const, label: `Saved · ${counts.saved}` },
          ]}
        />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="relative block w-full sm:w-64">
            <span className="sr-only">Search suggested people</span>
            <Search
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              className="field h-10 rounded-full border-chip-line bg-chip pl-10 text-ui"
              placeholder="Search by name, role, or company"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label className="relative block">
            <span className="sr-only">Filter by interest</span>
            <select
              className="field h-10 rounded-full border-chip-line bg-chip pr-9 text-ui"
              value={interest}
              onChange={(e) => setInterest(e.target.value)}
            >
              <option value="">Any interest</option>
              {interests.map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div role="group" aria-label="Filter suggestions" className="mb-6 flex flex-wrap gap-2">
        {LENSES.map((l) => (
          <Chip
            key={l.id}
            label={l.label}
            size="sm"
            pressed={lens === l.id}
            onToggle={() => setLens(l.id)}
          />
        ))}
      </div>
      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {!loaded ? (
          <div className="grid gap-4 md:grid-cols-2" role="status" aria-label="Loading suggestions">
            <Skeleton className="h-64" />
            <Skeleton className="h-64" />
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={tab === 'requested' ? 'Send' : tab === 'saved' ? 'Bookmark' : 'Compass'}
            tint="blue"
            title={
              tab === 'requested'
                ? 'No requests yet'
                : tab === 'saved'
                  ? 'Nothing saved yet'
                  : 'No one matches those filters'
            }
            description={
              tab === 'requested'
                ? 'When you ask to connect with someone, they show up here while you wait for their reply.'
                : tab === 'saved'
                  ? 'Save people you want to come back to. Only you can see this list.'
                  : 'Try clearing a filter, or broaden your interests in Settings.'
            }
            label={lens !== 'all' || interest || q ? 'Clear filters' : undefined}
            onAction={
              lens !== 'all' || interest || q
                ? () => {
                    setLens('all');
                    setInterest('');
                    setQuery('');
                  }
                : undefined
            }
          />
        ) : (
          <motion.ul layout className="grid gap-4 md:grid-cols-2" aria-live="polite">
            <AnimatePresence initial={!reduce} mode="popLayout">
              {visible.map((p, i) => {
                const st = statusOf(p.id);
                const shared = mutual.get(p.id) || [];
                const already = inCircle.has(p.name);
                return (
                  <motion.li
                    key={p.id}
                    layout
                    initial={reduce ? false : { opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={
                      reduce
                        ? { opacity: 0 }
                        : { opacity: 0, scale: 0.96, transition: { duration: 0.18 } }
                    }
                    transition={{
                      duration: 0.4,
                      delay: Math.min(i, 6) * 0.05,
                      ease: EASE_OUT,
                    }}
                    className="card interactive flex flex-col gap-4 p-5"
                  >
                    <div className="flex items-start gap-4">
                      <Face name={p.name} size={52} />
                      <div className="min-w-0 flex-1">
                        <h2 className="truncate font-sans text-title font-bold tracking-normal">
                          {p.name}
                        </h2>
                        <p className="text-ui text-muted">
                          {p.role} · {p.company}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-small text-faint">
                          <MapPin size={12} aria-hidden="true" /> {p.location}
                        </p>
                      </div>
                      {st === 'accepted' && (
                        <Status tone="good">
                          <Check size={12} className="mr-1" aria-hidden="true" /> Accepted
                        </Status>
                      )}
                      {st === 'requested' && (
                        <Status>
                          <Clock size={12} className="mr-1" aria-hidden="true" /> Pending
                        </Status>
                      )}
                    </div>
                    <p className="text-body leading-snug">{p.line}</p>
                    {p.reasons.length > 0 && (
                      <ul className="flex flex-col gap-1.5" aria-label="Why you match">
                        {p.reasons.map((r) => (
                          <li
                            key={r}
                            className="flex items-center gap-2 text-ui font-medium text-accent"
                          >
                            <Sparkles size={14} aria-hidden="true" /> {r}
                          </li>
                        ))}
                      </ul>
                    )}
                    {shared.length > 0 && (
                      <div className="flex items-center gap-2 text-small text-muted">
                        <Faces names={shared.map((m) => m.name)} size={24} />
                        <span>
                          Shares interests with{' '}
                          {shared.map((m, j) => (
                            <span key={m.id}>
                              <Link
                                href={`/app/people/${m.id}`}
                                className="font-semibold text-fg transition-colors hover:text-accent"
                              >
                                {firstName(m.name)}
                              </Link>
                              {j < shared.length - 1 ? ' and ' : ''}
                            </span>
                          ))}{' '}
                          in your network
                        </span>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {p.interests.map((t) => (
                        <Chip key={t} label={t} size="sm" />
                      ))}
                      {p.offers.slice(0, 2).map((t) => (
                        <Chip key={t} label={t} size="sm" tint="green" />
                      ))}
                    </div>
                    <div className="mt-auto flex flex-wrap justify-end items-center gap-2 border-t border-line pt-4">
                      {st === 'accepted' ? (
                        <>
                          <Button variant="secondary" asChild>
                            <Link href={`/app/chats/new?mode=prep`}>Plan a first chat</Link>
                          </Button>
                          <Button onClick={() => void addToCircle(p)} disabled={already}>
                            <UserPlus size={15} aria-hidden="true" />{' '}
                            {already ? 'In your network' : 'Add to network'}
                          </Button>
                        </>
                      ) : st === 'requested' ? (
                        <>
                          <p className="text-small text-muted">
                            We’ll let you know when {firstName(p.name)} replies.
                          </p>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="ml-auto"
                            onClick={() => {
                              set(p.id, null);
                              toast({ text: 'Request withdrawn.' });
                            }}
                          >
                            Withdraw
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            variant="secondary"
                            size="icon"
                            aria-label={
                              st === 'saved'
                                ? `Remove ${p.name} from saved`
                                : `Save ${p.name} for later`
                            }
                            aria-pressed={st === 'saved'}
                            onClick={() => set(p.id, st === 'saved' ? null : 'saved')}
                          >
                            {st === 'saved' ? (
                              <BookmarkCheck size={16} aria-hidden="true" />
                            ) : (
                              <Bookmark size={16} aria-hidden="true" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="ml-auto"
                            aria-label={`Not now: hide ${p.name}`}
                            onClick={() => {
                              set(p.id, 'dismissed');
                              toast({
                                text: `${firstName(p.name)} hidden. They won’t be told.`,
                                undo: () => set(p.id, st === 'saved' ? 'saved' : null),
                              });
                            }}
                          >
                            <X size={15} aria-hidden="true" /> Not now
                          </Button>
                          <Button
                            onClick={() => {
                              set(p.id, 'requested');
                              toast({
                                text: `Request sent to ${firstName(p.name)}.`,
                                undo: () => set(p.id, st === 'saved' ? 'saved' : null),
                              });
                            }}
                          >
                            <Send size={15} aria-hidden="true" /> Request to connect
                          </Button>
                        </>
                      )}
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </motion.ul>
        )}
      </div>
    </>
  );
}
