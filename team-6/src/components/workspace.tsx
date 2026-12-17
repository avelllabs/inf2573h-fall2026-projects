'use client';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  type ReactNode,
} from 'react';
import { emptyWorkspace, demoWorkspace, WEEK_CHAT_IDS } from '@/lib/seed';
import { nameFromEmail } from '@/lib/utils';
import { DEMO_ACCOUNT, DEMO_NAME, keys, readJson, writeJson } from '@/lib/storage';
import { commandSchema, type Command } from '@/lib/commands';
import type { Workspace, Chat, PersonMemory, ActionItem, ChatScore, Debrief } from '@/lib/types';
type Bundle = {
  chat: Chat;
  memory?: PersonMemory;
  actions?: ActionItem[];
  score?: ChatScore;
  mode: string;
  truncated: boolean;
};
type Draft = { draft: Debrief; mode: string; truncated: boolean };
type Context = {
  state: Workspace;
  demo: boolean;
  ready: boolean;
  error: string;
  command: (c: Command) => Promise<void>;
  generate: (input: Record<string, unknown>) => Promise<Bundle>;
  /** Grid's draft of a debrief, for review. Nothing is saved. */
  draftDebrief: (input: Record<string, unknown>) => Promise<Draft>;
  reload: () => Promise<void>;
  loadSample: () => void;
};
const Store = createContext<Context | null>(null);
export async function jsonRequest(url: string, body?: unknown) {
  const send = () =>
    fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  let response: Response;
  try {
    response = await send();
  } catch {
    // The request never reached the server (a dropped connection or a restart): try once more,
    // then say so in plain words instead of the browser's "Failed to fetch".
    await new Promise((r) => setTimeout(r, 1200));
    try {
      response = await send();
    } catch {
      throw new Error('Couldn’t reach Grid. Check your connection and try again.');
    }
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Something went wrong. Please try again.');
  return result;
}
function apply(s: Workspace, c: Command): Workspace {
  const n = structuredClone(s);
  switch (c.action) {
    case 'profile':
      n.profile = { ...n.profile, ...c.payload };
      break;
    case 'person': {
      const old = n.people.findIndex((p) => p.id === c.payload.id);
      if (old < 0)
        n.people.push({
          ...c.payload,
          user_id: n.profile.id,
          created_at: new Date().toISOString(),
        });
      else n.people[old] = { ...n.people[old], ...c.payload };
      break;
    }
    case 'deletePerson': {
      const ids = n.chats.filter((t) => t.person_id === c.payload.id).map((t) => t.id);
      n.people = n.people.filter((p) => p.id !== c.payload.id);
      n.chats = n.chats.filter((t) => t.person_id !== c.payload.id);
      n.person_memory = n.person_memory.filter((m) => m.person_id !== c.payload.id);
      n.action_items = n.action_items.filter((a) => a.person_id !== c.payload.id);
      n.chat_scores = n.chat_scores.filter((t) => !ids.includes(t.chat_id));
      n.moments = (n.moments || [])
        .map((m) => ({ ...m, person_ids: m.person_ids.filter((p) => p !== c.payload.id) }))
        .filter((m) => m.person_ids.length > 0);
      break;
    }
    case 'moment': {
      const list = n.moments || (n.moments = []);
      const i = list.findIndex((m) => m.id === c.payload.id);
      if (i < 0)
        list.push({ ...c.payload, user_id: n.profile.id, created_at: new Date().toISOString() });
      else list[i] = { ...list[i], ...c.payload };
      break;
    }
    case 'deleteMoment':
      n.moments = (n.moments || []).filter((m) => m.id !== c.payload.id);
      break;
    case 'merge': {
      n.chats.forEach((t) => {
        if (t.person_id === c.payload.source) t.person_id = c.payload.target;
      });
      n.action_items.forEach((t) => {
        if (t.person_id === c.payload.source) t.person_id = c.payload.target;
      });
      const src = n.person_memory.find((m) => m.person_id === c.payload.source),
        dest = n.person_memory.find((m) => m.person_id === c.payload.target);
      if (src) {
        if (dest) {
          if (!dest.edited) dest.summary = [dest.summary, src.summary].join(' ');
          dest.open_loops = Array.from(new Set([...dest.open_loops, ...src.open_loops]));
        } else n.person_memory.push({ ...src, person_id: c.payload.target });
      }
      const source = n.people.find((p) => p.id === c.payload.source),
        target = n.people.find((p) => p.id === c.payload.target);
      if (source && target) {
        target.notes = [target.notes, source.notes].filter(Boolean).join('\n');
        target.interests = Array.from(
          new Set([...(target.interests || []), ...(source.interests || [])]),
        );
      }
      (n.moments || []).forEach((m) => {
        m.person_ids = Array.from(
          new Set(m.person_ids.map((p) => (p === c.payload.source ? c.payload.target : p))),
        );
      });
      n.people = n.people.filter((p) => p.id !== c.payload.source);
      n.person_memory = n.person_memory.filter((m) => m.person_id !== c.payload.source);
      break;
    }
    case 'memory': {
      const m = n.person_memory.find((m) => m.person_id === c.payload.person_id);
      if (m) {
        m.summary = c.payload.summary;
        m.edited = true;
      } else
        n.person_memory.push({
          ...c.payload,
          user_id: n.profile.id,
          open_loops: [],
          edited: true,
          updated_at: new Date().toISOString(),
        });
      break;
    }
    case 'action': {
      const a = n.action_items.find((a) => a.id === c.payload.id);
      if (a) {
        a.done = c.payload.done;
        a.completed_at = c.payload.done ? new Date().toISOString() : null;
        if (c.payload.due_at !== undefined) a.due_at = c.payload.due_at;
      }
      break;
    }
    case 'chat': {
      const t = n.chats.find((t) => t.id === c.payload.id);
      if (t) Object.assign(t, c.payload);
      break;
    }
    case 'practice': {
      const list = n.practice_sessions || (n.practice_sessions = []);
      const i = list.findIndex((p) => p.id === c.payload.id);
      if (i < 0)
        list.push({ ...c.payload, user_id: n.profile.id, created_at: new Date().toISOString() });
      else list[i] = { ...list[i], ...c.payload };
      break;
    }
    case 'deletePractice':
      n.practice_sessions = (n.practice_sessions || []).filter((p) => p.id !== c.payload.id);
      break;
    case 'dismiss': {
      const d = { ...(n.profile.dismissed || {}) };
      if (c.payload.until === null) delete d[c.payload.id];
      else d[c.payload.id] = c.payload.until;
      n.profile.dismissed = d;
      break;
    }
    case 'learning':
      n.profile.learning = c.payload;
      break;
  }
  return n;
}
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Workspace>(emptyWorkspace(''));
  const [demo, setDemo] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const reload = useCallback(async () => {
    try {
      const data = await jsonRequest('/api/workspace');
      setError('');
      if (data.demo) {
        setDemo(true);
        let next = emptyWorkspace(data.id);
        try {
          const saved = readJson<Workspace>(keys.workspace(data.id));
          const account = localStorage.getItem(keys.account) || '';
          const isDemo = account === DEMO_ACCOUNT;
          const name = isDemo ? DEMO_NAME : nameFromEmail(account);
          if (saved) {
            next = saved;
            // A sample workspace seeded before practice and learning existed: top it up so the
            // demo never shows empty states, without touching anything the person has changed.
            const fresh =
              saved.subscription?.status === 'demo'
                ? demoWorkspace(data.id, saved.profile.name || name || undefined, {
                    fullWeek: true,
                  })
                : null;
            // Chats added to the sample week later.
            const missingChats = fresh
              ? fresh.chats.filter(
                  (c) => WEEK_CHAT_IDS.includes(c.id) && !saved.chats.some((x) => x.id === c.id),
                )
              : [];
            const missingMoments = fresh
              ? fresh.moments!.filter((m) => !(saved.moments || []).some((x) => x.id === m.id))
              : [];
            // Seed moments whose kind changed in a later seed (e.g. an intro that became an event).
            // Seed moments whose date moved in a later seed (so the map shows a spread of
            // months). Only untouched ones: same title, more than 25 days apart.
            const moved = (m: { title: string; happened_at: string }, f?: typeof m) =>
              !!f &&
              f.title === m.title &&
              Math.abs(new Date(f.happened_at).getTime() - new Date(m.happened_at).getTime()) >
                25 * 86400000;
            const changedKind = fresh
              ? (saved.moments || []).some((m) => {
                  const f = fresh.moments!.find((x) => x.id === m.id);
                  return f && (f.kind !== m.kind || moved(m, f));
                })
              : false;
            if (
              fresh &&
              (!saved.practice_sessions?.length ||
                missingMoments.length ||
                changedKind ||
                missingChats.length)
            ) {
              next = {
                ...saved,
                chats: [...saved.chats, ...missingChats],
                moments: [
                  ...(saved.moments || []).map((m) => {
                    const f = fresh.moments!.find((x) => x.id === m.id);
                    return f && (f.kind !== m.kind || moved(m, f)) ? f : m;
                  }),
                  ...missingMoments,
                ],
                practice_sessions: saved.practice_sessions?.length
                  ? saved.practice_sessions
                  : fresh.practice_sessions,
                chat_scores: [
                  ...saved.chat_scores.filter(
                    (c) => !fresh.chat_scores.some((f) => f.chat_id === c.chat_id),
                  ),
                  ...fresh.chat_scores.filter((f) => saved.chats.some((c) => c.id === f.chat_id)),
                ],
                profile: {
                  ...saved.profile,
                  learning: saved.profile.learning || fresh.profile.learning,
                },
              };
              writeJson(keys.workspace(data.id), next);
            }
          } else if (localStorage.getItem(keys.sample) === 'yes') {
            next = demoWorkspace(data.id, name || undefined, { fullWeek: true });
            // Save before clearing the flag so a concurrent reload (dev StrictMode) finds it.
            writeJson(keys.workspace(data.id), next);
            localStorage.removeItem(keys.sample);
          } else next.profile.name = name;
          // The demo is always Alex on Pro, whatever an earlier visit in this browser changed.
          if (isDemo)
            next = {
              ...next,
              profile: { ...next.profile, name: DEMO_NAME },
              subscription: { ...next.subscription, plan: 'pro', status: 'demo' },
            };
        } catch {
          setError('Browser storage is unavailable. Keep this tab open and export your work.');
        }
        setState(next);
      } else setState(data.workspace);
      setReady(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Workspace unavailable');
    }
  }, []);
  useEffect(() => {
    queueMicrotask(() => void reload());
  }, [reload]);
  // Persist a beat after the last change, so a burst of edits costs one serialisation.
  useEffect(() => {
    if (!demo || !ready) return;
    const save = () => {
      if (!writeJson(keys.workspace(state.profile.id), state))
        setError('Your browser could not save locally. Export your data before closing this tab.');
    };
    const t = setTimeout(save, 250);
    window.addEventListener('pagehide', save);
    return () => {
      clearTimeout(t);
      window.removeEventListener('pagehide', save);
    };
  }, [state, demo, ready]);
  // Optimistic: the change shows immediately and rolls back if the server refuses it.
  async function command(c: Command) {
    commandSchema.parse(c);
    const before = stateRef.current;
    stateRef.current = apply(before, c);
    setState(stateRef.current);
    try {
      const data = await jsonRequest('/api/workspace', c);
      if (data.workspace) {
        stateRef.current = data.workspace;
        setState(stateRef.current);
      }
    } catch (e) {
      stateRef.current = before;
      setState(before);
      throw e;
    }
  }
  async function generate(input: Record<string, unknown>) {
    const b: Bundle = await jsonRequest('/api/ai', {
      ...input,
      ...(demo ? { demoState: stateRef.current } : {}),
    });
    setState((s) => ({
      ...s,
      chat_usage: s.chats.some((c) => c.id === b.chat.id)
        ? s.chat_usage
        : [
            ...(s.chat_usage || []),
            { chat_id: b.chat.id, user_id: s.profile.id, created_at: b.chat.created_at },
          ],
      chats: [b.chat, ...s.chats.filter((c) => c.id !== b.chat.id)],
      person_memory: b.memory
        ? [b.memory, ...s.person_memory.filter((m) => m.person_id !== b.memory!.person_id)]
        : s.person_memory,
      action_items: b.actions ? [...s.action_items, ...b.actions] : s.action_items,
      chat_scores: b.score
        ? [b.score, ...s.chat_scores.filter((t) => t.chat_id !== b.score!.chat_id)]
        : s.chat_scores,
    }));
    return b;
  }
  async function draftDebrief(input: Record<string, unknown>): Promise<Draft> {
    return jsonRequest('/api/ai', {
      ...input,
      kind: 'debrief',
      preview: true,
      ...(demo ? { demoState: stateRef.current } : {}),
    });
  }
  return (
    <Store.Provider
      value={{
        state,
        demo,
        ready,
        error,
        command,
        generate,
        draftDebrief,
        reload,
        loadSample: () =>
          setState(
            demoWorkspace(state.profile.id, state.profile.name || undefined, { fullWeek: true }),
          ),
      }}
    >
      {children}
    </Store.Provider>
  );
}
export function useWorkspace() {
  const value = useContext(Store);
  if (!value) throw new Error('Workspace provider missing');
  return value;
}
