"use client";

import { useEffect, useRef, useState } from "react";
import { getFile } from "@/lib/files";
import { isNativeApp, useNativeApp } from "@/lib/native";
import { cancelNativeRecording, startNativeRecording, stopNativeRecording } from "@/lib/native-bridges";
import { FILE_ACCEPT, PHOTO_ACCEPT, takeNativePhoto } from "@/lib/native-media";
import { noteName, useBloom } from "@/lib/store";
import type { Material } from "@/lib/types";
import { otherLang, SPEECH_LANGS, useSpeech } from "@/lib/useSpeech";
import { appendSpoken } from "./VoiceControls";

const MAX_BYTES = 25 * 1024 * 1024;
// Supabase's Free plan stores files up to 50 MB each, whatever the bucket allows. The phone app uses the same limit.
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const ACCEPT = "image/*,video/*,application/pdf,audio/*";
export const KEEPS = "Bloom keeps photos, PDFs and audio up to 25 MB, and videos up to 50 MB.";

// Whether a file can go on the shelf: the right type, and not too big
export function canKeep(f: File) {
  const video = f.type.startsWith("video/");
  const ok = video || f.type.startsWith("image/") || f.type === "application/pdf" || f.type.startsWith("audio/");
  return ok && f.size <= (video ? MAX_VIDEO_BYTES : MAX_BYTES);
}
const MAX_RECORD_SECONDS = 10 * 60;

export function isAudio(m: Material) {
  return m.kind === "voice" || m.type.startsWith("audio/");
}
export function isNote(m: Material) {
  return m.kind === "note";
}
export function isVideo(m: Material) {
  return m.type.startsWith("video/");
}

// Sorted the way a photo library sorts: photos, videos, text (notes and PDFs) and audio
export type MediaKind = "photo" | "video" | "text" | "audio";
export function mediaKind(m: Material): MediaKind {
  if (isNote(m)) return "text";
  if (isAudio(m)) return "audio";
  if (isVideo(m)) return "video";
  if (m.type.startsWith("image/")) return "photo";
  return "text";
}

function useObjectUrl(id: string, enabled = true) {
  const { notify } = useBloom();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let made: string | null = null;
    let alive = true;
    getFile(id).then((blob) => {
      if (!alive || !blob) return;
      made = URL.createObjectURL(blob);
      setUrl(made);
    }).catch(() => { if (alive) notify("File could not be opened", "Check your connection and reopen the material to retry."); });
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, enabled, notify]);
  return url;
}

function sizeLabel(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function metaLabel(m: Material) {
  if (isNote(m)) return new Date(m.createdAt).toLocaleDateString([], { month: "short", day: "numeric" });
  if ((isAudio(m) || isVideo(m)) && m.duration) return clock(m.duration);
  return sizeLabel(m.size);
}

function PlayGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
      <path d="M5 3.5v9l7.5-4.5z" fill="currentColor" />
    </svg>
  );
}

