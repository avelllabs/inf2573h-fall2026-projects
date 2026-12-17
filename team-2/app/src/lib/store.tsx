"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Account, BloomData, Idea, Material, Profile, Settings, Step, StepSource, SuggestedBy } from "./types";
import { normalizeHome, type HomeModule } from "./home";
import { clampName, DEFAULT_SETTINGS, EMPTY_GARDEN as EMPTY, PETAL_COLORS as COLORS, titleFrom } from "./garden-model";
import { pickFlower } from "./flower-kinds";
import { dayKey, formatWhen } from "./dates";
import { deleteCloudFiles, deleteFile, putFile, putDemoFile, resetDemoFiles, setFileOwner } from "./files";
import { getSupabase, cloudConfigured } from "./supabase";
import { authIdentity, type AuthIdentity } from "./auth-identity";
import { readGarden, writeGarden, type GardenDocument } from "./cloud";
import { SaveQueue } from "./cloud-save";
import { watchSystemMode } from "./look";
import { observeStudyTask } from "./study-survey-client";
import { captureTaskEvent } from "./task-analytics";
import { TaskEventQueue, type InputMethod } from "./task-events";
import { DEMO_PHOTO, sampleData } from "./sample";
import { playSound, type SoundName } from "./sound";
import { NOTIFICATIONS_ALLOWED, isNativeApp, signInWithGoogleNative, startNativeBridge, syncNativeReminders } from "./native";
import { byOrder, morningDigestFor, todaysSteps } from "./today";

export { byOrder, clampName, titleFrom, todaysSteps };

// Google accounts open cloud gardens; the demo is the only local entry.
const SESSION_KEY = "bloom:v1:session";
const DEMO_SESSION_KEY = "bloom:v2:demo-active";
const DEMO_PROFILE: Profile = { id: "demo", name: "Demo" };


// What a note is about: changes its little drawing and the line above the title
export type ToastKind = "morning" | "reminder" | "watered" | "info";
export type Toast = { id: string; kind: ToastKind; title: string; body?: string; href?: string };

type NewIdea = { inputMethod?: InputMethod; note: string; title?: string; step?: { text: string; source: StepSource; remindAt?: string | null; suggestedBy?: SuggestedBy | null } | null };

type Ctx = {
  authReady: boolean;
  authUser: AuthIdentity | null;
  ready: boolean;
  profile: Profile | null;
  data: BloomData;
  draft: string;
  toasts: Toast[];
  setDraft: (s: string) => void;
  startDemo: () => Promise<void>;
  signOut: () => Promise<boolean>;
  signInWithGoogle: () => Promise<void>;
  cloudConfigured: boolean;
  cloudError: string;
  saving: boolean;
  retrySave: () => void;
  plantIdea: (input: NewIdea) => Idea;
  updateIdea: (id: string, patch: Partial<Idea>) => void;
  bloomIdea: (id: string, note?: string) => void;
  addStep: (ideaId: string, text: string, source: StepSource, remindAt?: string | null, suggestedBy?: SuggestedBy | null) => void;
  updateStep: (id: string, patch: Partial<Step>) => void;
  toggleStep: (id: string) => void;
  deleteStep: (id: string) => void;
  reorderSteps: (ids: string[]) => void;
  addMaterial: (file: File, ideaId?: string | null) => Promise<Material>;
  addNote: (text: string, ideaId?: string | null) => Material;
  addVoiceMemo: (blob: Blob, transcript: string, duration: number, ideaId?: string | null) => Promise<Material>;
  removeMaterial: (id: string) => Promise<void>;
  updateMaterial: (id: string, patch: Partial<Material>) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  updateAccount: (patch: Partial<Account> & { name?: string }) => void;
  updateHome: (change: (list: HomeModule[]) => HomeModule[]) => void;
  loadSample: () => Promise<void>;
  resetGarden: () => void;
  notify: (title: string, body?: string, href?: string, kind?: ToastKind) => void;
  dismissToast: (id: string) => void;
  playEffect: (name: SoundName) => void;
  morningDigest: () => { title: string; body: string };
};

function recordReminder(queue: TaskEventQueue, step: Step) {
  queue.add("reminder_saved", { idea_id: step.ideaId, step_id: step.id },
    (saved) => saved.steps.some((item) => item.id === step.id && item.remindAt === step.remindAt));
}

