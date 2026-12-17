"use client";

import posthog from "posthog-js/no-external";
import { STUDY_SURVEY } from "./study-survey-config";
import { nextSurveyProgress, surveyProgressComplete, type SurveyProgress, participationKey, surveyDoneKey, surveyProgressKey, type SurveyEventName } from "./study-survey";
import type { TaskProperties } from "./task-events";

let owner: string | null = null;
let candidate: string | null = null;
const listeners = new Set<() => void>();
const shown = new Set<string>();
// While the bloom moment is on screen the ratings wait, then open as soon as it closes
let held = false;
export function holdSurvey(value: boolean) {
  held = value;
  listeners.forEach((listener) => listener());
}
function publish(value: string | null) {
  if (value === candidate) return;
  candidate = value;
  listeners.forEach((listener) => listener());
}
export function subscribeSurvey(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function surveySnapshot() { return held ? null : candidate; }
export function setSurveyOwner(value: string | null) {
  const changed = owner !== value;
  if (changed) publish(null);
  owner = value;
  if (changed && value) observeStudyTask("restore", {}, value);
}
export function setSurveyParticipation(value: boolean, id: string) {
  try { localStorage.setItem(participationKey(id), JSON.stringify(value)); } catch { /* No survey when storage is unavailable. */ }
  if (!value) publish(null);
}
export function canAnswerSurvey(id: string): boolean {
  try {
    return owner === id && id !== "demo" && posthog.is_capturing() && posthog.get_distinct_id() === id &&
      localStorage.getItem(participationKey(id)) === "true" && localStorage.getItem(surveyDoneKey(id)) !== "sent";
  } catch { return false; }
}
export function observeStudyTask(name: string, properties: TaskProperties, id: string) {
  if (!canAnswerSurvey(id)) return;
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(surveyProgressKey(id)) || "{}");
    const progress: SurveyProgress = Object.fromEntries(Object.entries(saved && typeof saved === "object" ? saved : {})
      .filter(([key, value]) => /^[0-9a-f-]{36}$/i.test(key) && value && typeof value === "object" &&
        ["confirmed"].every((field) => typeof (value as Record<string, unknown>)[field] === "boolean")));
    const next = nextSurveyProgress(progress, name, properties);
    sessionStorage.setItem(surveyProgressKey(id), JSON.stringify(next));
    if (surveyProgressComplete(next)) publish(id);
  } catch { /* Optional feedback must not affect app actions. */ }
}
export function captureSurvey(name: SurveyEventName, id: string, submissionId: string, answers?: readonly number[]) {
  if (!canAnswerSurvey(id)) return false;
  const properties: Record<string, unknown> = { $survey_id: STUDY_SURVEY.id, $survey_submission_id: submissionId, session_mode: "account" };
  if (answers) STUDY_SURVEY.questions.forEach((question, i) => { properties[`$survey_response_${question.id}`] = answers[i]; });
  try { return !!posthog.capture(name, properties, { send_instantly: true, ...(name === "survey sent" ? { uuid: submissionId } : {}) }); } catch { return false; }
}
export function captureSurveyShown(id: string, submissionId: string) {
  const key = `${id}:${submissionId}`;
  if (!shown.has(key) && captureSurvey("survey shown", id, submissionId)) shown.add(key);
}
export function finishSurvey(id: string, status: "sent") {
  try { localStorage.setItem(surveyDoneKey(id), status); } catch { /* This visit still dismisses the survey. */ }
  publish(null);
}
export async function surveyIsLive(signal: AbortSignal): Promise<boolean> {
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
  if (!host || !token) return false;
  try {
    const url = new URL("/api/surveys/", host);
    url.searchParams.set("token", token);
    const response = await fetch(url, { signal, credentials: "omit", cache: "no-store" });
    if (!response.ok) return false;
    const data = await response.json();
    return Array.isArray(data.surveys) && data.surveys.some((survey: { id?: string; type?: string; archived?: boolean; start_date?: string; end_date?: string; questions?: { id?: string; question?: string; type?: string; scale?: number }[] }) =>
      survey.id === STUDY_SURVEY.id && survey.type === "api" && !survey.archived && !!survey.start_date &&
      Array.isArray(survey.questions) && survey.questions.length === STUDY_SURVEY.questions.length &&
      survey.questions.every((question, index) => question.id === STUDY_SURVEY.questions[index].id &&
        question.question === STUDY_SURVEY.questions[index].question && question.type === "rating" && question.scale === 7) &&
      new Date(survey.start_date).getTime() <= Date.now() && (!survey.end_date || new Date(survey.end_date).getTime() > Date.now()));
  } catch { return false; }
}
