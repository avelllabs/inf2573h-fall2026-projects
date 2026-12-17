'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useWorkspace } from './workspace';
import { wouldProve } from '@/lib/habits';
import { Button } from './ui/button';
import {
  Chip,
  Face,
  Field,
  IconTile,
  Icon,
  Segmented,
  Sheet,
  Status,
  Tabs,
  useToast,
} from './ui/kit';
import { AIBadge, CopyButton } from './app-parts';
import { headline, readMoment } from '@/lib/moment-read';
import { canCreate } from '@/lib/entitlements';
import {
  FEELINGS,
  MOMENT_KINDS,
  TRY_NEXT,
  WENT_WELL,
  feed,
  introDraft,
  since,
  type FeedItem,
} from '@/lib/circle';
import { cn, EASE_OUT } from '@/lib/utils';
import type { IntroStatus, MomentKind, Person, Reflection } from '@/lib/types';

export function emptyReflection(): Reflection {
  return {
    feeling: null,
    went_well: [],
    try_next: [],
    note: '',
    made_ask: null,
    created_at: new Date().toISOString(),
  };
}
const toggle = (list: string[], v: string) =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
const Legend = ({ children }: { children: React.ReactNode }) => (
  <legend className="mb-2.5 text-ui font-semibold">{children}</legend>
);

