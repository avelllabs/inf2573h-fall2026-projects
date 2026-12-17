"use client";

import { useState } from "react";
import { MaterialCard, mediaKind, NoteComposer, Recorder, Uploader, type MediaKind } from "@/components/Materials";
import { Select } from "@/components/TimeSelect";
import { useBloom } from "@/lib/store";

// Media types, like the albums in a phone's photo library
const KINDS: { id: MediaKind | "all"; label: string; icon: string; empty: string }[] = [
  { id: "all", label: "All", icon: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z", empty: "" },
  { id: "photo", label: "Photos", icon: "M4 5h16v14H4zM4 15l4.5-4.5l4 4l2.5-2.5l5 5M15.5 9.5h.01", empty: "No photos yet. Drop some into the box above." },
  { id: "video", label: "Videos", icon: "M3 7h12v10H3zM15 10.5l6-3.5v10l-6-3.5", empty: "No videos yet. Drop one into the box above." },
  { id: "text", label: "Text", icon: "M6 4h9l4 4v12H6zM9 12h7M9 16h5", empty: "No notes or PDFs yet. Write a note, or drop in a PDF." },
  { id: "audio", label: "Audio", icon: "M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2", empty: "No audio yet. Record a voice memo, or drop in a sound file." },
];

export default function MaterialsPage() {
  const { data } = useBloom();
  const [kind, setKind] = useState<MediaKind | "all">("all");
  const [filter, setFilter] = useState<string>("all");
  const titles = new Map(data.ideas.map((i) => [i.id, i.title]));
  const ideasWithMaterials = data.ideas.filter((i) => data.materials.some((m) => m.ideaId === i.id));
  const allTags = Array.from(new Set(data.materials.flatMap((m) => m.tags ?? []))).sort((a, b) => a.localeCompare(b));
  const [tag, setTag] = useState<string | null>(null);
  const [making, setMaking] = useState<"voice" | "note" | null>(null);
  // Idea and tag narrow things down first, so each type's count matches what you'd see
  const narrowed = data.materials
    .filter((m) => filter === "all" || (filter === "loose" ? !m.ideaId : m.ideaId === filter))
    .filter((m) => !tag || (m.tags ?? []).includes(tag));
  const count = (k: MediaKind | "all") => (k === "all" ? narrowed.length : narrowed.filter((m) => mediaKind(m) === k).length);
  const shown = kind === "all" ? narrowed : narrowed.filter((m) => mediaKind(m) === kind);
  const narrowing = filter !== "all" || !!tag;
  const ideaOptions = [
    { value: "all", label: "All ideas" },
    { value: "loose", label: "Not filed" },
    ...ideasWithMaterials.map((i) => ({ value: i.id, label: i.title })),
  ];

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">{data.materials.length} saved</p>
        <h1 className="display-sm">Materials</h1>
        <p className="sub">A shelf for good finds: photos, videos, notes, PDFs and voice memos. Keep them loose or file them under an idea.</p>
      </header>

      <div className="make-row">
        <div className="make-drop"><Uploader /></div>
        <div className="make-buttons">
          <button type="button" className={`make-btn ${making === "voice" ? "on" : ""}`} onClick={() => setMaking(making === "voice" ? null : "voice")} aria-expanded={making === "voice"}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
            <span>Record a voice memo</span>
          </button>
          <button type="button" className={`make-btn ${making === "note" ? "on" : ""}`} onClick={() => setMaking(making === "note" ? null : "note")} aria-expanded={making === "note"}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4h10l4 4v12H5z" /><path d="M9 12h6M9 16h4" /></svg>
            <span>Write a note</span>
          </button>
        </div>
      </div>
      {making === "voice" && <Recorder onDone={() => setMaking(null)} />}
      {making === "note" && <NoteComposer onDone={() => setMaking(null)} />}

      {data.materials.length > 0 && (
        <div className="media-filters">
          <div className="media-pills" role="radiogroup" aria-label="Show">
            {KINDS.map((k) => {
              const n = count(k.id);
              return (
                <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} className={`media-pill ${kind === k.id ? "on" : ""} ${n === 0 ? "is-empty" : ""}`} onClick={() => setKind(k.id)}>
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={k.icon} /></svg>
                  {k.label}
                  <span className="media-count">{n}</span>
                </button>
              );
            })}
          </div>

          <div className="filter-row">
            <div className="filter-group">
              <span className="filter-label" id="idea-filter-label">Idea</span>
              <Select id="material-idea" labelledBy="idea-filter-label" value={filter} onChange={setFilter} options={ideaOptions} />
            </div>
            {allTags.length > 0 && (
              <>
                <span className="filter-sep" aria-hidden="true" />
                <div className="filter-group" role="group" aria-labelledby="tag-filter-label">
                  <span className="filter-label" id="tag-filter-label">Tags</span>
                  {allTags.map((t) => (
                    <button key={t} type="button" className={`mtag tag-button ${tag === t ? "on" : ""}`} aria-pressed={tag === t} onClick={() => setTag(tag === t ? null : t)}>
                      {t}
                    </button>
                  ))}
                </div>
              </>
            )}
            {narrowing && (
              <button
                type="button"
                className="filter-clear"
                onClick={() => {
                  setFilter("all");
                  setTag(null);
                  // This button disappears once nothing is filtered, so keep keyboard focus nearby
                  requestAnimationFrame(() => document.getElementById("material-idea")?.focus());
                }}
              >
                <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                Clear filters
              </button>
            )}
          </div>
        </div>
      )}

      {shown.length > 0 ? (
        <div className="material-grid">
          {shown.map((m) => <MaterialCard key={m.id} m={m} ideaTitle={m.ideaId ? titles.get(m.ideaId) : undefined} />)}
        </div>
      ) : (
        data.materials.length > 0 && (
          <div className="card empty media-empty">
            <p className="sub">{narrowing ? "Nothing here with these filters. Clear them to see everything." : KINDS.find((k) => k.id === kind)!.empty}</p>

          </div>
        )
      )}
    </div>
  );
}
