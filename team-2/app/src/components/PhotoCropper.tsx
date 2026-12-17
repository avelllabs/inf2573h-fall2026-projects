"use client";

import { useEffect, useRef, useState } from "react";

const BOX = 260; // the crop square on screen, in px
const OUT = 256; // the saved photo, in px
const MAX_ZOOM = 4;

type View = { zoom: number; x: number; y: number };
type Size = { w: number; h: number };

// Scale where the photo just covers the square
const baseOf = (size: Size) => BOX / Math.min(size.w, size.h);

// Keeps the photo covering the whole square, so the crop never shows an empty edge
function fit(v: View, size: Size): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom));
  const s = baseOf(size) * zoom;
  return { zoom, x: Math.min(0, Math.max(BOX - size.w * s, v.x)), y: Math.min(0, Math.max(BOX - size.h * s, v.y)) };
}

// Zooms around the centre of the square
function zoomAround(v: View, next: number, size: Size): View {
  const s = baseOf(size) * v.zoom;
  const cx = (BOX / 2 - v.x) / s;
  const cy = (BOX / 2 - v.y) / s;
  const zoom = Math.min(MAX_ZOOM, Math.max(1, next));
  const s2 = baseOf(size) * zoom;
  return fit({ zoom, x: BOX / 2 - cx * s2, y: BOX / 2 - cy * s2 }, size);
}

// Crop a newly chosen photo into the round avatar: drag to move it, zoom with the slider or scroll wheel.
// Keyboard: focus the photo, arrow keys move it, + and - zoom.
export function PhotoCropper({ file, onCancel, onSave, onError }: { file: File; onCancel: () => void; onSave: (dataUrl: string) => void; onError: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement | null>(null);
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const failed = useRef(onError);
  const [src, setSrc] = useState<string | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const base = size ? baseOf(size) : 1;

  function zoomTo(next: number) {
    if (size) setView((v) => zoomAround(v, next, size));
  }

  function moveBy(dx: number, dy: number, from?: { x: number; y: number }) {
    if (size) setView((v) => fit({ ...v, x: (from ?? v).x + dx, y: (from ?? v).y + dy }, size));
  }

  useEffect(() => {
    failed.current = onError;
  }, [onError]);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => {
      img.current = el;
      const s = BOX / Math.min(el.naturalWidth, el.naturalHeight);
      setSrc(url);
      setSize({ w: el.naturalWidth, h: el.naturalHeight });
      setView({ zoom: 1, x: (BOX - el.naturalWidth * s) / 2, y: (BOX - el.naturalHeight * s) / 2 });
    };
    el.onerror = () => failed.current();
    el.src = url;
    return () => {
      // Detach first: revoking the URL makes a still-loading image fail
      el.onload = null;
      el.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // The wheel listener has to be non-passive to stop the page scrolling behind the dialog
  useEffect(() => {
    const el = box.current;
    if (!el || !size) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => zoomAround(v, v.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), size));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [size]);

  function save() {
    if (!img.current || !size) return;
    const s = base * view.zoom;
    const c = document.createElement("canvas");
    c.width = OUT;
    c.height = OUT;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, OUT, OUT);
    ctx.drawImage(img.current, -view.x / s, -view.y / s, BOX / s, BOX / s, 0, 0, OUT, OUT);
    onSave(c.toDataURL("image/jpeg", 0.88));
  }

  return (
    <dialog ref={dialog} className="viewer cropper" aria-labelledby="crop-h" onClose={onCancel} onClick={(e) => { if (e.target === dialog.current) onCancel(); }}>
      <div className="picker-panel cropper-panel">
        <div className="viewer-head">
          <div className="viewer-title">
            <strong id="crop-h">Crop your photo</strong>
            <span className="fine">Drag to move it. Zoom with the slider or your scroll wheel.</span>
          </div>
          <button type="button" className="viewer-close" onClick={onCancel} aria-label="Cancel">
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          </button>
        </div>

        <div
          ref={box}
          className="crop-box"
          style={{ width: BOX, height: BOX }}
          tabIndex={0}
          role="group"
          aria-label="Photo position. Arrow keys move it, plus and minus zoom."
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d) moveBy(e.clientX - d.px, e.clientY - d.py, d);
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 30 : 10;
            const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
            if (moves[e.key]) {
              e.preventDefault();
              moveBy(...moves[e.key]);
            }
            if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomTo(view.zoom * 1.15); }
            if (e.key === "-") { e.preventDefault(); zoomTo(view.zoom / 1.15); }
          }}
        >
          {src && size ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local object URL, moved and scaled by hand
            <img
              src={src}
              alt=""
              draggable={false}
              style={{ width: size.w * base * view.zoom, height: size.h * base * view.zoom, transform: `translate(${view.x}px, ${view.y}px)` }}
            />
          ) : (
            <span className="fine">Opening your photo…</span>
          )}
          <span className="crop-ring" aria-hidden="true" />
        </div>

        <label className="crop-zoom">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M5 7h4M10.5 10.5l3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
          <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={view.zoom} onChange={(e) => zoomTo(Number(e.target.value))} aria-label="Zoom" />
          <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M5 7h4M7 5v4M10.5 10.5l3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        </label>

        <div className="row">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn btn-dark btn-sm" onClick={save} disabled={!size}>Use this photo</button>
        </div>
      </div>
    </dialog>
  );
}
