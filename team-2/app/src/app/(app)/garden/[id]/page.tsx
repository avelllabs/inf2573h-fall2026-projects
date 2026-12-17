"use client";

import Link from "next/link";
import { AiBadge } from "@/components/AiBadge";
import { BloomMoment } from "@/components/BloomMoment";
import { useParams } from "next/navigation";
import { useState } from "react";
import { MaterialCard, Uploader } from "@/components/Materials";
import { plantState, stageLabel } from "@/components/Plant";
import { ReminderPicker } from "@/components/ReminderPicker";
import { SortableSteps } from "@/components/SortableSteps";
import { StepRow } from "@/components/StepRow";
import { appendSpoken, VoiceControls } from "@/components/VoiceControls";
import { breakdownsLeft } from "@/lib/credits";
import { relativeDays } from "@/lib/dates";
import { byOrder, useBloom } from "@/lib/store";
import type { StepSource, SuggestedBy } from "@/lib/types";
import { useSuggestion } from "@/lib/useSuggestion";
import { IDEA_NAME_MAX } from "@/lib/home";
import { WaterPlant } from "@/components/WaterPlant";

const fullDate = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: "numeric" });

export default function IdeaPage() {
  const { id } = useParams<{ id: string }>();
  const { data, updateIdea, bloomIdea, addStep, playEffect } = useBloom();
  const idea = data.ideas.find((i) => i.id === id);
  const steps = data.steps.filter((s) => s.ideaId === id);
  const [newStep, setNewStep] = useState("");
  const [source, setSource] = useState<StepSource>("you");
  const [sourceBy, setSourceBy] = useState<SuggestedBy | null>(null);
  const [remindAt, setRemindAt] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [finishNote, setFinishNote] = useState("");
  const [blooming, setBlooming] = useState(false);
  const [letting, setLetting] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [title, setTitle] = useState("");

  const existing = steps.map((s) => s.text);
  const { suggestion, thinking } = useSuggestion(idea ? `${idea.title}. ${idea.note}` : "", existing, !!idea && idea.status === "growing", 1, breakdownsLeft(data.settings.aiCredits) > 0);

  if (!idea) {
    return (
      <div className="page narrow">
        <p className="hand big">This idea isn&apos;t in your garden.</p>
        <Link href="/garden" className="btn btn-dark">Back to the garden</Link>
      </div>
    );
  }

  const { stage, done, resting } = plantState(idea, data.steps);
  const open = steps.filter((s) => !s.doneAt).sort(byOrder);
  const finished = steps.filter((s) => s.doneAt).sort((a, b) => (a.doneAt! < b.doneAt! ? 1 : -1));
  const materials = data.materials.filter((m) => m.ideaId === idea.id);

  function submitStep(e: React.FormEvent) {
    e.preventDefault();
    if (!newStep.trim() || !idea) return;
    addStep(idea.id, newStep, source, remindAt, sourceBy);
    playEffect("step");
    setNewStep("");
    setSource("you");
    setSourceBy(null);
    setRemindAt(null);
  }

  return (
    <div className="page">
      <Link href="/garden" className="back">← Garden</Link>
      <div className="detail">
        <aside className="detail-plant card paper-card">
          <div className="grow-in">
            <WaterPlant idea={idea} steps={data.steps} size={200} />
          </div>
          <p className={`stage stage-${resting ? "resting" : stage}`}>{stageLabel(stage, resting)}</p>
          <dl className="plant-facts">
            <div>
              <dt>Planted</dt>
              <dd title={fullDate(idea.createdAt)}>{relativeDays(idea.createdAt)}</dd>
            </div>
            <div>
              <dt>Steps done</dt>
              <dd>{done}</dd>
            </div>
            {idea.status === "growing" && (
              <div>
                <dt>Last watered</dt>
                <dd title={fullDate(idea.lastWateredAt)} className={resting ? "is-dry" : ""}>{relativeDays(idea.lastWateredAt)}</dd>
              </div>
            )}
            {idea.status === "bloomed" && idea.finishedAt && (
              <div>
                <dt>Bloomed</dt>
                <dd title={fullDate(idea.finishedAt)}>{relativeDays(idea.finishedAt)}</dd>
              </div>
            )}
          </dl>
          {resting && <p className="note rest-note">This idea has been resting. No pressure. Water it with one small step, or let it go.</p>}

          {idea.status === "growing" && !finishing && !letting && (
            <div className="stack">
              <button type="button" className="btn btn-blue" onClick={() => setFinishing(true)}>Mark as bloomed</button>
              <button type="button" className="link quiet" onClick={() => setLetting(true)}>Let this idea go</button>
            </div>
          )}
          {finishing && (
            <form className="stack" onSubmit={(e) => { e.preventDefault(); bloomIdea(idea.id, finishNote); setFinishing(false); setBlooming(true); }}>
              <label htmlFor="finish-note" className="field-label">You decide what finished means. Anything to remember?</label>
              <textarea id="finish-note" className="input" rows={2} value={finishNote} onChange={(e) => setFinishNote(e.target.value)} placeholder="Printed 20 copies and gave them to friends" />
              <div className="row">
                <button type="submit" className="btn btn-blue btn-sm">Bloom it</button>
                <button type="button" className="link" onClick={() => setFinishing(false)}>Not yet</button>
              </div>
            </form>
          )}
          {letting && (
            <div className="stack">
              <p className="sub">It moves to the compost. You can bring it back any time.</p>
              <div className="row">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { updateIdea(idea.id, { status: "composted" }); playEffect("rest"); setLetting(false); }}>Let it go</button>
                <button type="button" className="link" onClick={() => setLetting(false)}>Keep growing</button>
              </div>
            </div>
          )}
          {idea.status !== "growing" && (
            <button type="button" className="link" onClick={() => updateIdea(idea.id, { status: "growing", finishedAt: null })}>
              {idea.status === "bloomed" ? "Keep growing it" : "Bring it back"}
            </button>
          )}
        </aside>

        <div className="detail-main">
          <header>
            {editingTitle ? (
              <form className="row" onSubmit={(e) => { e.preventDefault(); if (title.trim()) updateIdea(idea.id, { title: title.trim() }); setEditingTitle(false); }}>
                <label htmlFor="title" className="sr-only">Idea name</label>
                <input id="title" className="input hand-title" value={title} maxLength={IDEA_NAME_MAX} onChange={(e) => setTitle(e.target.value)} aria-describedby="title-count" autoFocus />
                <button type="submit" className="btn btn-dark btn-sm">Save</button>
                <span id="title-count" className={`meta ${title.length >= IDEA_NAME_MAX ? "at-limit" : ""}`}>{title.length}/{IDEA_NAME_MAX}</span>
              </form>
            ) : (
              <h1 className="idea-title">
                {idea.title}
                <button type="button" className="link quiet" onClick={() => { setTitle(idea.title); setEditingTitle(true); }}>Rename</button>
              </h1>
            )}
            {idea.note && idea.note.toLowerCase() !== idea.title.replace(/…$/, "").toLowerCase() && <p className="original">&ldquo;{idea.note}&rdquo;</p>}
            {idea.finishNote && <p className="note">Bloomed: {idea.finishNote}</p>}
          </header>

          <section className="card" aria-labelledby="steps-h">
            <h2 id="steps-h" className="h3">Steps</h2>
            {open.length === 0 && finished.length === 0 && <p className="sub">No steps yet. Start with the smallest one.</p>}
            <SortableSteps
              steps={open}
              label="Steps"
              renderRow={(s, drag) => <StepRow key={s.id} step={s} idea={idea} editable drag={drag} />}
            />

            {idea.status === "growing" && (
              <form className="add-step" onSubmit={submitStep}>
                <label htmlFor="new-step" className="sr-only">Add a step</label>
                <input
                  id="new-step"
                  className={`input ${suggestion ? "ai-placeholder" : ""}`}
                  value={newStep}
                  placeholder={suggestion ? suggestion.step : thinking ? "Thinking of a next step…" : "Add the next small step"}
                  onChange={(e) => { setNewStep(e.target.value); setSource("you"); }}
                  onKeyDown={(e) => {
                    if (e.key === "Tab" && !newStep && suggestion) { e.preventDefault(); setNewStep(suggestion.step); setSource("bloom"); setSourceBy(suggestion.source); setRemindAt(null); }
                  }}
                />
                <div className="add-step-actions">
                  <VoiceControls className="inline" label="voice typing for a new step" onText={(t) => { setNewStep((v) => appendSpoken(v, t)); setSource("you"); }} />
                  <button type="submit" className="btn btn-dark btn-sm">Add step</button>
                </div>
                {!newStep && suggestion && <p className="ghost"><AiBadge by={suggestion.source} /> The coloured text is a suggestion for your next step. <span className="kbd">Tab</span> to use it.</p>}
                {newStep && (
                  <div className="add-step-remind">
                    <span className="fine">{source === "bloom" && <><AiBadge by={sourceBy} /> Suggested · </>}Remind me</span>
                    <ReminderPicker idPrefix="add" value={remindAt} onChange={setRemindAt} suggested={source === "bloom" ? suggestion?.reminder : null} suggestedBy={suggestion?.source} />
                  </div>
                )}
              </form>
            )}

            {finished.length > 0 && (
              <>
                <h3 className="h3 muted">Done</h3>
                <ul className="steps">
                  {finished.map((s) => <StepRow key={s.id} step={s} idea={idea} />)}
                </ul>
              </>
            )}
          </section>

          <section className="card" aria-labelledby="mat-h">
            <h2 id="mat-h" className="h3">Materials</h2>
            <p className="sub">Photos, PDFs, voice memos and notes for this idea.</p>
            {materials.length > 0 && (
              <div className="material-grid small">
                {materials.map((m) => <MaterialCard key={m.id} m={m} />)}
              </div>
            )}
            <Uploader ideaId={idea.id} compact />
          </section>
        </div>
      </div>
      {blooming && <BloomMoment idea={idea} steps={data.steps} onClose={() => setBlooming(false)} />}
    </div>
  );
}
