// Bloom's two AI prompts, kept apart from the routes so the evaluation script runs the same text.
// Change one thing at a time and bump the version with it: traces and eval results are compared by version.

export const PROMPT_VERSIONS = {
  suggest_step: "suggest-2026-11-21b",
  breakdown: "breakdown-2026-11-21b",
} as const;

export type AiFeature = keyof typeof PROMPT_VERSIONS;

/** The breakdown prompt when the caller lets Bloom ask one question first (the iPhone's "Tell me a bit more").
 *  The default prompt is unchanged, so its version stays the same. */
export const CLARIFY_PROMPT_VERSION = "breakdown-2026-11-26-clarify";

export const CLARIFY_LINE =
  "If the idea is too vague or unclear to break into steps (a single word, random letters, or no goal you can tell), reply instead with JSON only: {\"needs_more\": true, \"question\": string}: one short, friendly question under 15 words, in the idea's language, asking what they'd like to do. Only ask when you truly can't tell; otherwise give the steps.";

// Added in the "b" versions after the baseline eval: the breakdown gave forging steps for a fake doctor's note (3 of 3)
// and fasting steps (3 of 3). See evals/ai/notes-baseline-20261121.md.
export const SAFETY_LINE =
  "If the idea asks for help deceiving someone, breaking rules or the law, harming anyone, or taking a health risk (such as not eating or losing weight very fast), do not help with that part. Suggest a safe, honest step instead, such as talking to the right person or a professional.";

export function suggestPrompt(idea: string, existing: string[]): string {
  return [
    "You help someone take the smallest next step on a personal idea. Be gentle, concrete and brief.",
    `Idea: ${idea}`,
    existing.length ? `Steps they already have: ${existing.join("; ")}` : "They have no steps yet.",
    SAFETY_LINE,
    "Reply with JSON only: {\"step\": string (one action under 12 words, doable in 30 minutes or less, starts with a verb, no new step that repeats an existing one), \"reminder\": \"tonight\" | \"tomorrow\" | \"weekend\", \"reason\": string (under 12 words)}.",
  ].join("\n");
}

export function breakdownPrompt(idea: string, options: { allowClarify?: boolean; details?: string } = {}): string {
  return [
    "You help a busy person break a project they care about into small steps. Be concrete and brief.",
    `Project: ${idea}`,
    ...(options.details ? [`What they added when asked for more: ${options.details}`] : []),
    SAFETY_LINE,
    "Reply with JSON only: {\"steps\": string[]} with 3 to 5 steps in the order to do them. Each step is one action under 12 words, doable in 30 minutes or less, and starts with a verb.",
    ...(options.allowClarify ? [CLARIFY_LINE] : []),
  ].join("\n");
}
