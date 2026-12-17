import { after } from "next/server";
import { askGeminiDetailed, type GeminiAnswer } from "@/lib/gemini";
import { suggestPrompt } from "@/lib/ai-prompts";
import { clientPlatform, evalContext, generationEvents, sendTraceEvents, suggestChecks } from "@/lib/ai-trace";
import { ruleSuggestion } from "@/lib/suggest";
import type { ReminderPreset, Suggestion } from "@/lib/types";

// Suggests one small next step and when to be reminded.
// Uses Gemini when GEMINI_API_KEY is set in .env.local; otherwise uses the built-in rules.
// Each request leaves one AI trace (metadata only, unless it is a synthetic evaluation; see lib/ai-trace.ts).
const PRESETS: ReminderPreset[] = ["tonight", "tomorrow", "weekend"];

function fromGemini(answer: GeminiAnswer): Suggestion | null {
  const parsed = answer.value as { step?: unknown; reminder?: unknown; reason?: unknown } | null;
  if (!parsed || typeof parsed.step !== "string" || !parsed.step.trim()) return null;
  return {
    // Steps read like list items, so drop a trailing full stop (the UI adds its own punctuation)
    step: parsed.step.trim().replace(/[.。]+$/, "").slice(0, 120),
    reminder: PRESETS.includes(parsed.reminder as ReminderPreset) ? (parsed.reminder as ReminderPreset) : "tonight",
    reason: typeof parsed.reason === "string" ? parsed.reason.slice(0, 120) : "",
    source: "gemini",
  };
}

export async function POST(request: Request) {
  const started = Date.now();
  let idea = "";
  let existing: string[] = [];
  try {
    const body = await request.json();
    idea = String(body.idea ?? "").slice(0, 1000);
    existing = Array.isArray(body.existing) ? body.existing.map(String).slice(0, 20) : [];
  } catch {
    return Response.json({ error: "Send JSON with an idea" }, { status: 400 });
  }
  if (!idea.trim()) return Response.json({ error: "Idea is empty" }, { status: 400 });

  const prompt = suggestPrompt(idea, existing);
  const gemini = await askGeminiDetailed(prompt);
  let ai: Suggestion | null = null;
  try {
    ai = fromGemini(gemini);
  } catch {
    // Fall through to the rules
  }
  const answer = ai ?? ruleSuggestion(idea, existing);
  const ev = evalContext(request);
  const platform = clientPlatform(request);
  after(() => sendTraceEvents(generationEvents({
    feature: "suggest_step",
    traceId: crypto.randomUUID(),
    platform,
    eval: ev,
    prompt,
    input: { idea, existing },
    gemini,
    output: { ...answer },
    source: answer.source,
    fallbackReason: ai ? null : gemini.failure ?? "unusable",
    checks: suggestChecks(answer.step, existing, answer.reminder),
    totalMs: Date.now() - started,
  })));
  return Response.json(answer);
}
