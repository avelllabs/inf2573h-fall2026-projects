import { after } from "next/server";
import { askGeminiDetailed } from "@/lib/gemini";
import { parseBreakdown } from "@/lib/breakdown-answer";
import { breakdownPrompt, CLARIFY_PROMPT_VERSION } from "@/lib/ai-prompts";
import { clarifyChecks, clientPlatform, evalContext, generationEvents, planChecks, sendTraceEvents } from "@/lib/ai-trace";
import { rulePlan } from "@/lib/suggest";
import type { Clarify, Plan } from "@/lib/types";

// Breaks a project into 3 to 5 small steps, in order. Uses Gemini when GEMINI_API_KEY is set;
// otherwise, or if Gemini fails, uses the built-in rules. Nothing is saved here: the person picks the steps.
// Each request leaves one AI trace (metadata only, unless it is a synthetic evaluation; see lib/ai-trace.ts).
// With `allowClarify: true` (the iPhone app's "Tell me a bit more"), a vague idea may get one question instead:
// {needs_more: true, question}. The answer comes back as `details` with allowClarify off, so Bloom asks only once.
// Callers that don't send allowClarify (the web, older iPhone builds) get exactly what they got before.
export async function POST(request: Request) {
  const started = Date.now();
  let idea = "";
  let details = "";
  let allowClarify = false;
  try {
    const body = await request.json();
    idea = String(body.idea ?? "").slice(0, 1000);
    details = typeof body.details === "string" ? body.details.trim().slice(0, 500) : "";
    allowClarify = body.allowClarify === true && !details;
  } catch {
    return Response.json({ error: "Send JSON with an idea" }, { status: 400 });
  }
  if (!idea.trim()) return Response.json({ error: "Idea is empty" }, { status: 400 });

  const prompt = breakdownPrompt(idea, { allowClarify, details });
  const gemini = await askGeminiDetailed(prompt);
  const ai = parseBreakdown(gemini.value, allowClarify);
  const plan: Plan | Clarify = ai ?? { steps: rulePlan(details ? `${idea} ${details}` : idea), source: "rules" };
  const clarify = "needs_more" in plan;
  const ev = evalContext(request);
  const platform = clientPlatform(request);
  after(() => sendTraceEvents(generationEvents({
    feature: "breakdown",
    traceId: crypto.randomUUID(),
    platform,
    eval: ev,
    prompt,
    input: details ? { idea, details } : { idea },
    gemini,
    output: { ...plan },
    source: plan.source,
    fallbackReason: ai ? null : gemini.failure ?? "unusable",
    checks: clarify ? clarifyChecks(plan.question) : planChecks(plan.steps),
    totalMs: Date.now() - started,
    outcome: clarify ? "clarify" : "steps",
    ...(allowClarify || details ? { promptVersion: CLARIFY_PROMPT_VERSION } : {}),
  })));
  return Response.json(plan);
}
