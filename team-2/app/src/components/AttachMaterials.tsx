"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useBloom } from "@/lib/store";
import { useNativeApp } from "@/lib/native";
import { FILE_ACCEPT, PHOTO_ACCEPT, takeNativePhoto } from "@/lib/native-media";
import { ACCEPT, canKeep, KEEPS, MaterialThumb } from "./Materials";

// Pick materials from the shelf. Opens as a pop-up; chosen ones get filed under the idea when it's planted.
function Picker({ selected, onChange, onClose }: { selected: string[]; onChange: (ids: string[]) => void; onClose: () => void }) {
  const { data } = useBloom();
  const dialog = useRef<HTMLDialogElement>(null);
  const titles = new Map(data.ideas.map((i) => [i.id, i.title]));
  const items = [...data.materials].sort((a, b) => Number(!!a.ideaId) - Number(!!b.ideaId));

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }

  return (
    <dialog ref={dialog} className="viewer picker" aria-label="Choose materials" onClose={onClose} onClick={(e) => { if (e.target === dialog.current) onClose(); }}>
      <div className="picker-panel">
        <div className="viewer-head">
          <div className="viewer-title">
            <strong>Choose from Materials</strong>
            <span className="fine">Checked items are filed under this idea when you plant it.</span>
          </div>
          <button type="button" className="viewer-close" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          </button>
        </div>
        {items.length === 0 ? (
          <p className="sub">Your shelf is empty. Upload something from your computer instead.</p>
        ) : (
          <ul className="picker-list">
            {items.map((m) => {
              const on = selected.includes(m.id);
              return (
                <li key={m.id}>
                  <label className={`picker-item ${on ? "on" : ""}`}>
                    <input type="checkbox" checked={on} onChange={() => toggle(m.id)} />
                    <MaterialThumb m={m} />
                    <span className="picker-text">
                      <span className="picker-name">{m.name}</span>
                      <span className="fine">{m.ideaId ? `Moves from ${titles.get(m.ideaId) ?? "another idea"}` : "Not filed yet"}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <div className="row">
          <button type="button" className="btn btn-dark btn-sm" onClick={onClose}>Done{selected.length ? ` · ${selected.length} chosen` : ""}</button>
        </div>
      </div>
    </dialog>
  );
}

type Props = {
  selected: string[];
  onChange: (ids: string[]) => void;
  // The writing card: files dropped onto it get attached too
  dropTarget?: React.RefObject<HTMLElement | null>;
};

// A paperclip that sits in the writing card's toolbar, with the attached items as small thumbnails beside it
export function AttachMaterials({ selected, onChange, dropTarget }: Props) {
  const { data, addMaterial } = useBloom();
  const [menu, setMenu] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const native = useNativeApp();
  const selectedRef = useRef(selected);
  const chosen = selected.map((id) => data.materials.find((m) => m.id === id)).filter((m) => !!m);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  const upload = useCallback(async (files: ArrayLike<File> | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError("");
    const added: string[] = [];
    const skipped: string[] = [];
    for (const f of Array.from(files)) {
      if (!canKeep(f)) {
        skipped.push(f.name);
        continue;
      }
      try {
        added.push((await addMaterial(f, null)).id);
      } catch {
        skipped.push(f.name);
      }
    }
    onChange([...selectedRef.current, ...added]);
    setBusy(false);
    if (skipped.length) setError(`Skipped ${skipped.join(", ")}. ${KEEPS}`);
    for (const el of [input.current, photoInput.current, fileInput.current]) if (el) el.value = "";
  }, [addMaterial, onChange]);

  // iPhone app: the camera, with iOS's own Retake / Use Photo screen
  const takePhoto = async () => {
    setMenu(false);
    setError("");
    try {
      const photo = await takeNativePhoto();
      if (photo) await upload([photo]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The camera couldn't take that photo. Please try again.");
    }
  };

  // Close the little menu on an outside click or Esc
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setMenu(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  // Drag files onto the writing card to attach them
  useEffect(() => {
    const el = dropTarget?.current;
    if (!el) return;
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      el.classList.add("drop-over");
    };
    const leave = (e: DragEvent) => {
      if (!el.contains(e.relatedTarget as Node)) el.classList.remove("drop-over");
    };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      el.classList.remove("drop-over");
      upload(e.dataTransfer.files);
    };
    el.addEventListener("dragover", over);
    el.addEventListener("dragleave", leave);
    el.addEventListener("drop", drop);
    return () => {
      el.removeEventListener("dragover", over);
      el.removeEventListener("dragleave", leave);
      el.removeEventListener("drop", drop);
    };
  }, [dropTarget, upload]);

  return (
    <div className="attach" ref={root}>
      <button
        type="button"
        className={`icon-btn ${menu ? "on" : ""}`}
        aria-haspopup="menu"
        aria-expanded={menu}
        aria-label={busy ? "Saving attachment" : "Attach a photo, PDF, memo or note"}
        title="Attach"
        onClick={() => setMenu((v) => !v)}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8.2-8.2a3.3 3.3 0 0 1 4.7 4.7l-8.2 8.2a1.7 1.7 0 0 1-2.4-2.4l7.4-7.4" />
        </svg>
      </button>
      {menu && (
        <div className="attach-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => { setMenu(false); setPicking(true); }}>Choose from Materials</button>
          {native ? (
            <>
              <button type="button" role="menuitem" onClick={takePhoto}>Take photo</button>
              <button type="button" role="menuitem" onClick={() => { setMenu(false); photoInput.current?.click(); }}>Photo library</button>
              <button type="button" role="menuitem" onClick={() => { setMenu(false); fileInput.current?.click(); }}>PDF or audio file</button>
            </>
          ) : (
            <button type="button" role="menuitem" onClick={() => { setMenu(false); input.current?.click(); }}>Upload from computer</button>
          )}
        </div>
      )}
      <input ref={input} type="file" accept={ACCEPT} multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => upload(e.target.files)} />
      {native && (
        <>
          {/* In the app, iOS shows its own photo picker and the Files app for these */}
          <input ref={photoInput} type="file" accept={PHOTO_ACCEPT} multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => upload(e.target.files)} />
          <input ref={fileInput} type="file" accept={FILE_ACCEPT} multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => upload(e.target.files)} />
        </>
      )}

      {chosen.length > 0 && (
        <ul className="attach-thumbs" aria-label="Attached">
          {chosen.map((m) => (
            <li key={m.id} className="attach-thumb" title={m.name}>
              <MaterialThumb m={m} />
              <button type="button" aria-label={`Remove ${m.name}`} onClick={() => onChange(selected.filter((x) => x !== m.id))}>×</button>
            </li>
          ))}
        </ul>
      )}
      {busy && <span className="fine">Saving…</span>}
      {error && <p className="form-error attach-error" role="alert">{error}</p>}
      {picking && <Picker selected={selected} onChange={onChange} onClose={() => setPicking(false)} />}
    </div>
  );
}
