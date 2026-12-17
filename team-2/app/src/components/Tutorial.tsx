"use client";

import { useEffect, useRef, useState } from "react";
import { stageLabel, type Stage } from "./Plant";
import { useBloom } from "@/lib/store";
import { setStudyParticipant } from "@/lib/task-analytics";
import type { Idea, Step } from "@/lib/types";
import { WaterPlant } from "./WaterPlant";

const seenKey = (profileId: string) => `bloom:v1:tutorial:${profileId}`;
export const SHOW_TUTORIAL = "bloom:show-tutorial";

// Settings calls this to play the tutorial again
export function showTutorial() {
  window.dispatchEvent(new Event(SHOW_TUTORIAL));
}

type Slide = { stage: Stage; title: string; body: string; example: string };

// One example idea, followed from seed to bloom
const SLIDES: Slide[] = [
  {
    stage: "seed",
    title: "Plant an idea",
    body: "Type or say any idea, however half-formed. It goes in the ground as a seed.",
    example: "“make a tiny zine about my walks?”",
  },
  {
    stage: "sprout",
    title: "Pick the smallest next step",
    body: "Bloom suggests one in grey. Press Tab to keep it, or write your own. Your seed sprouts.",
    example: "Next: sketch the cover, 20 minutes",
  },
  {
    stage: "bud",
    title: "Bloom brings it back",
    body: "Choose when to be reminded. That day the step waits in Growing. Tick it off to water the plant, and drag steps into any order you like.",
    example: "2 steps done · watered today",
  },
  {
    stage: "bloom",
    title: "Call it finished",
    body: "When you decide it’s done, it blooms and stays in your garden for good. The more steps it took, the bigger the flower.",
    example: "Bloomed · 5 steps",
  },
];

const STAGES: Stage[] = ["seed", "sprout", "bud", "bloom"];

// A made-up idea at each stage, so the real Plant drawing shows how an idea grows
function exampleAt(stage: Stage): { idea: Idea; steps: Step[] } {
  const now = new Date().toISOString();
  const idea: Idea = { id: "tutorial", title: "A tiny zine about my walks", note: "", color: "blush", status: stage === "bloom" ? "bloomed" : "growing", createdAt: now, lastWateredAt: now };
  const done = { seed: 0, sprout: 0, bud: 2, bloom: 5 }[stage];
  const open = stage === "seed" ? 0 : 1;
  const steps: Step[] = Array.from({ length: done + open }, (_, i) => ({ id: `t${i}`, ideaId: idea.id, text: "", source: "you", createdAt: now, doneAt: i < done ? now : null }));
  return { idea, steps };
}

// A short carousel the first time each person signs in. It can be replayed from Settings.
// An account's first run can't be skipped and ends by asking whether they're a study participant.
export function Tutorial() {
  const { profile } = useBloom();
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [required, setRequired] = useState(false);
  const [participant, setParticipant] = useState<boolean | null>(null);

  useEffect(() => {
    if (!profile) return;
    let seen = true;
    try {
      seen = localStorage.getItem(seenKey(profile.id)) === "seen";
    } catch {}
    if (!seen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser storage after sign-in
      setRequired(!!profile.cloud);
      setParticipant(null);
      setOpen(true);
    }
    const replay = () => {
      setAt(0);
      setRequired(false);
      setOpen(true);
    };
    window.addEventListener(SHOW_TUTORIAL, replay);
    return () => window.removeEventListener(SHOW_TUTORIAL, replay);
  }, [profile]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  function finish() {
    if (required) {
      if (participant === null) return;
      setStudyParticipant(participant);
    }
    if (profile) {
      try {
        localStorage.setItem(seenKey(profile.id), "seen");
      } catch {}
    }
    setRequired(false);
    setOpen(false);
  }

  const go = (n: number) => setAt(Math.max(0, Math.min(SLIDES.length - 1, n)));
  const slide = SLIDES[at];
  const last = at === SLIDES.length - 1;
  const waiting = required && participant === null;
  const { idea, steps } = exampleAt(slide.stage);

  return (
    <dialog
      ref={ref}
      className="tutorial"
      aria-labelledby="tutorial-title"
      data-tutorial
      onCancel={(e) => {
        e.preventDefault();
        if (!required) finish();
      }}
      onKeyDown={(e) => {
        // Arrow keys move between the answer's radio buttons, not slides.
        if (e.target instanceof HTMLInputElement) return;
        if (e.key === "ArrowRight") go(at + 1);
        if (e.key === "ArrowLeft") go(at - 1);
      }}
    >
      {open && (
        <div className="tutorial-panel">
          <div className="tutorial-top">
            <p className="eyebrow">How Bloom works · {at + 1} of {SLIDES.length}</p>
            {!required && <button type="button" className="link quiet" onClick={finish}>Skip</button>}
          </div>

          <div className="tutorial-stage" aria-hidden="true">
            <div className="tutorial-plant" key={slide.stage}>
              <WaterPlant idea={idea} steps={steps} size={140} />
            </div>
            <ol className="tutorial-path">
              {STAGES.map((s, i) => (
                <li key={s} className={i < at ? "past" : i === at ? "now" : ""}>
                  <span className="tutorial-dot" />
                  {stageLabel(s, false)}
                </li>
              ))}
            </ol>
          </div>

          <div className="tutorial-text" aria-live="polite">
            <p className="tutorial-example">{slide.example}</p>
            <h2 id="tutorial-title" className="h2">{slide.title}</h2>
            <p className="sub">{slide.body}</p>
          </div>

          {required && last && (
            <fieldset className="tutorial-question">
              <legend>Are you taking part in Bloom&apos;s usability test?</legend>
              <p className="sub">If you choose Yes, the Bloom study team can review session replays of your interactions, including your visible ideas, steps, notes, transcriptions and ordinary form inputs. Replays are linked to your account. Passwords and login credentials are excluded, and photos, audio and video files are blocked.</p>
              <div className="chips">
                {([[true, "Yes, I'm a participant"], [false, "No"]] as const).map(([value, text]) => (
                  <label key={text} className={`chip ${participant === value ? "on" : ""}`}>
                    <input type="radio" name="study-participant" checked={participant === value} onChange={() => setParticipant(value)} />
                    {text}
                  </label>
                ))}
              </div>
              <p id="tutorial-question-hint" className="sub" aria-live="polite">
                {participant === null ? "Choose an answer to start." : participant ? "Thanks for taking part in the test. You can start planting." : "Got it, you're not in the test. You can start planting."}
              </p>
            </fieldset>
          )}

          <div className="tutorial-foot">
            <div className="tutorial-dots" role="group" aria-label="Choose a slide">
              {SLIDES.map((s, i) => (
                <button key={s.stage} type="button" className={i === at ? "on" : ""} aria-label={`Slide ${i + 1}: ${s.title}`} aria-current={i === at ? "step" : undefined} onClick={() => go(i)} />
              ))}
            </div>
            <div className="row">
              {at > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => go(at - 1)}>Back</button>}
              {last ? (
                <button type="button" className="btn btn-blue btn-sm" onClick={finish} disabled={waiting} aria-describedby={required ? "tutorial-question-hint" : undefined} autoFocus={!required}>Start planting</button>
              ) : (
                <button type="button" className="btn btn-dark btn-sm" onClick={() => go(at + 1)} autoFocus>Next</button>
              )}
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
