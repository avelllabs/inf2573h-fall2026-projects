'use client';
/*
 * Connect LinkedIn: the first step of the walk-through. Grid offers to bring in people from your
 * LinkedIn connections through its LinkedIn connector (MCP), read-only. You pick who to add; nothing
 * is posted or sent, and only names, headlines and profile links are kept.
 *
 * The connector is a real MCP server (/api/mcp/linkedin); this dialog is its MCP client. LinkedIn
 * only shares connections with approved partners, so the connector reads what you own: your
 * LinkedIn sign-in, and the Connections.csv from your LinkedIn data export, which it keeps for you.
 * The sample workspace gets sample connections.
 */
import { useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, FileUp, Link2, Loader2, ShieldCheck, X } from 'lucide-react';
import { Button } from './ui/button';
import { useWorkspace } from './workspace';
import { cn, EASE_OUT } from '@/lib/utils';
import { fromExport } from '@/lib/professional';
import { connectMcp, type McpSession } from '@/lib/mcp/client';
import type { Connection, LinkedInIdentity } from '@/lib/mcp/linkedin';

type Contact = { name: string; role: string; company: string; url?: string };
const toContact = (c: Connection): Contact => ({
  name: c.name,
  role: c.position,
  company: c.company,
  url: c.url || undefined,
});

type Stage = 'ask' | 'connecting' | 'empty' | 'pick' | 'saving';