function recordNewStep(queue: TaskEventQueue, step: Step) {
  queue.add("step_created", (saved) => {
    const confirmed = saved.steps.find((item) => item.id === step.id)!;
    return { idea_id: step.ideaId, step_id: step.id, step_source: confirmed.source, has_reminder: !!confirmed.remindAt };
  },
    (saved) => saved.steps.some((item) => item.id === step.id));
  if (step.remindAt) recordReminder(queue, step);
}

const BloomContext = createContext<Ctx | null>(null);

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now() + Math.random()));
function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the garden still works for this visit
  }
}

// Length of an audio or video file in seconds, read from its metadata (undefined if the browser can't tell)
function mediaDuration(blob: Blob): Promise<number | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement(blob.type.startsWith("video/") ? "video" : "audio");
    a.preload = "metadata";
    a.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(a.duration) ? Math.round(a.duration) : undefined);
    };
    a.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(undefined);
    };
    a.src = url;
  });
}

// A short name for a text note: its first line, cut at a word boundary
export function noteName(text: string): string {
  const first = text.trim().split("\n")[0].replace(/\s+/g, " ");
  if (first.length <= 44) return first || "Note";
  const cut = first.slice(0, 44);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 20 ? cut.lastIndexOf(" ") : 44).trimEnd()}…`;
}

// A suggested step remembers whether the AI or the rules wrote it; the person's own steps don't need to
const suggested = (source: StepSource, by?: SuggestedBy | null) => (source === "bloom" && by ? { suggestedBy: by } : {});

export function BloomProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<AuthIdentity | null>(null);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [data, setData] = useState<BloomData>(EMPTY);
  const [draft, setDraft] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const loadedFor = useRef<string | null>(null);
  const dataRef = useRef(data);
  const taskEvents = useRef(new TaskEventQueue());

  const [cloudError, setCloudError] = useState("");
  const [saving, setSaving] = useState(false);
  const cloudQueue = useRef<SaveQueue<GardenDocument> | null>(null);
  const lastSnapshot = useRef<string | null>(null);
  const demoRun = useRef(0);
  const cancelDemo = useCallback(() => { demoRun.current++; }, []);

  const startDemo = useCallback(async () => {
    const run = ++demoRun.current;
    taskEvents.current = new TaskEventQueue();
    setReady(false);
    setFileOwner(null);
    resetDemoFiles();
    loadedFor.current = null;
    setProfile(null);
    setData(EMPTY);
    setDraft("");
    setToasts([]);
    setCloudError("");
    const sample = sampleData();
    let photo: Blob | null = null;
    try {
      const response = await fetch(DEMO_PHOTO.url, { signal: AbortSignal.timeout(5000) });
      if (response.ok) photo = await response.blob();
    } catch { /* The demo can still open without its sample photo. */ }
    if (demoRun.current !== run) return;
    if (photo) putDemoFile(DEMO_PHOTO.id, photo);
    else sample.materials = [];
    try {
      sessionStorage.setItem(DEMO_SESSION_KEY, "active");
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem("bloom:v1:tutorial:demo");
    } catch {}
    loadedFor.current = "demo";
    setData({ ...EMPTY, ...sample, settings: { ...DEFAULT_SETTINGS }, account: { joinedAt: new Date().toISOString() } });
    setProfile(DEMO_PROFILE);
    setReady(true);
  }, []);

  // Never initialize a cloud garden from a name-based garden or an unverified cache.
  useEffect(() => {
    let alive = true;
    let generation = 0;
    let authVersion = 0;
    let activeUser: string | null | undefined;
    const client = getSupabase();
    const open = async (user: { id: string; email?: string; created_at: string; user_metadata: Record<string, unknown> } | null) => {
      const identity = user ? authIdentity(user) : null;
      setAuthUser((previous) => previous?.id === identity?.id && previous?.email === identity?.email && previous?.name === identity?.name ? previous : identity);
      setAuthReady(true);
      const id = user?.id ?? null;
      if (activeUser === id) return;
      activeUser = id;
      const request = ++generation;
      const events = new TaskEventQueue();
      taskEvents.current = events;
      demoRun.current++;
      resetDemoFiles();
      const current = () => alive && request === generation;
      cloudQueue.current?.stop();
      cloudQueue.current = null;
      loadedFor.current = null;
      setFileOwner(null);
      setReady(false);
      setProfile(null);
      setData(EMPTY);
      setDraft("");
      setToasts([]);
      setCloudError("");
      setSaving(false);
      try {
        if (user) {
          const { document, revision } = await readGarden(user.id);
          if (!current()) return;
          const name = document?.name || String(user.user_metadata.full_name || user.user_metadata.name || "Your garden");
          const garden = document?.data ?? { ...EMPTY, account: { email: user.email, joinedAt: user.created_at } };
          // A local recovery copy is retained on failed writes; it is never silently merged over cloud data.
          let savedFiles = new Set((document?.data.materials ?? []).filter((m) => m.kind !== "note").map((m) => m.id));
          cloudQueue.current = new SaveQueue(revision, async (snapshot, expectedRevision) => {
            const next = await writeGarden(user.id, snapshot, expectedRevision);
            if (current()) events.confirm(snapshot.data, (event) => captureTaskEvent(event.name, event.properties, user.id));
            const nextFiles = new Set(snapshot.data.materials.filter((m) => m.kind !== "note").map((m) => m.id));
            const removed = [...savedFiles].filter((id) => !nextFiles.has(id));
            savedFiles = nextFiles;
            if (removed.length) {
              try { await deleteCloudFiles(user.id, removed); } catch {
                if (current()) setToasts((t) => [...t, { id: uid(), kind: "info", title: "Your garden was saved, but some removed files could not be deleted from storage.", body: "Please contact the testing team to finish removing those files." }]);
              }
            }
            return next;
          });
          lastSnapshot.current = document ? JSON.stringify({ name, data: garden }) : null;
          try { localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(DEMO_SESSION_KEY); } catch {}
          loadedFor.current = user.id;
          setFileOwner(user.id);
          setData(garden);
          setProfile({ id: user.id, name, cloud: true });
        } else {
          // Only a tab-scoped demo marker survives refresh; no demo content is restored.
          let demoActive = false;
          try {
            localStorage.removeItem(SESSION_KEY);
            demoActive = sessionStorage.getItem(DEMO_SESSION_KEY) === "active";
          } catch {}
          if (demoActive) await startDemo();
          if (!current()) return;

        }
        setReady(true);
      } catch {
        if (current()) setCloudError("Your cloud garden could not be opened. Check your connection and try again. No cloud data has been replaced.");
      }
    };
    // The callback returns immediately so Supabase can release its authentication lock.
    const subscription = client?.auth.onAuthStateChange((_event, session) => {
      const version = ++authVersion;
      setTimeout(() => { if (alive && version === authVersion) void open(session?.user ?? null); }, 0);
    }).data.subscription;
    if (client) {
      const initialVersion = authVersion;
      void client.auth.getSession().then(({ data: session, error }) => {
        if (!alive || authVersion !== initialVersion) return;
        if (error) { setCloudError("Google sign-in could not be completed. Please try again."); setReady(true); return; }
        void open(session.session?.user ?? null);
      }).catch(() => { if (alive && authVersion === initialVersion) { setCloudError("Sign-in could not be restored. Please reload and try again."); setReady(true); } });
    } else {
      void open(null);
    }
    if (isNativeApp()) startNativeBridge();
    else if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => { alive = false; cancelDemo(); subscription?.unsubscribe(); cloudQueue.current?.stop(); setFileOwner(null); resetDemoFiles(); };
  }, [startDemo, cancelDemo]);

  useEffect(() => watchSystemMode(), []);

  const trackSave = useCallback((queue: SaveQueue<GardenDocument>, operation: Promise<void>) => {
    setSaving(true);
    void operation.then(() => {
      if (cloudQueue.current === queue) { setCloudError(""); setSaving(false); }
    }).catch((error: unknown) => {
      if (cloudQueue.current === queue) {
        setSaving(false);
        setCloudError(error instanceof Error ? error.message : "Your changes have not reached the cloud. Please retry.");
      }
    });
  }, []);

  useEffect(() => {
    if (!ready || !profile || loadedFor.current !== profile.id) return;
    if (!profile.cloud) return;
    const queue = cloudQueue.current;
    if (!queue) return;
    const snapshot = { name: profile.name, data };
    const encoded = JSON.stringify(snapshot);
    if (encoded === lastSnapshot.current) return;
    lastSnapshot.current = encoded;
    writeJson(`bloom:v1:cloud-recovery:${profile.id}`, snapshot);
    trackSave(queue, queue.enqueue(snapshot));
  }, [data, profile, ready, trackSave]);

  useEffect(() => {
    if (ready && profile && !profile.cloud && loadedFor.current === profile.id) {
      taskEvents.current.confirm(data, (event) => captureTaskEvent(event.name, event.properties, profile.id));
    }
  }, [ready, profile, data]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!cloudQueue.current?.dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const retrySave = useCallback(() => {
    const queue = cloudQueue.current;
    if (queue) trackSave(queue, queue.flush());
    else window.location.reload();
  }, [trackSave]);

  const signInWithGoogle = useCallback(async () => {
    setCloudError("");
    const client = getSupabase();
    if (!client) { setCloudError("Google sign-in is not configured for this deployment yet. You can still try the demo garden."); return; }
    if (isNativeApp()) return signInWithGoogleNative(client);
    const { error } = await client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/` } });
    if (error) throw new Error("Google sign-in could not be started. Please try again.");
  }, []);

  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const notify = useCallback((title: string, body?: string, href?: string, kind: ToastKind = "info") => {
    const id = uid();
    setToasts((t) => [...t.slice(-2), { id, kind, title, body, href }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 9000);
    // In the iPhone app, reminders and the morning note are scheduled with iOS ahead of time
    // (syncNativeReminders), so toasts never add a second system notification.
    if (isNativeApp()) return;
    if (typeof Notification !== "undefined" && Notification.permission === "granted" && "serviceWorker" in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, { body, tag: id, icon: "/icon.svg", badge: "/icon.svg", data: { url: href ?? "/today" } }))
        .catch(() => {});
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await cloudQueue.current?.flush();
      if (profile?.cloud) {
        const result = await getSupabase()!.auth.signOut({ scope: "local" });
        if (result.error) throw result.error;
      }
    } catch {
      setCloudError("Sign-out was paused because saving or ending your session failed. Please retry before leaving.");
      return false;
    }
    try { localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(DEMO_SESSION_KEY); } catch {}
    demoRun.current++;
    resetDemoFiles();
    cloudQueue.current?.stop();
    cloudQueue.current = null;
    setFileOwner(null);
    loadedFor.current = null;
    taskEvents.current = new TaskEventQueue();
    setAuthUser(null);
    setAuthReady(true);
    setProfile(null);
    setData(EMPTY);
    setDraft("");
    setToasts([]);
    setCloudError("");
    return true;
  }, [profile]);

  const playEffect = useCallback((name: SoundName) => {
    if (!dataRef.current.settings.soundOff) playSound(name);
  }, []);

  const plantIdea = useCallback((input: NewIdea): Idea => {
    const now = new Date().toISOString();
    const idea: Idea = {
      id: uid(),
      title: input.title?.trim() ? clampName(input.title) : titleFrom(input.note),
      note: input.note.trim(),
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      status: "growing",
      createdAt: now,
      lastWateredAt: now,
      flower: pickFlower(dataRef.current.ideas),
    };
    const steps: Step[] = input.step?.text.trim()
      ? [{ id: uid(), ideaId: idea.id, text: input.step.text.trim(), source: input.step.source, createdAt: now, remindAt: input.step.remindAt ?? null, doneAt: null, notifiedAt: null, ...suggested(input.step.source, input.step.suggestedBy) }]
      : [];
    taskEvents.current.add("idea_created", (saved) => {
      const confirmedSteps = saved.steps.filter((item) => item.ideaId === idea.id);
      return { idea_id: idea.id, input_method: input.inputMethod ?? "text",
        has_first_step: confirmedSteps.length > 0, has_reminder: confirmedSteps.some((item) => !!item.remindAt) };
    }, (saved) => saved.ideas.some((item) => item.id === idea.id));
    for (const step of steps) recordNewStep(taskEvents.current, step);
    setData((d) => ({ ...d, ideas: [idea, ...d.ideas], steps: [...d.steps, ...steps] }));
    playEffect("plant");
    return idea;
  }, [playEffect]);

  const updateIdea = useCallback((id: string, patch: Partial<Idea>) => {
    const clean = patch.title !== undefined ? { ...patch, title: clampName(patch.title) } : patch;
    setData((d) => ({ ...d, ideas: d.ideas.map((i) => (i.id === id ? { ...i, ...clean } : i)) }));
  }, []);

  // Home page blocks: always changes the latest saved list, so quick toggles and moves don't overwrite each other
  const updateHome = useCallback((change: (list: HomeModule[]) => HomeModule[]) => {
    setData((d) => ({ ...d, settings: { ...d.settings, home: change(normalizeHome(d.settings.home)) } }));
  }, []);

  // Profile details (photo, email). A new name also updates the signed-in session.
  const updateAccount = useCallback((patch: Partial<Account> & { name?: string }) => {
    const { name, ...rest } = patch;
    if (Object.keys(rest).length) setData((d) => ({ ...d, account: { ...d.account, ...rest } }));
    if (name?.trim()) {
      setProfile((p) => {
        if (!p) return p;
        const next = { ...p, name: name.trim().slice(0, 40) };
        return next;
      });
    }
  }, []);

  const bloomIdea = useCallback((id: string, note?: string) => {
    const changed = dataRef.current.ideas.some((idea) => idea.id === id && idea.status !== "bloomed");
    const now = new Date().toISOString();
    if (changed && loadedFor.current) observeStudyTask("completion_started", { idea_id: id }, loadedFor.current);
    if (changed) taskEvents.current.add("idea_completed", { idea_id: id }, (saved) => saved.ideas.some((idea) => idea.id === id && idea.status === "bloomed" && idea.finishedAt === now));
    setData((d) => ({ ...d, ideas: d.ideas.map((i) => (i.id === id ? { ...i, status: "bloomed", finishedAt: now, lastWateredAt: now, finishNote: note?.trim() || null } : i)) }));
    if (changed) playEffect("bloom");
  }, [playEffect]);

  const addStep = useCallback((ideaId: string, text: string, source: StepSource, remindAt: string | null = null, suggestedBy: SuggestedBy | null = null) => {
    if (!text.trim()) return;
    const s: Step = { id: uid(), ideaId, text: text.trim(), source, createdAt: new Date().toISOString(), remindAt, doneAt: null, notifiedAt: null, ...suggested(source, suggestedBy) };
    recordNewStep(taskEvents.current, s);
    setData((d) => ({ ...d, steps: [...d.steps, s] }));
  }, []);

  const updateStep = useCallback((id: string, patch: Partial<Step>) => {
    const step = dataRef.current.steps.find((item) => item.id === id);
    if (step && patch.remindAt && patch.remindAt !== step.remindAt) recordReminder(taskEvents.current, { ...step, ...patch });
    setData((d) => ({ ...d, steps: d.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  }, []);

  // Finishing a step waters its idea
  const toggleStep = useCallback((id: string) => {
    const now = new Date().toISOString();
    const step = dataRef.current.steps.find((item) => item.id === id);
    if (step && !step.doneAt) taskEvents.current.add("step_completed", { idea_id: step.ideaId, step_id: id },
      (saved) => saved.steps.some((item) => item.id === id && item.doneAt === now));
    if (step && !step.doneAt) playEffect("water");
    setData((d) => {
      const step = d.steps.find((s) => s.id === id);
      if (!step) return d;
      const doneAt = step.doneAt ? null : now;
      return {
        ...d,
        steps: d.steps.map((s) => (s.id === id ? { ...s, doneAt } : s)),
        ideas: doneAt ? d.ideas.map((i) => (i.id === step.ideaId ? { ...i, lastWateredAt: now } : i)) : d.ideas,
      };
    });
  }, [playEffect]);

  const deleteStep = useCallback((id: string) => {
    setData((d) => ({ ...d, steps: d.steps.filter((s) => s.id !== id) }));
  }, []);

  // Gives the steps in `ids` the order they're listed in. The list reuses the order slots its steps already had,
  // so moving steps on Growing doesn't shuffle them on their idea's page, and the other way round.
  const reorderSteps = useCallback((ids: string[]) => {
    setData((d) => {
      const byId = new Map(d.steps.map((s) => [s.id, s]));
      let next = Math.max(-1, ...d.steps.map((s) => s.order ?? -1)) + 1;
      const slots = ids.map((id) => byId.get(id)?.order ?? next++).sort((a, b) => a - b);
      const order = new Map(ids.map((id, i) => [id, slots[i]]));
      return { ...d, steps: d.steps.map((s) => (order.has(s.id) ? { ...s, order: order.get(s.id) } : s)) };
    });
  }, []);

  const addMaterial = useCallback(async (file: File, ideaId: string | null = null) => {
    const owner = loadedFor.current;
    const duration = file.type.startsWith("audio/") || file.type.startsWith("video/") ? await mediaDuration(file) : undefined;
    const m: Material = { id: uid(), ideaId, name: file.name, type: file.type || "application/octet-stream", size: file.size, createdAt: new Date().toISOString(), kind: "file", duration };
    if (loadedFor.current !== owner) throw new Error("Your session changed. Please retry the upload.");
    await putFile(m.id, file);
    if (loadedFor.current !== owner) throw new Error("Your session changed during the upload.");
    setData((d) => ({ ...d, materials: [m, ...d.materials] }));
    return m;
  }, []);

  // A text-only note on the materials shelf; nothing goes into file storage
  const addNote = useCallback((text: string, ideaId: string | null = null) => {
    const clean = text.trim();
    const m: Material = { id: uid(), ideaId, name: noteName(clean), type: "text/plain", size: new Blob([clean]).size, createdAt: new Date().toISOString(), kind: "note", note: clean };
    setData((d) => ({ ...d, materials: [m, ...d.materials] }));
    return m;
  }, []);

  // A recorded voice memo: the audio goes into file storage, the transcript becomes its note
  const addVoiceMemo = useCallback(async (blob: Blob, transcript: string, duration: number, ideaId: string | null = null) => {
    const when = new Date().toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    const m: Material = { id: uid(), ideaId, name: `Voice memo · ${when}`, type: blob.type || "audio/webm", size: blob.size, createdAt: new Date().toISOString(), kind: "voice", note: transcript.trim(), duration: Math.round(duration) };
    const owner = loadedFor.current;
    await putFile(m.id, blob);
    if (loadedFor.current !== owner) throw new Error("Your session changed during the upload.");
    taskEvents.current.add("voice_memo_saved", { material_id: m.id, ...(ideaId ? { idea_id: ideaId } : {}) },
      (saved) => saved.materials.some((item) => item.id === m.id));
    setData((d) => ({ ...d, materials: [m, ...d.materials] }));
    return m;
  }, []);

  const removeMaterial = useCallback(async (id: string) => {
    const owner = loadedFor.current;
    // Cloud files are deleted only after the metadata save succeeds, including its revision check.
    if (!profile?.cloud) await deleteFile(id);
    if (loadedFor.current !== owner) return;
    setData((d) => ({ ...d, materials: d.materials.filter((m) => m.id !== id) }));
  }, [profile]);

  const updateMaterial = useCallback((id: string, patch: Partial<Material>) => {
    setData((d) => ({ ...d, materials: d.materials.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  }, []);

  // Adds the demo garden next to anything already planted, and puts the demo photo on the materials shelf
  const loadSample = useCallback(async () => {
    const owner = loadedFor.current;
    const s = sampleData();
    const demoIdeas = new Set(s.ideas.map((i) => i.id));
    // Loading the demo again starts it fresh: every step on a demo idea is replaced
    setData((d) => ({
      ...d,
      ideas: [...s.ideas, ...d.ideas.filter((i) => !demoIdeas.has(i.id))],
      steps: [...s.steps, ...d.steps.filter((x) => !demoIdeas.has(x.ideaId))],
    }));
    try {
      const res = await fetch(DEMO_PHOTO.url);
      if (!res.ok) return;
      const photo = await res.blob();
      if (loadedFor.current !== owner) return;
      await putFile(DEMO_PHOTO.id, photo);
      if (loadedFor.current !== owner) return;
      setData((d) => ({ ...d, materials: [...s.materials, ...d.materials.filter((m) => !s.materials.some((x) => x.id === m.id))] }));
    } catch {
      // The demo still works without the photo
    }
  }, []);

  const resetGarden = useCallback(() => {
    if (!profile?.cloud) dataRef.current.materials.forEach((m) => deleteFile(m.id).catch(() => {}));
    setData((d) => ({ ...EMPTY, settings: d.settings, account: d.account }));
  }, [profile]);

  const morningDigest = useCallback(() => morningDigestFor(data), [data]);

  // iPhone app: keep iOS's scheduled notifications in step with the garden. Only signed-in gardens
  // get system notifications; the demo's sample reminders stay in-app.
  const cloudGarden = ready && profile?.cloud ? data : null;
  useEffect(() => {
    if (!isNativeApp()) return;
    const timer = setTimeout(() => void syncNativeReminders(cloudGarden), 800);
    return () => clearTimeout(timer);
  }, [cloudGarden]);
  useEffect(() => {
    if (!isNativeApp()) return;
    const allowed = () => void syncNativeReminders(dataRef.current && profile?.cloud ? dataRef.current : null);
    window.addEventListener(NOTIFICATIONS_ALLOWED, allowed);
    return () => window.removeEventListener(NOTIFICATIONS_ALLOWED, allowed);
  }, [profile]);

  // Check reminders and the morning list while Bloom is open
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const morningDigestRef = useRef(morningDigest);
  useEffect(() => {
    morningDigestRef.current = morningDigest;
  }, [morningDigest]);

  useEffect(() => {
    if (!ready || !profile) return;
    const tick = () => {
      const now = new Date();
      const d = dataRef.current;
      const live = new Set(d.ideas.filter((i) => i.status === "growing").map((i) => i.id));
      const dueNow = d.steps.filter((s) => live.has(s.ideaId) && !s.doneAt && !s.notifiedAt && s.remindAt && new Date(s.remindAt) <= now);
      dueNow.forEach((s) => {
        const idea = d.ideas.find((i) => i.id === s.ideaId);
        notify(`Time to grow "${idea?.title ?? "your idea"}"`, `${s.text} · ${formatWhen(s.remindAt!)}`, `/garden/${s.ideaId}`, "reminder");
      });
      if (dueNow.length) {
        playEffect("nudge");
        const ids = new Set(dueNow.map((s) => s.id));
        setData((x) => ({ ...x, steps: x.steps.map((s) => (ids.has(s.id) ? { ...s, notifiedAt: now.toISOString() } : s)) }));
      }
      const { morningEnabled, morningTime, lastMorningShown } = d.settings;
      const [h, m] = morningTime.split(":").map(Number);
      const morning = new Date(now);
      morning.setHours(h, m, 0, 0);
      if (morningEnabled && now >= morning && now.getHours() < 12 && lastMorningShown !== dayKey(now)) {
        const digest = morningDigestRef.current();
        notify(digest.title, digest.body, "/today", "morning");
        setData((x) => ({ ...x, settings: { ...x.settings, lastMorningShown: dayKey(now) } }));
      }
    };
    const first = setTimeout(tick, 1500);
    const timer = setInterval(tick, 20000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [ready, profile, notify, playEffect]);

  const value = useMemo<Ctx>(
    () => ({ authReady, authUser, cloudConfigured, cloudError, saving, retrySave, signInWithGoogle, ready, profile, data, draft, toasts, setDraft, startDemo, signOut, plantIdea, updateIdea, bloomIdea, addStep, updateStep, toggleStep, deleteStep, reorderSteps, addMaterial, addNote, addVoiceMemo, removeMaterial, updateMaterial, updateSettings, updateAccount, updateHome, loadSample, resetGarden, notify, dismissToast, playEffect, morningDigest }),
    [authReady, authUser, cloudError, saving, retrySave, signInWithGoogle, ready, profile, data, draft, toasts, startDemo, signOut, plantIdea, updateIdea, bloomIdea, addStep, updateStep, toggleStep, deleteStep, reorderSteps, addMaterial, addNote, addVoiceMemo, removeMaterial, updateMaterial, updateSettings, updateAccount, updateHome, loadSample, resetGarden, notify, dismissToast, playEffect, morningDigest],
  );

  return <BloomContext.Provider value={value}>{children}</BloomContext.Provider>;
}

export function useBloom(): Ctx {
  const ctx = useContext(BloomContext);
  if (!ctx) throw new Error("useBloom must be used inside BloomProvider");
  return ctx;
}
