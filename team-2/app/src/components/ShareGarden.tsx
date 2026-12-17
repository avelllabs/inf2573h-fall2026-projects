"use client";

import { useEffect, useRef, useState } from "react";
import { gardenCard, gardenDays, gardenHeadline, type CardFlower } from "@/lib/garden-card";

const FILE_NAME = "bloom-garden.png";

type Picture = { url: string; file: File; headline: string; canShare: boolean };

function PictureDialog({ picture, onClose }: { picture: Picture; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  async function share() {
    try {
      await navigator.share({ files: [picture.file], text: picture.headline });
    } catch {
      // Cancelled, or the other app said no. Save image is still right there.
    }
  }

  return (
    <dialog ref={dialog} className="viewer picker garden-picture" aria-label="Share your garden" onClose={onClose} onClick={(e) => { if (e.target === dialog.current) onClose(); }}>
      <div className="picker-panel">
        <div className="viewer-head">
          <div className="viewer-title">
            <strong>Share your garden</strong>
            <span className="fine">Drawn on your device. Your project titles aren&apos;t in it, and sample teammates are named while team gardens are a preview.</span>
          </div>
          <button type="button" className="viewer-close" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          </button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- a picture just drawn in this browser, so there's nothing for next/image to optimise */}
        <img className="garden-picture-img" src={picture.url} width={1080} height={1350} alt={`${picture.headline} Flowers growing on a hillside.`} />
        <div className="row">
          {picture.canShare && <button type="button" className="btn btn-ghost btn-sm" onClick={share}>Share</button>}
          <a className="btn btn-blue btn-sm" href={picture.url} download={FILE_NAME}>Save image</a>
        </div>
      </div>
    </dialog>
  );
}

export function ShareGarden({ startedAt, friends, detail, getFlowers }: { startedAt: string; friends: string[]; detail: string; getFlowers: () => CardFlower[] }) {
  const [picture, setPicture] = useState<Picture | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function draw() {
    setBusy(true);
    setFailed(false);
    try {
      const headline = gardenHeadline(friends, gardenDays(startedAt));
      const blob = await gardenCard({ headline, detail, flowers: getFlowers() });
      const file = new File([blob], FILE_NAME, { type: "image/png" });
      setPicture({ url: URL.createObjectURL(blob), file, headline, canShare: !!navigator.canShare?.({ files: [file] }) });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (picture) URL.revokeObjectURL(picture.url);
    setPicture(null);
  }

  return (
    <>
      <button type="button" className="btn btn-blue btn-sm" disabled={busy} onClick={draw}>{busy ? "Drawing…" : "Share garden"}</button>
      {failed && <p className="form-error" role="alert">We couldn&apos;t draw the picture. Please try again.</p>}
      {picture && <PictureDialog picture={picture} onClose={close} />}
    </>
  );
}