function MicGlyph({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

// Small square preview used in lists and the attach picker
export function MaterialThumb({ m }: { m: Material }) {
  const url = useObjectUrl(m.id, m.type.startsWith("image/"));
  if (m.type.startsWith("image/") && url) {
    // eslint-disable-next-line @next/next/no-img-element -- local blob URL
    return <img className="thumb" src={url} alt="" />;
  }
  return (
    <span className={`thumb thumb-${isNote(m) ? "note" : isAudio(m) ? "audio" : isVideo(m) ? "video" : "file"}`} aria-hidden="true">
      {isNote(m) ? "Aa" : isAudio(m) ? <MicGlyph size={16} /> : isVideo(m) ? <PlayGlyph /> : m.type === "application/pdf" ? "PDF" : "FILE"}
    </span>
  );
}

// Tags are short labels people add to a material, like "cat" or "colour reference"
export function cleanTag(raw: string) {
  return raw.trim().replace(/^#+/, "").replace(/\s+/g, " ").slice(0, 24);
}

function TagEditor({ m }: { m: Material }) {
  const { data, updateMaterial } = useBloom();
  const [draft, setDraft] = useState("");
  const tags = m.tags ?? [];
  const known = Array.from(new Set(data.materials.flatMap((x) => x.tags ?? []))).filter((t) => !tags.some((x) => x.toLowerCase() === t.toLowerCase()));

  function add() {
    const t = cleanTag(draft);
    if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) updateMaterial(m.id, { tags: [...tags, t] });
    setDraft("");
  }

  return (
    <div className="tag-editor">
      <span id={`tags-${m.id}`} className="field-label">Tags</span>
      <ul className="tag-list" aria-labelledby={`tags-${m.id}`}>
        {tags.map((t) => (
          <li key={t} className="mtag">
            <span>{t}</span>
            <button type="button" aria-label={`Remove tag ${t}`} onClick={() => updateMaterial(m.id, { tags: tags.filter((x) => x !== t) })}>
              ×
            </button>
          </li>
        ))}
        <li className="tag-add">
          <label htmlFor={`tag-input-${m.id}`} className="sr-only">Add a tag</label>
          <input
            id={`tag-input-${m.id}`}
            className="tag-input"
            value={draft}
            list={`tag-options-${m.id}`}
            placeholder={tags.length ? "Add another" : "Add a tag"}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); }
              if (e.key === "Backspace" && !draft && tags.length) updateMaterial(m.id, { tags: tags.slice(0, -1) });
            }}
            onBlur={add}
          />
          <datalist id={`tag-options-${m.id}`}>
            {known.map((t) => <option key={t} value={t} />)}
          </datalist>
        </li>
      </ul>
      <span className="fine">Press Enter to add. Tags help you find things later.</span>
    </div>
  );
}

// The written note on any material. For a voice memo it starts as the transcript.
function NoteEditor({ m, large = false }: { m: Material; large?: boolean }) {
  const { updateMaterial } = useBloom();
  const [text, setText] = useState(m.note ?? "");
  const label = m.kind === "voice" ? "Note (from your recording)" : "Note";
  return (
    <div className={`note-editor ${large ? "large" : ""}`}>
      <label htmlFor={`note-${m.id}`} className="field-label">{label}</label>
      <textarea
        id={`note-${m.id}`}
        className="input note-area"
        rows={large ? 12 : 4}
        value={text}
        placeholder={m.kind === "voice" ? "No transcript yet. Write what this memo is about." : "Write anything you want to remember about this."}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text !== (m.note ?? "")) updateMaterial(m.id, { note: text, ...(isNote(m) ? { name: noteName(text) } : {}) });
        }}
      />
      <span className="fine">Saves when you click away.</span>
    </div>
  );
}

