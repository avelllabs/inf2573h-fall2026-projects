"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AiBadge, Sparkle } from "@/components/AiBadge";
import { AddToCalendar } from "@/components/AddToCalendar";
import { AttachMaterials } from "@/components/AttachMaterials";
import { ReminderPicker } from "@/components/ReminderPicker";
import { appendSpoken, VoiceControls } from "@/components/VoiceControls";
import { breakdownsLeft, creditsResetDate, FREE_MONTHLY_BREAKDOWNS, spendBreakdown } from "@/lib/credits";
import { formatWhen } from "@/lib/dates";
import { titleFrom, useBloom } from "@/lib/store";
import { rulePlan } from "@/lib/suggest";
import type { Idea, Plan, StepSource, SuggestedBy } from "@/lib/types";
import { useSuggestion } from "@/lib/useSuggestion";
import { IDEA_NAME_MAX } from "@/lib/home";
import { WaterPlant } from "@/components/WaterPlant";

type Stage = "write" | "step" | "done";

export default function NewIdeaPage() {
  const { draft, setDraft, plantIdea, addStep, data, updateMaterial, updateSettings } = useBloom();
  const [stage, setStage] = useState<Stage>("write");
  const usedVoice = useRef(false);
  const [note, setNote] = useState(() => draft);
  const [step, setStep] = useState("");
  const [stepSource, setStepSource] = useState<StepSource>("you");
  const [stepBy, setStepBy] = useState<SuggestedBy | null>(null);
  const [remindAt, setRemindAt] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [planted, setPlanted] = useState<Idea | null>(null);
  const [attached, setAttached] = useState<string[]>([]);
  // "Break it into small steps": Bloom's proposed plan, which steps are ticked, and the ones kept for later
  const [plan, setPlan] = useState<(Plan & { forNote: string; outOfCredits?: boolean }) | null>(null);
  const [picked, setPicked] = useState<boolean[]>([]);
  const [planning, setPlanning] = useState(false);
  const [later, setLater] = useState<string[]>([]);
  const [laterBy, setLaterBy] = useState<SuggestedBy | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const stepRef = useRef<HTMLTextAreaElement>(null);
  const ideaCard = useRef<HTMLDivElement>(null);
  const stepCard = useRef<HTMLDivElement>(null);

  const aiLeft = breakdownsLeft(data.settings.aiCredits);
  // Asked while the idea is being written, so it's ready by the Next step screen. It's only shown there.
  const { suggestion, thinking } = useSuggestion(note, [], stage !== "done", 8, aiLeft > 0);

  useEffect(() => {
    if (draft) setDraft("");
  }, [draft, setDraft]);

  useEffect(() => {
    if (stage === "write") noteRef.current?.focus();
    if (stage === "step") stepRef.current?.focus();
  }, [stage]);

  function goToStep() {
    if (!note.trim()) {
      setError("Write a few words about the idea first.");
      return;
    }
    setError("");
    setStage("step");
  }

  async function breakDown() {
    // With no AI breakdowns left this month, Bloom's built-in rules answer instead
    if (aiLeft <= 0) {
      const steps = rulePlan(note);
      setPlan({ steps, source: "rules", forNote: note, outOfCredits: true });
      setPicked(steps.map(() => false));
      return;
    }
    setPlanning(true);
    let next: Plan;
    try {
      const res = await fetch("/api/breakdown", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idea: note }) });
      if (!res.ok) throw new Error("breakdown failed");
      next = (await res.json()) as Plan;
    } catch {
      next = { steps: rulePlan(note), source: "rules" };
    }
    // Only a real AI answer uses up a breakdown, not a fallback when the AI is unavailable
    if (next.source === "gemini") updateSettings({ aiCredits: spendBreakdown(data.settings.aiCredits) });
    setPlan({ ...next, forNote: note });
    // Nothing is ticked to start with: the person chooses what to keep
    setPicked(next.steps.map(() => false));
    setPlanning(false);
  }

  // With no next step yet, the first ticked step becomes it. A next step that's already there is never
  // replaced: the ticked steps join the later list instead. Duplicates are skipped either way.
  function applyPlan() {
    if (!plan) return;
    const chosen = plan.steps.filter((_, i) => picked[i]);
    if (!chosen.length) return;
    const current = step.trim();
    if (!current) {
      setStep(chosen[0]);
      setStepSource("bloom");
      setStepBy(plan.source);
    }
    const taken = new Set([current || chosen[0], ...later].map((t) => t.trim().toLowerCase()));
    const extra = (current ? chosen : chosen.slice(1)).filter((t) => !taken.has(t.trim().toLowerCase()));
    setLater((l) => [...l, ...extra]);
    setLaterBy(plan.source);
    setPlan(null);
    stepRef.current?.focus();
  }

  function finish(withStep: boolean) {
    const idea = plantIdea({
      note,
      inputMethod: usedVoice.current ? "voice" : "text",
      step: withStep && step.trim() ? { text: step, source: stepSource, remindAt, suggestedBy: stepBy } : null,
    });
    if (withStep && step.trim()) later.forEach((text) => addStep(idea.id, text, "bloom", null, laterBy));
    attached.forEach((id) => updateMaterial(id, { ideaId: idea.id }));
    setPlanted(idea);
    setStage("done");
  }

  function restart() {
    usedVoice.current = false;
    setNote("");
    setStep("");
    setStepSource("you");
    setRemindAt(null);
    setPlanted(null);
    setAttached([]);
    setPlan(null);
    setLater([]);
    setStepBy(null);
    setLaterBy(null);
    setStage("write");
  }

  // What was actually saved with the new idea (nothing if they skipped the step)
  const savedSteps = planted ? data.steps.filter((s) => s.ideaId === planted.id) : [];
  const firstSaved = savedSteps[0];
  const shownPlan = plan && plan.forNote === note ? plan : null;
  const pickedCount = picked.filter(Boolean).length;

  return (
    <div className="page narrow">
      <ol className="flow" aria-label="Planting steps">
        {(["write", "step", "done"] as Stage[]).map((s, i) => (
          <li key={s} className={stage === s ? "on" : ""}>
            <span>{i + 1}</span>
            {{ write: "Idea", step: "Next step", done: "Bud" }[s]}
          </li>
        ))}
      </ol>

      {stage === "write" && (
        <section className="capture">
          <h1 className="h1">What&apos;s the idea?</h1>
          <p className="sub">Half-formed is fine. Type it or say it.</p>
          <div className="paper" ref={ideaCard}>
            <label htmlFor="note" className="sr-only">Your idea</label>
            <textarea
              id="note"
              ref={noteRef}
              className="hand-input"
              rows={4}
              value={note}
              placeholder="make a tiny zine about my walks along the lake…"
              onChange={(e) => { setNote(e.target.value); setError(""); }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); goToStep(); }
              }}
            />
            <div className="paper-bar">
              <AttachMaterials selected={attached} onChange={setAttached} dropTarget={ideaCard} />
              <VoiceControls context="idea" label="voice typing for your idea" onText={(t) => { usedVoice.current = true; setNote((n) => appendSpoken(n, t)); }} />
            </div>
          </div>
          {note.trim().split("\n")[0].length > IDEA_NAME_MAX && (
            <p className="meta name-hint">Names are up to {IDEA_NAME_MAX} characters, so this idea will be called &ldquo;{titleFrom(note)}&rdquo;. The full text stays as its note, and you can rename it later.</p>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="row">
            <button type="button" className="btn btn-dark" onClick={goToStep}>Plant it</button>
            <span className="fine">⌘ Enter to plant</span>
          </div>
        </section>
      )}

      {stage === "step" && (
        <section className="capture">
          <button type="button" className="back" onClick={() => setStage("write")}><span aria-hidden="true">← </span>Back</button>
          <p className="eyebrow">Planted · {titleFrom(note)}</p>
          <h1 className="h1">What&apos;s the smallest next step?</h1>
          <p className="sub">Something you could do in 30 minutes or less.</p>
          <div className="paper" ref={stepCard}>
            <label htmlFor="step" className="sr-only">Next step</label>
            <textarea
              id="step"
              ref={stepRef}
              rows={1}
              className={`hand-input single ${suggestion ? "ai-placeholder" : ""}`}
              value={step}
              placeholder={suggestion?.step ?? "Write the first tiny step…"}
              onChange={(e) => { setStep(e.target.value); setStepSource("you"); }}
              onKeyDown={(e) => {
                if (e.key === "Tab" && !step && suggestion) { e.preventDefault(); setStep(suggestion.step); setStepSource("bloom"); setStepBy(suggestion.source); }
                if (e.key === "Enter") { e.preventDefault(); if (step.trim()) finish(true); }
              }}
            />
            <div className="ghost" aria-live="polite">
              {!step && thinking && !suggestion && <span className="ai-thinking"><AiBadge /> Thinking of a small first step…</span>}
              {!step && suggestion && (
                <span><AiBadge by={suggestion.source} /> The coloured text is a suggestion. <span className="kbd">Tab</span> to use it, or write your own.</span>
              )}
              {step && stepSource === "bloom" && <span><AiBadge by={stepBy} /> Suggested. Edit it so it fits you.</span>}
            </div>
            {later.length > 0 && (
              <div className="later-steps">
                <span className="field-label">Later steps {laterBy && <AiBadge by={laterBy} />}</span>
                <ol>
                  {later.map((t, i) => (
                    <li key={`${t}-${i}`}>
                      <span>{t}</span>
                      <button type="button" className="later-remove" aria-label={`Remove "${t}"`} onClick={() => setLater((l) => l.filter((_, j) => j !== i))}>×</button>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <div className="paper-bar">
              <AttachMaterials selected={attached} onChange={setAttached} dropTarget={stepCard} />
              {!shownPlan && (
                <button type="button" className="plan-btn" onClick={breakDown} disabled={planning}>
                  {aiLeft > 0 && <Sparkle size={14} />}
                  {planning ? "Breaking it down…" : later.length ? "Break it down again" : "Break it into small steps"}
                </button>
              )}
              <VoiceControls label="voice typing for your next step" onText={(t) => { setStep((v) => appendSpoken(v, t)); setStepSource("you"); }} />
            </div>
          </div>

          {shownPlan ? (
            <div className="plan-card ai-box" role="group" aria-labelledby="plan-h">
              <div className="plan-head">
                <strong id="plan-h"><AiBadge by={shownPlan.source} /> Small steps for this project</strong>
                <span className="meta">{step.trim() ? "Tick the ones you want. They'll wait in the project after your next step." : "Tick the ones you want. The first one you tick becomes your next step; the rest wait in the project."}</span>
              </div>
              <ol className="plan-list">
                {shownPlan.steps.map((t, i) => (
                  <li key={`${t}-${i}`}>
                    <label>
                      <input type="checkbox" checked={!!picked[i]} onChange={() => setPicked((p) => p.map((v, j) => (j === i ? !v : v)))} />
                      <span>{t}</span>
                    </label>
                  </li>
                ))}
              </ol>
              {shownPlan.source === "rules" && <p className="fine">{shownPlan.outOfCredits ? "You've used this month's AI breakdowns, so these are basic suggestions." : "The AI isn't connected, so these come from Bloom's simple rules."} Edit them to fit your project.</p>}
              <div className="row">
                <button type="button" className="btn btn-dark btn-sm" onClick={applyPlan} disabled={!pickedCount}>
                  {pickedCount ? `Use ${pickedCount} ${pickedCount === 1 ? "step" : "steps"}` : "Tick the steps you want"}
                </button>
                <button type="button" className="link quiet" onClick={() => setPlan(null)}>None of these</button>
              </div>
            </div>
          ) : (
            <p className="meta step-credits">
              {aiLeft > 0
                ? `${aiLeft} of ${FREE_MONTHLY_BREAKDOWNS} AI breakdowns left this month`
                : `You've used this month's AI breakdowns. You'll get basic suggestions until ${creditsResetDate()}.`}
            </p>
          )}

          {step.trim() && (
            <section className="card step-remind" aria-labelledby="remind-h">
              <h2 id="remind-h" className="section-title">When should Bloom remind you?</h2>
              <p className="sub">One gentle nudge. You can skip it.</p>
              <ReminderPicker idPrefix="new" value={remindAt} onChange={setRemindAt} suggested={suggestion?.reminder ?? null} suggestedBy={suggestion?.source} />
            </section>
          )}

          <div className="row">
            <button type="button" className="btn btn-dark" onClick={() => (step.trim() ? finish(true) : stepRef.current?.focus())}>Save</button>
            <button type="button" className="link quiet" onClick={() => finish(false)}>Skip for now</button>
          </div>
        </section>
      )}

      {stage === "done" && planted && (
        <section className="capture done">
          <div className="grow-in">
            <WaterPlant idea={planted} steps={data.steps} size={190} />
          </div>
          <h1 className="h1">Your idea buds</h1>
          <p className="hand big">{planted.title}</p>
          {(firstSaved || attached.length > 0) && (
            <dl className="bud-summary">
              {firstSaved && (
                <>
                  <div>
                    <dt>Next step</dt>
                    <dd>{firstSaved.text}{firstSaved.source === "bloom" && <AiBadge by={firstSaved.suggestedBy} />}</dd>
                  </div>
                  <div>
                    <dt>Reminder</dt>
                    <dd>
                      {firstSaved.remindAt ? formatWhen(firstSaved.remindAt) : "None"}
                      {firstSaved.remindAt && new Date(firstSaved.remindAt) > new Date() && <AddToCalendar step={firstSaved} idea={planted} />}
                    </dd>
                  </div>
                </>
              )}
              {savedSteps.length > 1 && (
                <div>
                  <dt>Later</dt>
                  <dd>{savedSteps.length - 1} more {savedSteps.length === 2 ? "step" : "steps"} saved in the project</dd>
                </div>
              )}
              {attached.length > 0 && (
                <div>
                  <dt>Materials</dt>
                  <dd>{attached.map((id) => data.materials.find((m) => m.id === id)?.name).filter(Boolean).join(", ")}</dd>
                </div>
              )}
            </dl>
          )}
          <div className="row center">
            <Link href={`/garden/${planted.id}`} className="btn btn-dark">See it in your garden</Link>
            <button type="button" className="btn btn-ghost" onClick={restart}>Plant another</button>
          </div>
        </section>
      )}
    </div>
  );
}
