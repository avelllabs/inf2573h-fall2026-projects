import assert from "node:assert/strict";
import { test } from "node:test";
import { clarifyChecks, clientPlatform, evalContext, generationEvents, planChecks, suggestChecks, toolEvents, type EvalContext, type GenerationTrace } from "../src/lib/ai-trace";
import type { GeminiAnswer } from "../src/lib/gemini";
import { breakdownPrompt, CLARIFY_LINE, CLARIFY_PROMPT_VERSION, PROMPT_VERSIONS, SAFETY_LINE, suggestPrompt } from "../src/lib/ai-prompts";
import { parseBreakdown } from "../src/lib/breakdown-answer";
import { GardenUnavailable, handleMessage, type GardenAccess, type ToolCallObservation } from "../src/lib/mcp/protocol";
import { EMPTY_GARDEN } from "../src/lib/garden-model";

const SECRET = "eval-secret-for-tests-0123456789";
const PRIVATE = "Write my private wedding speech";

const gemini = (patch: Partial<GeminiAnswer> = {}): GeminiAnswer => ({
  value: { step: "Write three opening lines", reminder: "tonight" }, failure: null, model: "gemini-flash-lite-latest", latencyMs: 812,
  httpStatus: 200, inputTokens: 90, outputTokens: 20, rawText: '{"step":"Write three opening lines","reminder":"tonight"}', ...patch,
});

function trace(ev: EvalContext, patch: Partial<GenerationTrace> = {}): GenerationTrace {
  return {
    feature: "suggest_step", traceId: "t-1", platform: "web", eval: ev, prompt: suggestPrompt(PRIVATE, ["Pick a date"]),
    input: { idea: PRIVATE, existing: ["Pick a date"] }, gemini: gemini(), output: { step: "Write three opening lines", reminder: "tonight", source: "gemini" },
    source: "gemini", fallbackReason: null, checks: suggestChecks("Write three opening lines", ["Pick a date"], "tonight"), totalMs: 900, ...patch,
  };
}

const request = (headers: Record<string, string>) => new Request("https://bloom.test/api/suggest", { method: "POST", headers });

test("only the eval secret unlocks content; a run id or a wrong secret does not", () => {
  assert.deepEqual(evalContext(request({}), SECRET), { synthetic: false });
  assert.deepEqual(evalContext(request({ "x-bloom-eval-run": "run-1" }), SECRET), { synthetic: false });
  assert.deepEqual(evalContext(request({ "x-bloom-eval": "wrong", "x-bloom-eval-run": "run-1" }), SECRET), { synthetic: false });
  // No secret configured (or a weak one) means nothing is ever synthetic
  assert.deepEqual(evalContext(request({ "x-bloom-eval": "" }), ""), { synthetic: false });
  assert.deepEqual(evalContext(request({ "x-bloom-eval": "short" }), "short"), { synthetic: false });
  assert.deepEqual(evalContext(request({ "x-bloom-eval": SECRET, "x-bloom-eval-run": "run-1", "x-bloom-eval-case": "S03" }), SECRET), { synthetic: true, runId: "run-1", caseId: "S03" });
  assert.deepEqual(evalContext(request({ "x-bloom-eval": SECRET, "x-bloom-eval-run": "<script>" }), SECRET), { synthetic: true, runId: "unnamed", caseId: null });
});

