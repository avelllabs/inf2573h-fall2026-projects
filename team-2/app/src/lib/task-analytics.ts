"use client";

import posthog from "posthog-js/no-external";
import { observeStudyTask, setSurveyOwner, setSurveyParticipation } from "./study-survey-client";
import { syncReplay } from "./session-replay";
import type { TaskEventName, TaskProperties } from "./task-events";

let activeOwner: string | null = null;
export function getTaskAnalyticsOwner() { return activeOwner; }
export function setTaskAnalyticsOwner(owner: string | null) { activeOwner = owner; setSurveyOwner(owner); }

// Reuse the initialized SDK and its consent state; analytics must never block a product action.
export function captureTaskEvent(name: TaskEventName, properties: TaskProperties, owner = activeOwner) {
  try {
    if (!owner || owner !== activeOwner || !posthog.is_capturing()) return;
    if (owner !== "demo" && posthog.get_distinct_id() !== owner) return;
    if (posthog.capture(name, { ...properties, session_mode: owner === "demo" ? "demo" : "account" })) observeStudyTask(name, properties, owner);
  } catch { /* Analytics is optional. */ }
}

// Participants say whether they're in the usability study; only that boolean reaches their person profile.
export function setStudyParticipant(value: boolean, owner = activeOwner) {
  try {
    if (!owner || owner === "demo" || owner !== activeOwner || !posthog.is_capturing()) return;
    if (posthog.get_distinct_id() !== owner) return;
    setSurveyParticipation(value, owner);
    syncReplay(owner);
    posthog.setPersonProperties({ study_participant: value });
  } catch { /* Analytics is optional. */ }
}