export function ReflectionEditor({
  value,
  onChange,
  askQuestion = true,
}: {
  value: Reflection;
  onChange: (r: Reflection) => void;
  askQuestion?: boolean;
}) {
  return (
    <div className="flex flex-col gap-6">
      <fieldset>
        <Legend>How did it feel for you?</Legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {FEELINGS.map((f) => {
            const on = value.feeling === f.id;
            return (
              <motion.button
                type="button"
                key={f.id}
                aria-pressed={on}
                whileTap={{ scale: 0.95 }}
                whileHover={{ y: -2 }}
                onClick={() => onChange({ ...value, feeling: on ? null : f.id })}
                className={cn(
                  `tint-${f.tint} flex flex-col items-center gap-1.5 rounded-card border py-3.5 text-body font-bold transition-[colors,box-shadow]`,
                  on
                    ? 'border-[color:var(--t)] text-[color:var(--t)]'
                    : 'chip-surface text-fg hover:border-line-strong',
                )}
                style={on ? { background: 'var(--tb)' } : undefined}
              >
                <Icon name={f.icon} size={20} className="text-[color:var(--t)]" />
                {f.label}
              </motion.button>
            );
          })}
        </div>
        <p className="mt-2 text-small text-muted">
          This is about your experience. It never rates the other person.
        </p>
      </fieldset>
      <fieldset>
        <Legend>What went well?</Legend>
        <div className="flex flex-wrap gap-2">
          {WENT_WELL.map((w) => (
            <Chip
              key={w}
              label={w}
              icon="Check"
              tint="green"
              size="sm"
              pressed={value.went_well.includes(w)}
              onToggle={() => onChange({ ...value, went_well: toggle(value.went_well, w) })}
            />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <Legend>One thing to try next time</Legend>
        <div className="flex flex-wrap gap-2">
          {TRY_NEXT.map((t) => (
            <Chip
              key={t.label}
              label={t.label}
              icon="TrendingUp"
              tint="indigo"
              size="sm"
              pressed={value.try_next.includes(t.label)}
              onToggle={() => onChange({ ...value, try_next: toggle(value.try_next, t.label) })}
            />
          ))}
        </div>
        <p className="mt-2 text-small text-muted">
          We’ll bring this back before your next conversation.
        </p>
      </fieldset>
      {askQuestion && (
        <fieldset>
          <Legend>Did you ask for something?</Legend>
          <Segmented
            label="Made an ask"
            value={value.made_ask}
            onChange={(v) => onChange({ ...value, made_ask: value.made_ask === v ? null : v })}
            options={[
              { value: true, label: 'Yes, I made an ask' },
              { value: false, label: 'Not this time' },
            ]}
          />
        </fieldset>
      )}
      <Field label="Anything else you want to remember?" optional>
        {(fid) => (
          <textarea
            id={fid}
            className="field min-h-24"
            maxLength={1200}
            value={value.note}
            onChange={(e) => onChange({ ...value, note: e.target.value })}
            placeholder="I rushed the intro. Next time, lead with the project I’m proud of."
          />
        )}
      </Field>
    </div>
  );
}

const KIND_HINT: Record<MomentKind, string> = {
  win: 'A new job, a launch, a grad. Theirs or yours.',
  intro: 'Connect two people who should know each other.',
  check_in: 'A quick hello, a congrats, a shared article.',
  event: 'A meetup, panel, hackathon or class.',
  help: 'Feedback, a referral, a favour. Given or received.',
};
type Prefill = {
  kind?: MomentKind;
  person_ids?: string[];
  title?: string;
  note?: string;
  /** Editing an existing moment (event capture, G7): keep its id and date. */
  id?: string;
  happened_at?: string;
  /** Opened from "Capture what stood out": start with the reflection open. */
  capture?: boolean;
};
export function MomentComposer({
  open,
  onClose,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  initial?: Prefill;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        initial?.capture ? 'Capture what stood out' : initial?.id ? 'Edit moment' : 'Log a moment'
      }
      wide
    >
      <ComposerBody key={initial?.id || 'new'} onClose={onClose} initial={initial} />
    </Sheet>
  );
}

/*
 * Log a moment, in one sentence. Grid reads it into a draft (kind, people, date) shown in violet
 * as "from your sentence" until you change it, the same way Capture and Add a person work.
 * New names become people when you log it. Afterwards it says what changed and what's next.
 */
const ORDER: MomentKind[] = ['event', 'check_in', 'win', 'help', 'intro'];
/** Local calendar dates (not UTC), so "Yesterday" means yesterday where you are. */
const localDay = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const today = () => localDay(0);
const yesterday = () => localDay(-1);

function ComposerBody({ onClose, initial }: { onClose: () => void; initial?: Prefill }) {
  const { state, command } = useWorkspace();
  const toast = useToast();
  const [sentence, setSentence] = useState(initial?.title || '');
  const reading = useMemo(() => readMoment(sentence, state.people), [sentence, state.people]);
  // Your choices override Grid's reading, field by field.
  const [kindSel, setKindSel] = useState<MomentKind | null>(initial?.kind || null);
  const [picked, setPicked] = useState<string[] | null>(initial?.person_ids || null);
  const [newSel, setNewSel] = useState<string[] | null>(null);
  const [dateSel, setDateSel] = useState<string | null>(
    initial?.happened_at ? initial.happened_at.slice(0, 10) : null,
  );
  const kind = kindSel || reading.kind;
  const ids = picked || reading.people;
  const newNames = newSel || reading.newNames;
  const date = dateSel || reading.date || today();
  const fromGrid = {
    kind: !kindSel && !!reading.kind,
    date: !dateSel && !!reading.date,
    person: (id: string) => !picked && reading.people.includes(id),
    name: () => !newSel && reading.newNames.length > 0,
  };
  const [note, setNote] = useState(initial?.note || '');
  const [more, setMore] = useState(!!initial?.note);
  const [reflect, setReflect] = useState(!!initial?.capture);
  const [reflection, setReflection] = useState<Reflection>(emptyReflection());
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{
    title: string;
    kind: MomentKind;
    ids: string[];
    created: { id: string; name: string }[];
  } | null>(null);

  const chosen = ids.map((id) => state.people.find((p) => p.id === id)).filter(Boolean) as Person[];
  const everyone = [...chosen.map((p) => p.name.split(' ')[0]), ...newNames];
  const total = ids.length + newNames.length;
  const draft =
    kind === 'intro' && total === 2
      ? introDraft(
          chosen[0] || ({ name: newNames[0] } as Person),
          chosen[1] || ({ name: newNames[chosen.length ? 0 : 1] } as Person),
          note || 'I think you two would get along.',
          state.profile.name,
        )
      : null;
  const q = query.trim().toLowerCase();
  const options = state.people
    .filter((p) => !ids.includes(p.id))
    .filter((p) => (q ? `${p.name} ${p.company}`.toLowerCase().includes(q) : true))
    .slice(0, q ? 6 : 8);
  const exact = state.people.some((p) => p.name.toLowerCase() === q);

  const addPerson = (id: string) => {
    setPicked([...ids, id]);
    setQuery('');
  };
  const removePerson = (id: string) => setPicked(ids.filter((x) => x !== id));
  const addNew = (name: string) => {
    const n = name.trim().replace(/\s+/g, ' ');
    if (!n || newNames.includes(n)) return;
    setNewSel([...newNames, n]);
    setQuery('');
  };
  const removeNew = (name: string) => setNewSel(newNames.filter((x) => x !== name));

  const missing = !sentence.trim()
    ? 'Say what happened, in a few words.'
    : !kind
      ? 'Pick what kind of moment it was.'
      : !total
        ? 'Add who it was with.'
        : kind === 'intro' && total !== 2
          ? 'An intro needs exactly two people.'
          : '';
  const updates = [
    ...(chosen.length
      ? [`last together for ${chosen.map((p) => p.name.split(' ')[0]).join(', ')}`]
      : []),
    ...(newNames.length ? [`adds ${newNames.join(' and ')} to your people`] : []),
    ...(total >= 2 && kind !== 'intro' ? ['links them on your map'] : []),
    ...(kind === 'intro' ? ['tracks the intro on both timelines'] : []),
  ];

  async function save() {
    setError('');
    if (missing) return setError(missing);
    if (
      !canCreate(state.subscription.plan, 'people', state.people.length + newNames.length - 1) &&
      newNames.length
    )
      return setError('Your people limit is reached. Pick people you already have.');
    setBusy(true);
    const editing = !!initial?.id;
    const id = initial?.id || crypto.randomUUID();
    const title = headline(sentence);
    try {
      const created: { id: string; name: string }[] = [];
      for (const name of newNames) {
        const pid = crypto.randomUUID();
        await command({
          action: 'person',
          payload: {
            id: pid,
            name,
            role: '',
            company: '',
            met: kind === 'event' ? title : '',
            notes: '',
          },
        });
        created.push({ id: pid, name });
      }
      const all = [...ids, ...created.map((c) => c.id)];
      // Checked before saving, against your earlier notes only.
      const proved = reflect ? wouldProve(state, reflection.went_well, id)[0] : undefined;
      await command({
        action: 'moment',
        payload: {
          id,
          kind: kind!,
          person_ids: all,
          title,
          note,
          happened_at:
            editing && initial?.happened_at && date === initial.happened_at.slice(0, 10)
              ? initial.happened_at
              : new Date(`${date}T12:00:00`).toISOString(),
          intro_status: kind === 'intro' ? 'asked' : null,
          reflection: reflect ? { ...reflection, created_at: new Date().toISOString() } : null,
        },
      });
      if (editing) {
        onClose();
        toast({ text: 'Moment updated.' });
        return;
      }
      toast({
        text: proved
          ? `Logged. You did what you said you’d try: ${proved.toLowerCase()}.`
          : kind === 'win'
            ? 'Moment logged. Nice one!'
            : 'Moment logged.',
        tone: kind === 'win' || proved ? 'win' : undefined,
        action: proved ? { label: 'See progress', href: '/app/learn?tab=progress' } : undefined,
        // Undo takes back everything this log did, including people it added.
        undo: async () => {
          await command({ action: 'deleteMoment', payload: { id } });
          for (const c of created) await command({ action: 'deletePerson', payload: { id: c.id } });
        },
      });
      setDone({ title, kind: kind!, ids: all, created });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) return <Logged done={done} onClose={onClose} />;

  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div>
        <label htmlFor="moment-sentence" className="text-body font-semibold">
          What happened?
        </label>
        <p className="mt-0.5 text-small text-muted">
          One sentence is enough. Grid fills in the details below for you to check.
        </p>
        <textarea
          id="moment-sentence"
          ref={(el) => {
            // The dialog focuses its close button first; the sentence is where you start.
            if (el && !el.dataset.focused) {
              el.dataset.focused = '1';
              requestAnimationFrame(() => el.focus());
            }
          }}
          rows={2}
          maxLength={200}
          value={sentence}
          onChange={(e) => setSentence(e.target.value)}
          placeholder="Met Lena and Tom at the Design Systems meetup yesterday"
          className="field mt-2 resize-none text-title leading-snug"
        />
        {reading.chatLike && !initial?.id && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-field border border-ai-line bg-ai-mark/40 px-3.5 py-2.5 text-small">
            <span className="flex items-start gap-1.5">
              <Sparkles size={13} className="mt-0.5 shrink-0 text-ai-ink" aria-hidden="true" />
              Sounds like a conversation. Capture it there to get a summary, next steps and a
              follow-up.
            </span>
            <Link
              href={`/app/chats/new?mode=debrief${ids[0] ? `&person=${ids[0]}` : ''}`}
              onClick={onClose}
              className="font-semibold text-accent hover:underline"
            >
              Add notes from a chat instead
            </Link>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-5 rounded-card border border-line bg-surface-2/40 p-4 md:p-5">
        <fieldset>
          <legend className="mb-2 flex w-full items-center justify-between gap-2 text-ui font-semibold">
            Kind of moment
            {fromGrid.kind && <FromSentence />}
          </legend>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Kind of moment">
            {ORDER.map((k) => {
              const on = kind === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setKindSel(k)}
                  className={cn(
                    'flex h-9 items-center gap-1.5 rounded-full border pl-1.5 pr-3 text-ui font-medium transition-colors',
                    on
                      ? fromGrid.kind
                        ? 'border-ai-ink bg-ai-mark text-fg'
                        : 'border-fg bg-fg text-bg'
                      : 'border-line bg-surface hover:border-line-strong',
                  )}
                >
                  <IconTile name={MOMENT_KINDS[k].icon} tint={MOMENT_KINDS[k].tint} size="sm" />
                  {MOMENT_KINDS[k].label}
                </button>
              );
            })}
          </div>
          {kind && <p className="mt-1.5 text-small text-muted">{KIND_HINT[kind]}</p>}
        </fieldset>

        <fieldset>
          <legend className="mb-2 flex w-full items-center justify-between gap-2 text-ui font-semibold">
            {kind === 'intro' ? 'Who are you introducing? Two people.' : 'Who was it with?'}
            {(reading.people.length > 0 || reading.newNames.length > 0) && !picked && !newSel && (
              <FromSentence />
            )}
          </legend>
          {(chosen.length > 0 || newNames.length > 0) && (
            <ul className="mb-2 flex flex-wrap gap-1.5">
              {chosen.map((p) => (
                <li key={p.id}>
                  <span
                    className={cn(
                      'flex h-9 items-center gap-1.5 rounded-full border py-1 pl-1 pr-1.5 text-ui font-semibold',
                      fromGrid.person(p.id)
                        ? 'border-ai-line bg-ai-mark/60'
                        : 'border-fg/70 bg-surface',
                    )}
                  >
                    <Face name={p.name} size={26} />
                    {p.name}
                    <button
                      type="button"
                      aria-label={`Remove ${p.name}`}
                      onClick={() => removePerson(p.id)}
                      className="grid h-6 w-6 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"
                    >
                      <X size={13} />
                    </button>
                  </span>
                </li>
              ))}
              {newNames.map((n) => (
                <li key={n}>
                  <span
                    className={cn(
                      'flex h-9 items-center gap-1.5 rounded-full border border-dashed py-1 pl-2.5 pr-1.5 text-ui font-semibold',
                      fromGrid.name() ? 'border-ai-ink bg-ai-mark/60' : 'border-fg/70 bg-surface',
                    )}
                  >
                    <UserPlus size={14} className="text-muted" aria-hidden="true" />
                    {n}
                    <span className="text-caption font-medium text-muted">new</span>
                    <button
                      type="button"
                      aria-label={`Remove ${n}`}
                      onClick={() => removeNew(n)}
                      className="grid h-6 w-6 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"
                    >
                      <X size={13} />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="rounded-field border border-field-line bg-surface focus-within:border-accent focus-within:ring-[3px] focus-within:ring-accent/20">
            <label className="flex items-center gap-2 px-3">
              <Search size={15} className="text-muted" aria-hidden="true" />
              <span className="sr-only">Add someone</span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && query.trim()) {
                    e.preventDefault();
                    if (options[0] && q && options[0].name.toLowerCase().startsWith(q))
                      addPerson(options[0].id);
                    else if (!exact) addNew(query);
                  }
                }}
                placeholder="Add someone, or type a new name"
                className="h-10 min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-faint"
              />
            </label>
            <div className="flex flex-wrap gap-1.5 border-t border-line px-2.5 py-2">
              {options.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addPerson(p.id)}
                  className="flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface py-0.5 pl-0.5 pr-2.5 text-small hover:border-line-strong"
                >
                  <Face name={p.name} size={24} />
                  {p.name}
                </button>
              ))}
              {q && !exact && (
                <button
                  type="button"
                  onClick={() => addNew(query)}
                  className="flex h-8 items-center gap-1.5 rounded-full border border-dashed border-line-strong px-2.5 text-small font-semibold hover:bg-surface-2"
                >
                  <UserPlus size={14} aria-hidden="true" /> Add “{query.trim()}” as someone new
                </button>
              )}
              {!options.length && !q && (
                <span className="px-1 text-small text-muted">Everyone’s already added.</span>
              )}
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 flex w-full items-center justify-between gap-2 text-ui font-semibold">
            When
            {fromGrid.date && <FromSentence />}
          </legend>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              ['Today', today()],
              ['Yesterday', yesterday()],
            ].map(([label, v]) => (
              <button
                key={label}
                type="button"
                aria-pressed={date === v}
                onClick={() => setDateSel(v)}
                className={cn(
                  'h-9 rounded-full border px-3.5 text-ui transition-colors',
                  date === v
                    ? fromGrid.date
                      ? 'border-ai-ink bg-ai-mark'
                      : 'border-fg bg-fg text-bg'
                    : 'border-line bg-surface hover:border-line-strong',
                )}
              >
                {label}
              </button>
            ))}
            <input
              aria-label="Date"
              type="date"
              className="field h-9 w-auto py-0"
              value={date}
              max={today()}
              onChange={(e) => e.target.value && setDateSel(e.target.value)}
            />
          </div>
        </fieldset>
      </div>

      {draft && (
        <div>
          <AIBadge label="Drafted by Grid. Copy into your own messages." className="mb-2" />
          <IntroDraft ask={draft.ask} connect={draft.connect} />
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Disclosure
          open={more}
          onToggle={() => setMore((m) => !m)}
          label={kind === 'intro' ? 'Why should they meet?' : 'More detail'}
          hint="Optional"
        >
          <textarea
            aria-label={kind === 'intro' ? 'Why should they meet?' : 'More detail'}
            className="field min-h-20"
            maxLength={4000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              kind === 'intro'
                ? 'Sam is hiring a design intern; Jordan’s mentee is looking.'
                : 'Anything you want to remember: what you talked about, what they’re working on.'
            }
          />
        </Disclosure>
        <Disclosure
          open={reflect}
          onToggle={() => setReflect((r) => !r)}
          label="How it felt"
          hint="Optional. Only you can answer this, so Grid doesn’t draft it."
        >
          <ReflectionEditor
            value={reflection}
            onChange={setReflection}
            askQuestion={kind !== 'win'}
          />
        </Disclosure>
      </div>

      {error && (
        <p className="text-small font-medium text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-small text-muted">
          {updates.length ? (
            <>
              <span className="font-semibold text-fg">Logging this </span>
              {updates.join(', ')}. Private to you; nothing is sent.
            </>
          ) : (
            'Private to you. Nothing is posted or sent.'
          )}
        </p>
        <Button disabled={busy} className="shrink-0">
          {busy
            ? 'Logging…'
            : everyone.length
              ? `Log moment with ${everyone.length > 2 ? `${everyone.length} people` : everyone.join(' & ')}`
              : 'Log moment'}
        </Button>
      </div>
    </form>
  );
}

function FromSentence() {
  return (
    <span className="inline-flex items-center gap-1 text-caption font-semibold text-ai-ink">
      <Sparkles size={11} aria-hidden="true" /> From your sentence
    </span>
  );
}

function Disclosure({
  open,
  onToggle,
  label,
  hint,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-card border border-line">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-3 text-left"
      >
        <ChevronDown
          size={16}
          className={cn('shrink-0 transition-transform', open ? '' : '-rotate-90')}
          aria-hidden="true"
        />
        <span className="text-ui font-semibold">{label}</span>
        <span className="truncate text-small text-muted">{hint}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** After logging: what changed, and the one or two things worth doing next. */
function Logged({
  done,
  onClose,
}: {
  done: { title: string; kind: MomentKind; ids: string[]; created: { id: string; name: string }[] };
  onClose: () => void;
}) {
  const { state } = useWorkspace();
  const people = done.ids
    .map((id) => state.people.find((p) => p.id === id))
    .filter(Boolean) as Person[];
  const firstOf = (n: string) => n.split(' ')[0];
  const next: { label: string; detail: string; href: string }[] = [];
  for (const c of done.created.slice(0, 2))
    next.push({
      label: `Add what you know about ${firstOf(c.name)}`,
      detail: 'Role, company, what they can help with. A name is all Grid has.',
      href: `/app/people/${c.id}?edit=1`,
    });
  if (done.kind === 'event' || done.kind === 'check_in')
    for (const p of people.slice(0, done.created.length ? 1 : 2))
      next.push({
        label: `Plan a follow-up chat with ${firstOf(p.name)}`,
        detail: 'While the conversation is fresh.',
        href: `/app/chats/new?person=${p.id}`,
      });
  if (done.kind === 'win' && people[0])
    next.push({
      label: `See ${firstOf(people[0].name)}’s page`,
      detail: 'A short congratulations message keeps the thread warm.',
      href: `/app/people/${people[0].id}`,
    });
  if (done.kind === 'intro')
    next.push({
      label: 'Mark it connected later',
      detail: 'When they’ve met, update the intro on either person’s timeline.',
      href: `/app/people/${people[0]?.id || ''}`,
    });
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-3">
        <motion.span
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-success text-white"
        >
          <Check size={20} strokeWidth={3} aria-hidden="true" />
        </motion.span>
        <div>
          <p className="text-title font-semibold">Logged</p>
          <p className="text-ui text-muted">{done.title}</p>
          <div className="mt-2 flex -space-x-2">
            {people.slice(0, 6).map((p) => (
              <span key={p.id} className="rounded-full ring-2 ring-surface">
                <Face name={p.name} size={28} />
              </span>
            ))}
          </div>
        </div>
      </div>
      {next.length > 0 && (
        <section>
          <h3 className="mb-2 text-ui font-semibold text-muted">What’s next</h3>
          <ul className="flex flex-col gap-2">
            {next.slice(0, 3).map((n) => (
              <li key={n.label}>
                <Link
                  href={n.href}
                  onClick={onClose}
                  className="group flex items-center gap-3 rounded-card border border-line bg-surface p-3.5 hover:border-line-strong"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-semibold group-hover:text-accent">
                      {n.label}
                    </span>
                    <span className="block text-small text-muted">{n.detail}</span>
                  </span>
                  <ArrowUpRight size={15} className="shrink-0 text-muted" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  );
}

export function IntroDraft({ ask, connect }: { ask: string; connect: string }) {
  return (
    <div className="rounded-card border border-accent/20 bg-accent-soft/40 p-4">
      <p className="mb-3 text-small text-muted">Ask both people first, then connect them.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          ['1', 'Ask the first person', ask],
          ['2', 'Once they say yes, connect them', connect],
        ].map(([n, label, text]) => (
          <div key={n} className="rounded-[14px] border border-line bg-surface p-3.5">
            <div className="mb-2 flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-caption font-bold text-accent-fg">
                {n}
              </span>
              <strong className="flex-1 text-ui">{label}</strong>
              <CopyButton text={text} />
            </div>
            <p className="whitespace-pre-wrap text-ui text-fg">{text}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-caption text-muted">
        Drafts only. Copy them into your own messages; Grid never sends anything.
      </p>
    </div>
  );
}

const STATUS_LABEL: Record<IntroStatus, string> = {
  idea: 'Idea',
  asked: 'Asked',
  connected: 'Connected',
  passed: 'Not now',
};
export function FeedCard({ item }: { item: FeedItem }) {
  const { command } = useWorkspace();
  const toast = useToast();
  const reduce = useReducedMotion();
  const k = MOMENT_KINDS[item.kind];
  const names = item.people.map((p) => p.name);
  const strip = (m: NonNullable<FeedItem['moment']>) => {
    const { user_id: _u, created_at: _c, ...rest } = m;
    void _u;
    void _c;
    return rest;
  };
  async function setStatus(s: IntroStatus) {
    if (!item.moment) return;
    const prev = item.moment.intro_status ?? null;
    const m = strip(item.moment);
    await command({ action: 'moment', payload: { ...m, intro_status: s } });
    toast({
      text:
        s === 'connected'
          ? 'Connected! You made that happen.'
          : `Marked as ${STATUS_LABEL[s].toLowerCase()}.`,
      tone: s === 'connected' ? 'win' : undefined,
      undo: () => command({ action: 'moment', payload: { ...m, intro_status: prev } }),
    });
  }
  async function remove() {
    if (!item.moment) return;
    const m = strip(item.moment);
    await command({ action: 'deleteMoment', payload: { id: item.id } });
    toast({ text: 'Moment removed.', undo: () => command({ action: 'moment', payload: m }) });
  }
  return (
    <motion.article
      initial={reduce ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: EASE_OUT }}
      className="grid gap-x-4 gap-y-1 py-5 sm:grid-cols-[32px_1fr]"
    >
      <div className="hidden sm:block">
        <IconTile name={k.icon} tint={k.tint} size="sm" />
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-small text-muted">
          <span className="font-semibold text-fg">{names.join(' & ') || 'Someone'}</span>
          <span>{item.upcoming ? 'Upcoming chat' : k.verb}</span>
          {item.intro_status && (
            <Status
              tone={
                item.intro_status === 'connected'
                  ? 'good'
                  : item.intro_status === 'asked'
                    ? 'warn'
                    : 'neutral'
              }
            >
              {STATUS_LABEL[item.intro_status]}
            </Status>
          )}
          {item.reflection?.feeling && <Status>Felt {item.reflection.feeling}</Status>}
          <time dateTime={item.date} className="ml-auto text-faint">
            {item.upcoming ? 'Coming up' : since(item.date)}
          </time>
        </div>
        <h3 className="mt-1 text-title leading-snug">{item.title}</h3>
        {item.note && <p className="mt-1 text-ui leading-relaxed text-muted">{item.note}</p>}
        {item.reflection &&
          (item.reflection.went_well.length > 0 || item.reflection.try_next.length > 0) && (
            <p className="mt-2 text-small text-muted">
              {item.reflection.went_well.slice(0, 2).map((w) => (
                <span key={w} className="mr-3 inline-flex items-center gap-1">
                  <Check size={12} className="text-success" /> {w}
                </span>
              ))}
              {item.reflection.try_next.slice(0, 1).map((w) => (
                <span
                  key={w}
                  className="inline-flex items-center rounded-full bg-surface-2 px-2.5 py-1 text-small font-medium text-fg"
                >
                  Next time: {w.toLowerCase()}
                </span>
              ))}
            </p>
          )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {item.kind === 'intro' && item.moment && item.intro_status !== 'connected' && (
            <>
              <Button size="sm" variant="secondary" onClick={() => void setStatus('connected')}>
                They connected
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void setStatus('passed')}>
                Not now
              </Button>
            </>
          )}
          {item.kind === 'chat' ? (
            <Button size="sm" variant="secondary" asChild>
              <Link href={item.href}>
                {item.reflection ? 'Open' : item.upcoming ? 'Open your plan' : 'How did it go?'}{' '}
                <ArrowUpRight size={13} />
              </Link>
            </Button>
          ) : (
            <>
              <Button size="sm" variant="secondary" asChild>
                <Link href={item.href}>
                  {item.people[0]?.name.split(' ')[0] || 'Open'}’s page <ArrowUpRight size={13} />
                </Link>
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                className="ml-auto"
                aria-label="Remove moment"
                onClick={() => void remove()}
              >
                <Trash2 size={14} />
              </Button>
            </>
          )}
        </div>
      </div>
    </motion.article>
  );
}
const FILTERS: { id: 'all' | MomentKind | 'chat'; label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'chat', label: 'Chats' },
  { id: 'win', label: 'Wins' },
  { id: 'intro', label: 'Intros' },
  { id: 'check_in', label: 'Check-ins' },
  { id: 'help', label: 'Help' },
];
export function Feed({
  personId,
  limit,
  pastOnly = false,
  filters = true,
}: {
  personId?: string;
  limit?: number;
  /** Leave out upcoming chats (Home lists those under Coming up). */
  pastOnly?: boolean;
  /** Show the kind filters. Off on Home, where the feed is a short, secondary history. */
  filters?: boolean;
}) {
  const { state } = useWorkspace();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [expanded, setExpanded] = useState(false);
  const [now] = useState(() => Date.now());
  const items = useMemo(
    () =>
      feed(state, now).filter(
        (i) =>
          (filter === 'all' || i.kind === filter) &&
          (!pastOnly || !i.upcoming) &&
          (!personId || i.people.some((p) => p.id === personId)),
      ),
    [state, filter, personId, now, pastOnly],
  );
  return (
    <div className="min-w-0">
      {filters && (
        <Tabs
          label={personId ? `Filter moments with ${personId}` : 'Filter moments'}
          value={filter}
          onChange={(id) => setFilter(id as (typeof FILTERS)[number]['id'])}
          size="sm"
          tabs={FILTERS.map((f) => ({ id: f.id, label: f.label }))}
        />
      )}
      {items.length ? (
        <>
          {/* Switching a filter swaps the whole list in one go; no per-row shuffling. */}
          <div key={filter} className="card flex flex-col divide-y divide-line px-5">
            {items
              .slice(0, expanded ? (limit ?? items.length) : Math.min(limit ?? items.length, 5))
              .map((i) => (
                <FeedCard key={i.id} item={i} />
              ))}
          </div>
          {!expanded && Math.min(limit ?? items.length, items.length) > 5 && (
            <div className="mt-3 flex justify-center">
              <Button variant="secondary" size="sm" onClick={() => setExpanded(true)}>
                Show {Math.min(limit ?? items.length, items.length) - 5} more
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="card flex flex-col items-start gap-3 px-6 py-10">
          <IconTile name="Sparkles" tint="purple" />
          <p className="text-ui text-muted">
            {filter === 'all'
              ? 'Nothing here yet. Moments you log will show up here.'
              : 'Nothing in this filter yet.'}
          </p>
        </div>
      )}
    </div>
  );
}
