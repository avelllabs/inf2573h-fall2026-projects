"use client";

import Link from "next/link";
import { useState } from "react";
import { AddToCalendar } from "./AddToCalendar";
import { AiBadge } from "./AiBadge";
import { ReminderPicker } from "./ReminderPicker";
import type { DragHandle } from "./SortableSteps";
import { formatWhen } from "@/lib/dates";
import { useBloom } from "@/lib/store";
import type { Idea, Step } from "@/lib/types";

type Props = { step: Step; idea?: Idea; showIdea?: boolean; editable?: boolean; drag?: DragHandle; note?: { text: string; warn?: boolean } };

export function StepRow({ step, idea, showIdea = false, editable = false, drag, note }: Props) {
  const { toggleStep, updateStep, deleteStep, notify } = useBloom();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(step.text);
  const overdue = !step.doneAt && step.remindAt && new Date(step.remindAt) < new Date();
  const canAddToCalendar = !step.doneAt && !!step.remindAt && !overdue;

  function toggle() {
    if (!step.doneAt && idea) notify(`Watered "${idea.title}"`, "One step closer. Your plant grew a little.", `/garden/${idea.id}`, "watered");
    toggleStep(step.id);
  }

  return (
    <li className={`step ${step.doneAt ? "done" : ""} ${drag?.dragging ? "is-dragging" : ""}`} data-step-id={step.id} data-sortable={drag ? "" : undefined}>
      {drag?.handle}
      <button type="button" className="check" onClick={toggle} aria-pressed={!!step.doneAt} aria-label={step.doneAt ? `Mark "${step.text}" as not done` : `Mark "${step.text}" as done`}>
        <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M4 10.5l4 4l8-9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <div className="step-body">
        {editing ? (
          <form
            className="step-edit"
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) updateStep(step.id, { text: text.trim(), source: text.trim() === step.text ? step.source : "you" });
              setEditing(false);
            }}
          >
            <label htmlFor={`edit-${step.id}`} className="sr-only">Step</label>
            <input id={`edit-${step.id}`} className="input" value={text} onChange={(e) => setText(e.target.value)} />
            <ReminderPicker idPrefix={`r-${step.id}`} value={step.remindAt ?? null} onChange={(iso) => updateStep(step.id, { remindAt: iso, notifiedAt: null })} />
            <div className="row">
              <button type="submit" className="btn btn-dark btn-sm">Done</button>
              <button type="button" className="link danger" onClick={() => deleteStep(step.id)}>Delete step</button>
            </div>
          </form>
        ) : (
          <>
            <div className="step-line">
              <span className="step-text">{step.text}</span>
              {step.remindAt && !step.doneAt && (
                <span className={`step-when ${overdue ? "is-late" : ""}`}>
                  {/* Late reminders get a clock as well as the colour, so they don't rely on colour alone */}
                  {overdue && (
                    <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true" className="tag-icon">
                      <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
                      <path d="M8 4.6V8l2.3 1.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  )}
                  {overdue && <span className="sr-only">Overdue: </span>}
                  {formatWhen(step.remindAt)}
                </span>
              )}
            </div>
            {((showIdea && idea) || step.source === "bloom" || editable || note || canAddToCalendar) && (
            <span className="step-meta">
              {showIdea && idea && <Link href={`/garden/${idea.id}`} className="tag tag-idea">{idea.title}</Link>}
              {step.source === "bloom" && (
                <span className="step-ai" title={step.suggestedBy === "rules" ? "Suggested by Bloom's simple rules, accepted by you" : "Suggested by AI, accepted by you"}>
                  <AiBadge by={step.suggestedBy} />
                </span>
              )}
              {editable && (
                <button type="button" className="link quiet" onClick={() => { setText(step.text); setEditing(true); }}>Edit</button>
              )}
              {canAddToCalendar && <AddToCalendar step={step} idea={idea} />}
            </span>
            )}
          </>
        )}
      </div>
    </li>
  );
}