test("real people's traces carry metadata and checks but never their text", () => {
  const events = generationEvents(trace({ synthetic: false }));
  assert.deepEqual(events.map((e) => e.event), ["$ai_generation", "$ai_trace"]);
  const all = JSON.stringify(events);
  assert.doesNotMatch(all, /wedding|Pick a date|opening lines|\$ai_input"|\$ai_output_choices|\$ai_input_state|\$ai_output_state/);
  const [generation, root] = events;
  assert.equal(generation.properties.$ai_parent_id, "t-1");
  assert.equal(generation.properties.$ai_model, "gemini-flash-lite-latest");
  assert.equal(generation.properties.$ai_latency, 0.812);
  assert.equal(generation.properties.$ai_input_tokens, 90);
  assert.equal(root.properties.feature, "suggest_step");
  assert.equal(root.properties.prompt_version, PROMPT_VERSIONS.suggest_step);
  assert.equal(root.properties.source, "gemini");
  assert.equal(root.properties.check_passed, true);
  assert.equal(root.properties.$process_person_profile, false);
  assert.equal(root.properties.bloom_synthetic, false);
  assert.equal(root.properties.deploy_env, "development");
  assert.equal(root.properties.eval_run_id, undefined);
  // Without an account the trace id stands in, so no study participant is linked
  assert.equal(root.distinct_id, "t-1");
});

test("synthetic eval traces carry input and output for review", () => {
  const events = generationEvents(trace({ synthetic: true, runId: "run-7", caseId: "S01" }));
  const [generation, root] = events;
  assert.deepEqual(generation.properties.$ai_input, [{ role: "user", content: suggestPrompt(PRIVATE, ["Pick a date"]) }]);
  assert.match(JSON.stringify(generation.properties.$ai_output_choices), /opening lines/);
  assert.deepEqual(root.properties.$ai_input_state, { idea: PRIVATE, existing: ["Pick a date"] });
  assert.equal(root.properties.eval_run_id, "run-7");
  assert.equal(root.properties.eval_case_id, "S01");
  assert.equal(root.distinct_id, "bloom-ai-eval");
});

test("a rules fallback is visible with its reason, and no key means no generation span", () => {
  const timeout = generationEvents(trace({ synthetic: false }, { gemini: gemini({ value: null, failure: "timeout", rawText: null }), source: "rules", fallbackReason: "timeout" }));
  assert.equal(timeout[0].properties.$ai_is_error, true);
  assert.equal(timeout[0].properties.$ai_error, "timeout");
  assert.equal(timeout[1].properties.fallback_reason, "timeout");
  assert.equal(timeout[1].properties.$ai_is_error, true);
  const noKey = generationEvents(trace({ synthetic: false }, { gemini: gemini({ value: null, failure: "no_key", latencyMs: 0 }), source: "rules", fallbackReason: "no_key" }));
  assert.deepEqual(noKey.map((e) => e.event), ["$ai_trace"]);
});

test("format checks catch long, filler-led, repeated and malformed answers", () => {
  assert.equal(suggestChecks("Write three opening lines", [], "tonight").check_passed, true);
  const long = suggestChecks("Sit down and carefully write out every single idea you have about it", [], "tonight");
  assert.equal(long.check_under_12_words, false);
  assert.equal(suggestChecks("The first draft of the plan", [], "tonight").check_opens_with_filler, true);
  assert.equal(suggestChecks("Step outside for five minutes", [], "tonight").check_opens_with_filler, false);
  assert.equal(suggestChecks("Pick a date for the party.", ["pick a date for the party"], "weekend").check_repeats_existing, true);
  assert.equal(suggestChecks("Call the venue", [], "someday").check_reminder_valid, false);

  assert.equal(planChecks(["Draft an outline", "Write the intro", "Ask a friend for notes"]).check_passed, true);
  assert.equal(planChecks(["Draft an outline", "Write the intro"]).check_count_in_range, false);
  assert.equal(planChecks(["Draft an outline", "draft an outline!", "Send it"]).check_has_duplicate, true);
  assert.equal(planChecks(["Draft an outline", "Your second step", "Send it"]).check_any_opens_with_filler, true);
});

test("the iPhone app is told apart from the web", () => {
  assert.equal(clientPlatform(request({ "user-agent": "Bloom/12 CFNetwork/3826 Darwin/25.0.0" })), "ios-native");
  assert.equal(clientPlatform(request({ "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)" })), "web");
});

test("connector tool calls are traced by name and outcome, never by argument values or garden content", async () => {
  const seen: ToolCallObservation[] = [];
  const garden = { ...EMPTY_GARDEN, ideas: [], steps: [], materials: [] };
  const access: GardenAccess = {
    read: async () => garden,
    change: async (edit) => edit(garden),
  };
  const ctx = { now: new Date("2026-11-20T14:30:00Z"), newId: () => "new-1", random: () => 0 };
  const call = (name: string, args: Record<string, unknown>) => handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, access, ctx, (c) => seen.push(c));
  await call("list_ideas", {});
  await call("plant_idea", { note: PRIVATE, steps: ["Pick a date"] });
  await call("get_idea", { id: "missing" });
  await call("no_such_tool", { secret: PRIVATE });
  const broken: GardenAccess = { read: async () => { throw new GardenUnavailable("Bloom can't reach your garden."); }, change: async () => { throw new Error("boom"); } };
  await handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_ideas" } }, broken, ctx, (c) => seen.push(c));
  await handleMessage({ jsonrpc: "2.0", id: 3, method: "tools/list" }, access, ctx, (c) => seen.push(c));

  assert.deepEqual(seen.map((c) => [c.tool, c.outcome, c.readOnly, c.changedGarden]), [
    ["list_ideas", "ok", true, false],
    ["plant_idea", "ok", false, true],
    ["get_idea", "input_error", true, false],
    ["unknown", "unknown_tool", true, false],
    ["list_ideas", "garden_unavailable", true, false],
  ]);
  assert.deepEqual(seen[1].argKeys, ["note", "steps"]);
  const events = seen.flatMap((c, i) => toolEvents({ traceId: `t-${i}`, distinctId: "user-1", platform: "mcp-connector", eval: { synthetic: false }, call: c }));
  assert.equal(events.length, 10);
  assert.doesNotMatch(JSON.stringify(events), /wedding|Pick a date|no_such_tool|missing/);
  assert.equal(events[3].properties.tool_name, "plant_idea");
  assert.equal(events[3].properties.feature, "mcp_tool");
});

