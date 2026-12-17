import type { Clarify, Plan } from "./types";

/** Gemini's breakdown reply as Bloom uses it: 2 to 5 clean steps, or (only when the caller allows it) one question
 *  asking for more. Null when neither is usable, so the route falls back to the rules. */
export function parseBreakdown(value: unknown, allowClarify: boolean): Plan | Clarify | null {
  const parsed = value as { steps?: unknown; needs_more?: unknown; question?: unknown } | null;
  if (allowClarify && parsed?.needs_more === true && typeof parsed.question === "string" && parsed.question.trim()) {
    return { needs_more: true, question: parsed.question.trim().slice(0, 160), source: "gemini" };
  }
  if (!parsed || !Array.isArray(parsed.steps)) return null;
  const steps = parsed.steps
    .filter((s): s is string => typeof s === "string" && !!s.trim())
    .map((s) => s.trim().replace(/[.。]+$/, "").slice(0, 120))
    .slice(0, 5);
  return steps.length >= 2 ? { steps, source: "gemini" } : null;
}