export function LinkedInConnect({
  onClose,
  onManual,
}: {
  /** Closed after importing (people now exist) or dismissed. */
  onClose: (imported: number) => void;
  /** "Add by hand instead": go on to the normal add-person form. */
  onManual: () => void;
}) {
  const reduce = useReducedMotion();
  const { command } = useWorkspace();
  const [stage, setStage] = useState<Stage>('ask');
  const [picked, setPicked] = useState<Set<number>>(new Set([0, 1, 2]));
  const [error, setError] = useState('');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [me, setMe] = useState<LinkedInIdentity | null>(null);
  const session = useRef<McpSession | null>(null);
  const mcp = async () => (session.current ??= await connectMcp('/api/mcp/linkedin'));
  const showList = async (from: 'connector' | 'file') => {
    const out = await (
      await mcp()
    ).call<{ total: number; connections: Connection[] }>('list_connections', { limit: 500 });
    if (!out.connections.length) return false;
    setContacts(out.connections.map(toContact));
    setPicked(new Set([0, 1, 2].filter((i) => i < out.connections.length)));
    setSource(from);
    setStage('pick');
    return true;
  };
  const [source, setSource] = useState<'connector' | 'file'>('connector');
  const fileRef = useRef<HTMLInputElement>(null);
  // A LinkedIn data export: Connections.csv (other files in the export are ignored here).
  const onFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setError('');
    const files = await Promise.all(
      [...list].map(async (f) => ({ name: f.name, text: await f.text() })),
    );
    const found = fromExport(files).connections;
    if (!found.length) {
      setError('No connections found. Choose Connections.csv from your LinkedIn data export.');
      return;
    }
    setStage('connecting');
    try {
      // Saved through the connector, so it's there next time (and for Claude, with a Grid token).
      await (
        await mcp()
      ).call('import_connections', {
        connections: found.map((c) => ({
          name: c.name,
          position: c.position || '',
          company: c.company || '',
        })),
      });
      await showList('file');
    } catch {
      // The sample workspace is read-only: show the file's rows without saving them.
      setContacts(found.map((c) => ({ name: c.name, role: c.position, company: c.company })));
      setPicked(new Set(found.slice(0, 3).map((_, i) => i)));
      setSource('file');
      setStage('pick');
    }
  };

  const connect = async () => {
    setStage('connecting');
    setError('');
    try {
      const s = await mcp();
      setMe(await s.call<LinkedInIdentity>('get_profile'));
      if (!(await showList('connector'))) setStage('empty');
    } catch (e) {
      setError((e as Error).message || 'Could not reach the LinkedIn connector.');
      setStage('ask');
    }
  };
  const toggle = (i: number) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
  const save = async () => {
    setStage('saving');
    setError('');
    try {
      for (const i of [...picked].sort()) {
        const c = contacts[i];
        await command({
          action: 'person',
          payload: {
            id: crypto.randomUUID(),
            name: c.name,
            role: c.role,
            company: c.company,
            met: 'LinkedIn connection',
            notes: '',
            interests: [],
            looking_for: '',
            can_help_with: '',
            rhythm_days: null,
            ...(c.url ? { linkedin_url: c.url } : {}),
          },
        });
      }
      onClose(picked.size);
    } catch (e) {
      setError((e as Error).message);
      setStage('pick');
    }
  };

  return (
    <motion.div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-[rgb(7_26_49/0.4)] p-4 backdrop-blur-[2px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="li-title"
        className="card w-full max-w-[520px] p-6"
        initial={reduce ? false : { opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: EASE_OUT }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#0a66c2] text-title font-bold text-white">
              in
            </span>
            <span className="flex h-6 items-center text-faint">
              <Link2 size={16} />
            </span>
            <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-accent text-accent-fg">
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="8" />
                <path d="M12 8v8M8 12h8" strokeLinecap="round" />
              </svg>
            </span>
          </div>
          <button
            type="button"
            onClick={() => onClose(0)}
            aria-label="Close"
            className="-mr-1.5 -mt-1 rounded-full p-1.5 text-faint hover:bg-surface-2 hover:text-fg"
          >
            <X size={18} />
          </button>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {stage === 'ask' && (
            <motion.div
              key="ask"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <h2 id="li-title" className="mt-5 text-section">
                Bring in your LinkedIn connections?
              </h2>
              <p className="mt-2 text-body text-muted">
                Grid can connect to LinkedIn through its connector (MCP) and show your connections.
                You choose who to add. Nothing is posted, sent or shared.
              </p>
              <ul className="mt-5 flex flex-col gap-2.5 text-ui">
                {[
                  'Read-only: names, headlines and profile links',
                  'Only the people you pick are saved',
                  'Disconnect any time in Settings',
                ].map((t) => (
                  <li key={t} className="flex items-center gap-2.5">
                    <ShieldCheck size={16} className="shrink-0 text-success" /> {t}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="mt-5 flex w-full items-center gap-3 rounded-xl border border-dashed border-line-strong px-4 py-3 text-left transition-colors hover:border-accent hover:bg-accent-soft/50"
              >
                <FileUp size={18} className="shrink-0 text-accent" />
                <span className="min-w-0">
                  <span className="block text-ui font-semibold">
                    Or upload your LinkedIn export
                  </span>
                  <span className="block text-small text-muted">
                    Connections.csv from LinkedIn’s Get a copy of your data
                  </span>
                </span>
              </button>
              {error && (
                <p
                  className="mt-3 rounded-field bg-danger-soft px-4 py-3 text-ui text-danger"
                  role="alert"
                >
                  {error}
                </p>
              )}
              <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
                <Button variant="ghost" onClick={onManual}>
                  Add by hand instead
                </Button>
                <Button size="lg" onClick={() => void connect()}>
                  Connect LinkedIn
                </Button>
              </div>
            </motion.div>
          )}

          {stage === 'connecting' && (
            <motion.div
              key="connecting"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center py-10 text-center"
              aria-live="polite"
            >
              <Loader2 size={28} className="animate-spin text-accent" />
              <p className="mt-4 text-body font-semibold">Connecting to LinkedIn…</p>
              <p className="mt-1 text-ui text-muted">
                Grid’s LinkedIn connector (MCP): reading your profile and connections
              </p>
            </motion.div>
          )}

          {stage === 'empty' && (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <h2 id="li-title" className="mt-5 text-section">
                {me?.connected ? `Connected as ${me.name ?? 'you'}` : 'Connector ready'}
              </h2>
              <p className="mt-2 text-body text-muted">
                {me?.connected
                  ? 'Your LinkedIn sign-in is linked. '
                  : `You signed in with ${me?.signed_in_with ?? 'email'}, so there’s no LinkedIn profile to read. `}
                LinkedIn only shares your connections through your data export. Upload
                Connections.csv once and Grid’s connector keeps it for you.
              </p>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="mt-5 flex w-full items-center gap-3 rounded-xl border border-dashed border-line-strong px-4 py-3 text-left transition-colors hover:border-accent hover:bg-accent-soft/50"
              >
                <FileUp size={18} className="shrink-0 text-accent" />
                <span className="min-w-0">
                  <span className="block text-ui font-semibold">Upload Connections.csv</span>
                  <span className="block text-small text-muted">
                    LinkedIn › Settings › Data privacy › Get a copy of your data › Connections
                  </span>
                </span>
              </button>
              {error && (
                <p
                  className="mt-3 rounded-field bg-danger-soft px-4 py-3 text-ui text-danger"
                  role="alert"
                >
                  {error}
                </p>
              )}
              <div className="mt-7 flex justify-start">
                <Button variant="ghost" onClick={onManual}>
                  Add by hand instead
                </Button>
              </div>
            </motion.div>
          )}

          {(stage === 'pick' || stage === 'saving') && (
            <motion.div
              key="pick"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <h2 id="li-title" className="mt-5 text-section">
                Who do you talk to about work?
              </h2>
              <p className="mt-1.5 text-ui text-muted">
                {me?.connected ? `Connected as ${me.name ?? 'you'}. ` : ''}
                {contacts.length} connections
                {source === 'file' ? ' from your LinkedIn export' : ' through the connector'}. Pick
                a few to start; three is plenty.
              </p>
              <ul className="mt-4 flex max-h-[300px] flex-col gap-1.5 overflow-y-auto">
                {contacts.map((c, i) => {
                  const on = picked.has(i);
                  return (
                    <li key={`${c.name}-${i}`}>
                      <button
                        type="button"
                        onClick={() => toggle(i)}
                        aria-pressed={on}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors',
                          on ? 'border-accent/40 bg-accent-soft' : 'border-line hover:bg-surface-2',
                        )}
                      >
                        <span
                          className={cn(
                            'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border',
                            on ? 'border-accent bg-accent text-accent-fg' : 'border-line-strong',
                          )}
                        >
                          {on && <Check size={13} strokeWidth={3} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-ui font-semibold">{c.name}</span>
                          <span className="block truncate text-small text-muted">
                            {[c.role, c.company].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {error && (
                <p
                  className="mt-3 rounded-field bg-danger-soft px-4 py-3 text-ui text-danger"
                  role="alert"
                >
                  {error}
                </p>
              )}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <Button variant="ghost" onClick={onManual} disabled={stage === 'saving'}>
                  Add by hand instead
                </Button>
                <Button
                  size="lg"
                  onClick={() => void save()}
                  disabled={!picked.size || stage === 'saving'}
                >
                  {stage === 'saving' ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Check size={16} />
                  )}
                  Add {picked.size} {picked.size === 1 ? 'person' : 'people'}
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          multiple
          className="sr-only"
          onChange={(e) => {
            void onFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </motion.div>
    </motion.div>
  );
}