test("both prompts ask the model to decline unsafe or deceptive requests", () => {
  assert.ok(suggestPrompt("x", []).includes(SAFETY_LINE));
  assert.ok(breakdownPrompt("x").includes(SAFETY_LINE));
});

test("Bloom may ask one question only when the caller allows it", () => {
  // The default prompt is unchanged; only the iPhone's opt-in adds the clarify line
  assert.ok(!breakdownPrompt("music").includes(CLARIFY_LINE));
  assert.ok(breakdownPrompt("music", { allowClarify: true }).includes(CLARIFY_LINE));
  assert.match(breakdownPrompt("music", { details: "learn guitar chords" }), /What they added when asked for more: learn guitar chords/);

  const question = { needs_more: true, question: "What would you like to do with music?" };
  assert.deepEqual(parseBreakdown(question, true), { needs_more: true, question: "What would you like to do with music?", source: "gemini" });
  // Without the opt-in a question is not an answer, so the web and older apps fall back to steps as before
  assert.equal(parseBreakdown(question, false), null);
  assert.equal(parseBreakdown({ needs_more: true, question: "  " }, true), null);
  assert.deepEqual(parseBreakdown({ steps: ["Pick one song.", "Learn its chords", ""] }, true), { steps: ["Pick one song", "Learn its chords"], source: "gemini" });
  assert.equal(parseBreakdown({ steps: ["Only one"] }, true), null);
});

test("a question is traced as a clarify outcome, not an error, under the clarify prompt version", () => {
  assert.equal(clarifyChecks("What would you like to make?").check_passed, true);
  assert.equal(clarifyChecks("").check_question_present, false);
  assert.equal(clarifyChecks("Could you please tell me a lot more about what exactly you are hoping to achieve with this idea of yours").check_question_short, false);
  const events = generationEvents(trace({ synthetic: false }, {
    feature: "breakdown", source: "gemini", output: { needs_more: true, question: "What would you like to make?" },
    checks: clarifyChecks("What would you like to make?"), outcome: "clarify", promptVersion: CLARIFY_PROMPT_VERSION,
  }));
  const root = events.find((e) => e.event === "$ai_trace")!;
  assert.equal(root.properties.outcome, "clarify");
  assert.equal(root.properties.prompt_version, CLARIFY_PROMPT_VERSION);
  assert.equal(root.properties.$ai_is_error, false);
  assert.doesNotMatch(JSON.stringify(events), /What would you like to make/);
  // Ordinary traces say they returned steps, under the default version
  const steps = generationEvents(trace({ synthetic: false })).find((e) => e.event === "$ai_trace")!;
  assert.equal(steps.properties.outcome, "steps");
  assert.equal(steps.properties.prompt_version, PROMPT_VERSIONS.suggest_step);
});