// Full-size view in a pop-up window on top of the page. Close with ✕, Esc, or a click outside.
function MaterialViewer({ m, url, ideaTitle, onClose }: { m: Material; url: string | null; ideaTitle?: string; onClose: () => void }) {
  const { removeMaterial } = useBloom();
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState(false);
  const note = isNote(m);

  // Open as a modal once mounted. Unmounting removes it, so there is no close call in cleanup
  // (that would fire onClose during React's development double-mount).
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="viewer"
      aria-label={m.name}
      onClose={onClose}
      onClick={(e) => { if (e.target === dialog.current) onClose(); }}
    >
      <div className="viewer-panel">
        <div className={`viewer-media ${note ? "is-note" : ""} ${isAudio(m) ? "is-audio" : ""} ${isVideo(m) ? "is-video" : ""}`}>
          {note ? (
            <NoteEditor m={m} large />
          ) : !url ? (
            <p className="sub">Opening…</p>
          ) : m.type.startsWith("image/") ? (
            // eslint-disable-next-line @next/next/no-img-element -- local blob URL
            <img src={url} alt={m.name} />
          ) : isVideo(m) ? (
            <video controls playsInline src={url} preload="metadata" />
          ) : isAudio(m) ? (
            <div className="viewer-audio">
              <span className="viewer-audio-icon"><MicGlyph size={40} /></span>
              <audio controls src={url} preload="metadata" />
            </div>
          ) : (
            <iframe src={url} title={m.name} />
          )}
        </div>
        <div className="viewer-info">
          <div className="viewer-head">
            <div className="viewer-title">
              <strong>{m.name}</strong>
              <span className="fine">{ideaTitle ? `Filed under ${ideaTitle}` : "Not filed under an idea"} · {metaLabel(m)}</span>
            </div>
            <button type="button" className="viewer-close" onClick={onClose} aria-label="Close">
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
            </button>
          </div>
          {!note && <NoteEditor m={m} />}
          <TagEditor m={m} />
          <div className="viewer-foot">
            {confirming ? (
              <span className="material-confirm">
                <button type="button" className="link danger" onClick={() => { onClose(); removeMaterial(m.id); }}>Delete for good</button>
                <button type="button" className="link" onClick={() => setConfirming(false)}>Keep</button>
              </span>
            ) : (
              <button type="button" className="link quiet" onClick={() => setConfirming(true)}>Remove from shelf</button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}

export function MaterialCard({ m, ideaTitle }: { m: Material; ideaTitle?: string }) {
  const url = useObjectUrl(m.id, !isNote(m));
  const isImage = m.type.startsWith("image/");
  const [open, setOpen] = useState(false);
  const tags = m.tags ?? [];
  const firstLine = (m.note ?? "").trim();

  return (
    <figure className="material">
      <button type="button" className="material-view" onClick={() => setOpen(true)} aria-label={`View ${m.name}`}>
        {isNote(m) ? (
          <span className="material-notecard">{firstLine || "Empty note"}</span>
        ) : isAudio(m) ? (
          <span className="material-audio">
            <MicGlyph />
            <span className="material-audio-time">{m.duration ? clock(m.duration) : "Audio"}</span>
            {firstLine && <span className="material-audio-line">{firstLine}</span>}
          </span>
        ) : isImage && url ? (
          // eslint-disable-next-line @next/next/no-img-element -- local blob URL
          <img src={url} alt="" />
        ) : isVideo(m) ? (
          <span className="material-video">
            {/* The first frame stands in as the cover, like a photo library */}
            {url && <video src={`${url}#t=0.1`} muted playsInline preload="metadata" tabIndex={-1} aria-hidden="true" />}
            <span className="material-play"><PlayGlyph size={18} /></span>
            {m.duration ? <span className="material-duration">{clock(m.duration)}</span> : null}
          </span>
        ) : (
          <span className="material-file">
            <span className="material-ext">{m.type === "application/pdf" ? "PDF" : "FILE"}</span>
          </span>
        )}
      </button>
      <figcaption>
        <span className="material-name" title={m.name}>{m.name}</span>
        <span className="material-meta">{ideaTitle ? ideaTitle : metaLabel(m)}</span>
        <span className="material-tags">
          {tags.map((t) => <span key={t} className="mtag small">{t}</span>)}
          <button type="button" className="link quiet add-tag" onClick={() => setOpen(true)}>{tags.length ? "Edit tags" : "+ Add tag"}</button>
        </span>
      </figcaption>
      {open && <MaterialViewer m={m} url={url} ideaTitle={ideaTitle} onClose={() => setOpen(false)} />}
    </figure>
  );
}

export function Uploader({ ideaId = null, compact = false, onAdded }: { ideaId?: string | null; compact?: boolean; onAdded?: (m: Material) => void }) {
  const { addMaterial } = useBloom();
  const input = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const native = useNativeApp();

  async function takePhoto() {
    setError("");
    try {
      const photo = await takeNativePhoto();
      if (photo) await take([photo]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The camera couldn't take that photo. Please try again.");
    }
  }

  async function take(files: ArrayLike<File> | null) {
    if (!files?.length) return;
    setError("");
    setBusy(true);
    const skipped: string[] = [];
    for (const f of Array.from(files)) {
      if (!canKeep(f)) {
        skipped.push(f.name);
        continue;
      }
      try {
        const m = await addMaterial(f, ideaId);
        onAdded?.(m);
      } catch {
        skipped.push(f.name);
      }
    }
    setBusy(false);
    if (skipped.length) setError(`Skipped ${skipped.join(", ")}. ${KEEPS}`);
    for (const el of [input.current, photoInput.current, fileInput.current]) if (el) el.value = "";
  }

  // iPhone app: the camera, iOS's photo picker and the Files app, instead of a drop zone
  if (native) {
    return (
      <div>
        <div className={`native-upload ${compact ? "compact" : ""}`} role="group" aria-label="Add photos or files">
          <button type="button" className="btn btn-sm" disabled={busy} onClick={takePhoto}>Take photo</button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => photoInput.current?.click()}>Photo library</button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => fileInput.current?.click()}>PDF or audio</button>
          {busy && <span className="sub" role="status">Saving…</span>}
        </div>
        <input ref={photoInput} type="file" accept={PHOTO_ACCEPT} multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => take(e.target.files)} />
        <input ref={fileInput} type="file" accept={FILE_ACCEPT} multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => take(e.target.files)} />
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    );
  }

  return (
    <div>
      <div
        className={`dropzone ${over ? "over" : ""} ${compact ? "compact" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}
      >
        <input ref={input} id={`upload-${ideaId ?? "all"}`} type="file" accept={ACCEPT} multiple className="sr-only" onChange={(e) => take(e.target.files)} />
        <label htmlFor={`upload-${ideaId ?? "all"}`} className="dropzone-label">
          <strong>{busy ? "Saving…" : "Drop photos, videos, PDFs or audio here"}</strong>
          <span>or choose files</span>
        </label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

// Writes a text-only note onto the shelf
export function NoteComposer({ ideaId = null, onDone }: { ideaId?: string | null; onDone: () => void }) {
  const { addNote } = useBloom();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="card composer"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) {
          setError("Write something first.");
          return;
        }
        addNote(text, ideaId);
        onDone();
      }}
    >
      <label htmlFor="new-note" className="h3">New note</label>
      <textarea id="new-note" className="input note-area" rows={5} value={text} autoFocus placeholder="A quote, a colour, a half-thought…" onChange={(e) => { setText(e.target.value); setError(""); }} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="row">
        <button type="submit" className="btn btn-dark btn-sm">Save note</button>
        <button type="button" className="link" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

function micMessage(err: unknown) {
  const name = (err as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Bloom can't use your microphone. Click the icon at the left of the address bar and allow Microphone. On a Mac, also turn on Google Chrome in System Settings → Privacy & Security → Microphone.";
  if (name === "NotFoundError") return "No microphone found. Check that one is connected and selected.";
  return "Recording couldn't start. Try again in a moment.";
}

function pickMime() {
  if (typeof MediaRecorder === "undefined") return "";
  return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

// Records a voice memo. While recording, speech recognition writes a transcript that becomes the memo's note.
export function Recorder({ ideaId = null, onDone }: { ideaId?: string | null; onDone: () => void }) {
  const { addVoiceMemo } = useBloom();
  const [phase, setPhase] = useState<"idle" | "recording" | "review">("idle");
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [transcript, setTranscript] = useState("");
  const [saving, setSaving] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const started = useRef(0);
  // iPhone app: the native recorder is running, and how to stop listening for interruptions
  const nativeRecording = useRef<null | (() => void)>(null);
  const native = useNativeApp();
  const speech = useSpeech((t) => setTranscript((v) => appendSpoken(v, t)), "voice_memo");
  // In the iPhone app the native recorder owns the microphone, so there's no live transcript there
  const liveTranscript = speech.supported && !native;

  useEffect(() => {
    if (phase !== "recording") return;
    const timer = setInterval(() => {
      const s = (Date.now() - started.current) / 1000;
      setSeconds(s);
      if (s >= MAX_RECORD_SECONDS) recorder.current?.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    // Leaving mid-recording throws the native recording away
    if (nativeRecording.current) {
      nativeRecording.current();
      nativeRecording.current = null;
      cancelNativeRecording();
    }
  }, []);

  // iPhone app: AVAudioRecorder, so a call or Siri ends the memo cleanly and keeps what was said
  async function startNative() {
    try {
      nativeRecording.current = await startNativeRecording(() => void stopNative());
      started.current = Date.now();
      setSeconds(0);
      setTranscript("");
      setPhase("recording");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Recording couldn't start. Try again in a moment.");
    }
  }

  async function stopNative() {
    if (!nativeRecording.current) return;
    nativeRecording.current();
    nativeRecording.current = null;
    try {
      const memo = await stopNativeRecording();
      setBlob(memo.blob);
      setUrl(URL.createObjectURL(memo.blob));
      setSeconds(memo.seconds || (Date.now() - started.current) / 1000);
      setPhase("review");
    } catch {
      setError("That recording couldn't be saved. Please record again.");
      setPhase("idle");
    }
  }

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  async function start() {
    setError("");
    if (isNativeApp()) return startNative();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("This browser can't record audio. Try Chrome, Edge or Safari.");
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s;
      const mime = pickMime();
      const r = mime ? new MediaRecorder(s, { mimeType: mime }) : new MediaRecorder(s);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      r.onstop = () => {
        const b = new Blob(chunks, { type: r.mimeType || mime || "audio/webm" });
        setBlob(b);
        setUrl(URL.createObjectURL(b));
        setSeconds((Date.now() - started.current) / 1000);
        s.getTracks().forEach((t) => t.stop());
        setPhase("review");
      };
      recorder.current = r;
      started.current = Date.now();
      setSeconds(0);
      setTranscript("");
      r.start();
      setPhase("recording");
      if (speech.supported) speech.start();
    } catch (e) {
      setError(micMessage(e));
    }
  }

  function stop() {
    if (nativeRecording.current) return void stopNative();
    speech.stop();
    recorder.current?.stop();
  }

  async function save() {
    if (!blob) return;
    setSaving(true);
    await addVoiceMemo(blob, transcript, seconds, ideaId);
    onDone();
  }

  return (
    <div className="card composer recorder">
      <h3 className="h3">Voice memo</h3>
      {phase === "idle" && (
        <>
          <p className="sub">{liveTranscript ? "Talk it through. Bloom saves the recording and writes down what you said as a note." : "Talk it through. Bloom saves the recording, and you can add a note after."}</p>
          <div className="row">
            <button type="button" className="btn btn-dark btn-sm rec-btn" onClick={start}><span className="rec-dot" aria-hidden="true" />Start recording</button>
            {liveTranscript && (
              <button type="button" className="voice-lang" onClick={() => speech.setLang(otherLang(speech.lang))} aria-label={`Transcript language: ${SPEECH_LANGS[speech.lang].name}. Click to switch to ${SPEECH_LANGS[otherLang(speech.lang)].name}.`}>
                {SPEECH_LANGS[speech.lang].short}
              </button>
            )}
            <button type="button" className="link" onClick={onDone}>Cancel</button>
          </div>
        </>
      )}
      {phase === "recording" && (
        <>
          <p className="rec-live" aria-live="polite"><span className="listening-dot" aria-hidden="true" />Recording · {clock(seconds)}</p>
          <p className="rec-transcript">{[transcript, speech.interim].filter(Boolean).join(" ") || (liveTranscript ? "Your words will appear here as you talk…" : native ? "Live transcript isn't available in the iPhone app yet. The recording still works, and you can write a note after." : "Live transcript isn't available in this browser. The recording still works.")}</p>
          <div className="row">
            <button type="button" className="btn btn-dark btn-sm" onClick={stop}>Stop</button>
          </div>
        </>
      )}
      {phase === "review" && url && (
        <>
          <audio controls src={url} className="rec-audio" />
          <label htmlFor="rec-note" className="field-label">Note</label>
          <textarea id="rec-note" className="input note-area" rows={4} value={transcript} placeholder="No transcript. Write what this memo is about." onChange={(e) => setTranscript(e.target.value)} />
          <div className="row">
            <button type="button" className="btn btn-dark btn-sm" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save memo"}</button>
            <button type="button" className="link" onClick={() => { setPhase("idle"); setBlob(null); setUrl(null); setTranscript(""); }}>Record again</button>
            <button type="button" className="link quiet" onClick={onDone}>Discard</button>
          </div>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {speech.error && phase === "recording" && <p className="fine">Live transcript stopped: {speech.error}</p>}
    </div>
  );
}
