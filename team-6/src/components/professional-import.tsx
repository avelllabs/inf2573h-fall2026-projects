'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileUp,
  Linkedin,
  ClipboardPaste,
  X,
  ShieldCheck,
} from 'lucide-react';
import { useWorkspace } from './workspace';
import { Button } from './ui/button';
import { Face, PageHeader } from './ui/kit';
import { exportChanges } from '@/lib/linkedin';
import {
  FIELD_LABEL,
  SOURCE_LABEL,
  fromExport,
  fromPasted,
  merge,
  type Draft,
  type ParseResult,
} from '@/lib/professional';
import { professionalFields, type ProfessionalItem } from '@/lib/types';
import { cn } from '@/lib/utils';

/**
 * Bring in professional context: connect → choose → review → use as context.
 * Every item is chosen by the user, editable, removable, and labelled with where it came from.
 */
export function ProfessionalImport() {
  const { state, command } = useWorkspace();
  const p = state.profile;
  const current = p.professional || [];
  const [found, setFound] = useState<ParseResult | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [people, setPeople] = useState<Set<number>>(new Set());
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [paste, setPaste] = useState('');
  const [useHeadline, setUseHeadline] = useState(false);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [updated, setUpdated] = useState<Set<string>>(new Set());
  const changes = useMemo(
    () => (found ? exportChanges(found.connections, state.people) : []),
    [found, state.people],
  );
  async function applyChange(c: (typeof changes)[number]) {
    const q = c.person;
    await command({
      action: 'person',
      payload: {
        id: q.id,
        name: q.name,
        role: c.now.role,
        company: c.now.company,
        met: q.met,
        notes: q.notes,
        interests: q.interests,
        looking_for: q.looking_for,
        can_help_with: q.can_help_with,
        rhythm_days: q.rhythm_days ?? null,
        // Kept so Home can suggest a congratulations, with this file as the evidence.
        role_change: {
          from_role: c.was.role,
          from_company: c.was.company,
          to_role: c.now.role,
          to_company: c.now.company,
          seen_at: new Date().toISOString(),
          source: 'linkedin-export',
        },
      },
    });
    setUpdated((s) => new Set(s).add(q.id));
  }

  const saveProfile = (patch: { professional?: ProfessionalItem[]; background?: string }) =>
    command({
      action: 'profile',
      payload: {
        name: p.name,
        background: patch.background ?? p.background,
        goal: p.goal,
        timezone: p.timezone,
        onboarded: p.onboarded,
        professional: patch.professional ?? current,
      },
    });

  async function readFiles(list: FileList | null) {
    setError('');
    setMessage('');
    if (!list?.length) return;
    const files = await Promise.all(
      [...list].map(async (f) => ({ name: f.name, text: await f.text() })),
    );
    const r = fromExport(files);
    setFound(r);
    setPicked(new Set());
    setPeople(new Set());
    setEdits({});
  }
  function readPaste() {
    if (!paste.trim()) return;
    setFound(fromPasted(paste));
    setPicked(new Set());
    setPeople(new Set());
    setEdits({});
  }
  async function importChosen() {
    if (!found) return;
    setBusy(true);
    setError('');
    try {
      const chosen: Draft[] = [...picked]
        .map((i) => ({ ...found.items[i], value: (edits[i] ?? found.items[i].value).trim() }))
        .filter((d) => d.value);
      const headline = chosen.find((d) => d.field === 'headline')?.value;
      await saveProfile({
        professional: merge(current, chosen),
        background: useHeadline && headline ? headline.slice(0, 1000) : undefined,
      });
      // People only when the user ticked them. A LinkedIn connection is not a relationship: no reminder, no history.
      for (const i of people) {
        const c = found.connections[i];
        await command({
          action: 'person',
          payload: {
            id: crypto.randomUUID(),
            name: c.name,
            role: c.position,
            company: c.company,
            met: c.connectedOn
              ? `Connected on LinkedIn, ${c.connectedOn}`
              : 'Connected on LinkedIn',
            notes: '',
            rhythm_days: null,
          },
        });
      }
      setMessage(
        `Added ${chosen.length} item${chosen.length === 1 ? '' : 's'}${people.size ? ` and ${people.size} ${people.size === 1 ? 'person' : 'people'}` : ''}. Edit or remove any of it under “In Grid now”.`,
      );
      setFound(null);
      setPaste('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const groups = useMemo(() => {
    if (!found) return [];
    return professionalFields
      .map((f) => ({
        field: f,
        rows: found.items.map((d, i) => ({ d, i })).filter((x) => x.d.field === f),
      }))
      .filter((g) => g.rows.length);
  }, [found]);
  const toggle = (set: Set<number>, i: number) => {
    const n = new Set(set);
    if (n.has(i)) n.delete(i);
    else n.add(i);
    return n;
  };
  const newConnections = (found?.connections || []).filter(
    (c) => !state.people.some((p) => p.name.toLowerCase() === c.name.toLowerCase()),
  ).length;
  const shownConnections = (found?.connections || [])
    .map((c, i) => ({ c, i }))
    // People already in Grid are listed above if something changed, never offered twice.
    .filter(({ c }) => !state.people.some((p) => p.name.toLowerCase() === c.name.toLowerCase()))
    .filter(
      ({ c }) =>
        !query ||
        `${c.name} ${c.company} ${c.position}`.toLowerCase().includes(query.toLowerCase()),
    )
    .slice(0, 30);

  const step = found ? 2 : message ? 3 : 1;
  return (
    <>
      <Link
        href="/app/settings"
        className="mb-3 inline-flex h-9 items-center gap-1.5 text-small font-semibold text-muted hover:text-fg"
      >
        <ArrowLeft size={14} aria-hidden="true" /> Settings
      </Link>
      <PageHeader
        title="Professional background"
        description="Bring in your experience, education and skills from LinkedIn. You pick every item, and can edit or remove any of it later."
      />
      <ol
        className="mb-8 flex flex-wrap items-center gap-x-3 gap-y-2 text-small"
        aria-label="Steps"
      >
        {['Choose a source', 'Pick what to bring in', 'Added to Grid'].map((label, k) => (
          <li key={label} className="flex items-center gap-2">
            <span
              className={cn(
                'flex h-6 w-6 items-center justify-center rounded-full text-caption font-bold',
                k + 1 < step
                  ? 'bg-accent text-accent-fg'
                  : k + 1 === step
                    ? 'bg-accent-soft text-accent ring-2 ring-accent'
                    : 'bg-surface-2 text-muted',
              )}
              aria-hidden="true"
            >
              {k + 1 < step ? '✓' : k + 1}
            </span>
            <span
              className={cn(k + 1 === step ? 'font-semibold text-fg' : 'text-muted')}
              aria-current={k + 1 === step ? 'step' : undefined}
            >
              {label}
            </span>
            {k < 2 && <span className="h-px w-5 bg-line-strong" aria-hidden="true" />}
          </li>
        ))}
      </ol>

      {message && (
        <p
          role="status"
          className="mb-8 rounded-field bg-accent-soft px-4 py-3 text-ui text-accent-strong dark:text-accent"
        >
          {message}
        </p>
      )}

      {!found && (
        <div className="mb-12 grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section aria-labelledby="source-title" className="min-w-0">
            <h2 id="source-title" className="sr-only">
              Choose a source
            </h2>
            <div className="card p-5 md:p-6">
              <div className="flex items-center gap-2">
                <FileUp size={18} className="text-accent" aria-hidden="true" />
                <h3 className="text-title">Your LinkedIn data export</h3>
                <span className="rounded-full bg-accent-soft px-2 py-0.5 text-caption font-semibold text-accent">
                  Most complete
                </span>
              </div>
              <ol className="mt-3 flex list-decimal flex-col gap-1 pl-5 text-ui text-muted marker:text-faint">
                <li>
                  On LinkedIn, open Settings, then Data privacy, then{' '}
                  <span className="text-fg">Get a copy of your data</span>.
                </li>
                <li>
                  Pick Profile, Positions, Education, Skills and Certifications. It arrives in
                  minutes. Connections can take up to 48 hours.
                </li>
                <li>Unzip it and choose the .csv files.</li>
              </ol>
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="pressable inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-brand px-5 text-body font-semibold text-brand-fg hover:bg-accent-strong focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2">
                  <FileUp size={15} aria-hidden="true" /> Choose .csv files
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    multiple
                    className="sr-only"
                    onChange={(e) => void readFiles(e.target.files)}
                  />
                </label>
                <p className="text-small text-muted">
                  Read in your browser. Nothing is saved until you pick items.
                </p>
              </div>
              <div className="mt-6 border-t border-line pt-5">
                <label htmlFor="paste" className="flex items-center gap-2 text-body font-semibold">
                  <ClipboardPaste size={16} className="text-muted" aria-hidden="true" /> Or paste
                  from your profile page
                </label>
                <textarea
                  id="paste"
                  className="field mt-2 min-h-24 text-ui"
                  value={paste}
                  onChange={(e) => setPaste(e.target.value)}
                  placeholder="Your headline, experience and skills, copied from LinkedIn."
                  maxLength={20000}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  disabled={!paste.trim()}
                  onClick={readPaste}
                >
                  Read pasted text
                </Button>
              </div>
            </div>
            <p className="mt-3 flex items-start gap-2 text-small text-muted">
              <Linkedin size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              Signing in with LinkedIn would only share your name, photo and email, not your
              experience, so Grid uses the export instead.
            </p>
          </section>
          <Uses />
        </div>
      )}

      {found && (
        <section className="mb-12" aria-labelledby="pick-title">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <h2 id="pick-title" className="text-section">
              Pick what to bring in
            </h2>
            <p className="text-small text-muted" aria-live="polite">
              {picked.size + people.size} selected
            </p>
          </div>
          {found.unrecognised.length > 0 && (
            <p className="mb-3 text-small text-muted">
              Skipped, not a file Grid reads: {found.unrecognised.join(', ')}.
            </p>
          )}
          {!found.items.length && !found.connections.length && (
            <p className="text-ui text-muted">
              Nothing Grid could read. Try the .csv files from the export, or paste instead.
            </p>
          )}
          {groups.length > 0 && (
            <div className="card divide-y divide-line">
              {groups.map((g) => (
                <fieldset key={g.field} className="min-w-0 px-5 py-4 md:px-6">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <legend className="float-left text-small font-semibold text-muted">
                      {FIELD_LABEL[g.field]}
                    </legend>
                    <button
                      type="button"
                      className="h-9 rounded-full px-3 text-small font-semibold text-accent hover:bg-accent-soft"
                      onClick={() => setPicked((s) => new Set([...s, ...g.rows.map((r) => r.i)]))}
                      aria-label={`Select all ${FIELD_LABEL[g.field].toLowerCase()}`}
                    >
                      Select all
                    </button>
                  </div>
                  <ul className="clear-both flex flex-col gap-1.5">
                    {g.rows.map(({ d, i }) => (
                      <li key={i} className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          className="h-5 w-5 shrink-0 accent-accent"
                          checked={picked.has(i)}
                          onChange={() => setPicked((s) => toggle(s, i))}
                          aria-label={`Bring in ${d.value}`}
                        />
                        <input
                          className={cn(
                            'field h-10 min-w-0 flex-1 px-3 py-1 text-ui',
                            !picked.has(i) && 'text-muted',
                          )}
                          value={edits[i] ?? d.value}
                          onChange={(e) => setEdits((x) => ({ ...x, [i]: e.target.value }))}
                          maxLength={300}
                          aria-label={`Edit ${d.value}`}
                        />
                        <span className="hidden shrink-0 text-caption text-muted md:block">
                          {d.sourceDetail}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {g.field === 'headline' && (
                    <label className="mt-3 flex items-center gap-2 text-ui">
                      <input
                        type="checkbox"
                        className="h-4.5 w-4.5 accent-accent"
                        checked={useHeadline}
                        onChange={() => setUseHeadline(!useHeadline)}
                      />
                      Also use it as my one-line background
                    </label>
                  )}
                </fieldset>
              ))}
            </div>
          )}
          {changes.length > 0 && (
            <div className="card mt-4 p-5 md:p-6" aria-labelledby="changes-title">
              <h3 id="changes-title" className="text-body">
                New roles among your people
              </h3>
              <p className="mt-1 max-w-[62ch] text-ui text-muted">
                Your connections file lists a different role or company for{' '}
                {changes.length === 1 ? 'one person' : `${changes.length} people`} already in Grid.
                Grid only compares people you added, by full name. A new role is a good reason to
                say congratulations.
              </p>
              <ul className="mt-3 flex flex-col divide-y divide-line">
                {changes.map((c) => {
                  const first = c.person.name.split(' ')[0];
                  const done = updated.has(c.person.id);
                  const line = (r: { role: string; company: string }) =>
                    [r.role, r.company].filter(Boolean).join(' at ');
                  return (
                    <li key={c.person.id} className="flex flex-wrap items-center gap-3 py-3">
                      <Face name={c.person.name} size={32} />
                      <div className="min-w-0 flex-1">
                        <p className="text-ui font-semibold">{c.person.name}</p>
                        <p className="text-small text-muted">
                          <span className="line-through decoration-line-strong">{line(c.was)}</span>
                          <ArrowRight size={12} className="mx-1 inline" aria-label="now" />
                          <span className="text-fg">{line(c.now)}</span>
                        </p>
                        <p className="text-caption text-faint">
                          From your LinkedIn connections file
                          {c.connectedOn ? `, connected ${c.connectedOn}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={done}
                          onClick={() => void applyChange(c)}
                        >
                          {done ? (
                            <>
                              <Check size={14} aria-hidden="true" /> Updated
                            </>
                          ) : (
                            `Update ${first}`
                          )}
                        </Button>
                        <Button size="sm" variant="ghost" asChild>
                          <Link href={`/app/chats/new?person=${c.person.id}`}>Plan a check-in</Link>
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {found.connections.length > 0 && (
            <div className="card mt-4 p-5 md:p-6">
              <h3 className="text-body">Add people you actually talk to (optional)</h3>
              <p className="mt-1 max-w-[62ch] text-ui text-muted">
                A LinkedIn connection says nothing about how well you know someone. People you add
                start with no history and no reminders.
              </p>
              <label className="sr-only" htmlFor="conn-search">
                Search connections
              </label>
              <input
                id="conn-search"
                className="field mt-3 h-10 px-3 py-1 text-ui"
                placeholder={`Search ${newConnections} connections`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <ul className="mt-2 flex max-h-72 flex-col gap-1 overflow-y-auto">
                {shownConnections.map(({ c, i }) => (
                  <li key={i}>
                    <label className="flex min-h-11 items-center gap-3 rounded-field px-1 py-1.5 text-ui hover:bg-surface-2">
                      <input
                        type="checkbox"
                        className="h-5 w-5 shrink-0 accent-accent"
                        checked={people.has(i)}
                        onChange={() => setPeople((s) => toggle(s, i))}
                      />
                      <span className="min-w-0 flex-1">
                        <b className="font-semibold">{c.name}</b>{' '}
                        <span className="text-muted">
                          {[c.position, c.company].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {error && (
            <p className="mt-3 text-small text-danger" role="alert">
              {error}
            </p>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => setFound(null)}>
              Back to sources
            </Button>
            <Button
              disabled={busy || !(picked.size + people.size)}
              onClick={() => void importChosen()}
            >
              {picked.size + people.size
                ? `Add ${picked.size + people.size} to Grid`
                : 'Pick items to add'}
            </Button>
          </div>
        </section>
      )}

      <section className="mb-12" aria-labelledby="have-title">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 id="have-title" className="text-section">
            In Grid now{' '}
            <span className="text-body font-normal text-muted">
              {current.length ? `· ${current.length}` : ''}
            </span>
          </h2>
          {current.length > 0 && (
            <button
              type="button"
              className="h-9 rounded-full px-3 text-small font-semibold text-danger hover:bg-danger-soft"
              onClick={() => {
                if (confirm('Remove everything you imported? People you added stay.'))
                  void saveProfile({ professional: [] });
              }}
            >
              Remove all
            </button>
          )}
        </div>
        {!current.length ? (
          <p className="text-ui text-muted">
            Nothing yet. Whatever you add shows here, with where it came from.
          </p>
        ) : (
          <div className="card divide-y divide-line px-5 md:px-6">
            {professionalFields
              .filter((f) => current.some((x) => x.field === f))
              .map((f) => (
                <div key={f} className="py-4">
                  <h3 className="mb-2 text-small font-semibold text-muted">{FIELD_LABEL[f]}</h3>
                  <ul className="flex flex-col gap-1.5">
                    {current
                      .filter((x) => x.field === f)
                      .map((x) => (
                        <ImportedRow
                          key={x.id}
                          item={x}
                          onSave={(value) =>
                            void saveProfile({
                              professional: current.map((y) =>
                                y.id === x.id ? { ...y, value } : y,
                              ),
                            })
                          }
                          onRemove={() =>
                            void saveProfile({ professional: current.filter((y) => y.id !== x.id) })
                          }
                        />
                      ))}
                  </ul>
                </div>
              ))}
          </div>
        )}
      </section>
    </>
  );
}

/** What the import is for, next to the decision, not after it. */
function Uses() {
  return (
    <aside aria-labelledby="uses-title" className="min-w-0">
      <h2 id="uses-title" className="flex items-center gap-2 text-body">
        <ShieldCheck size={16} className="text-accent" aria-hidden="true" /> How Grid uses it
      </h2>
      <ul className="mt-3 flex flex-col gap-2.5 text-ui text-muted">
        <li>
          <span className="font-semibold text-fg">Common ground and practice.</span> Grid compares
          it with the backgrounds you keep for people, to find what you share for your plans and
          asks, and uses your roles in practice.
        </li>
        <li>
          <span className="font-semibold text-fg">Never a judgement.</span> A skill you haven’t
          listed isn’t a gap. A connection isn’t a relationship.
        </li>
        <li>
          <span className="font-semibold text-fg">Yours to change.</span> Edit or remove any item.
          Nothing goes back to LinkedIn.
        </li>
      </ul>
    </aside>
  );
}

function ImportedRow({
  item,
  onSave,
  onRemove,
}: {
  item: ProfessionalItem;
  onSave: (v: string) => void;
  onRemove: () => void;
}) {
  const [value, setValue] = useState(item.value);
  return (
    <li className="flex items-center gap-3">
      <input
        className="field h-9 flex-1 px-3 py-1 text-ui"
        value={value}
        maxLength={300}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => value.trim() && value !== item.value && onSave(value.trim())}
        aria-label={`Edit ${item.value}`}
      />
      <span className="hidden shrink-0 text-caption text-muted sm:block" title={item.sourceDetail}>
        {SOURCE_LABEL[item.source]}
      </span>
      <button
        type="button"
        aria-label={`Remove ${item.value}`}
        onClick={onRemove}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"
      >
        <X size={15} aria-hidden="true" />
      </button>
    </li>
  );
}
