import { createHash, timingSafeEqual } from "node:crypto";
import type { GeminiAnswer } from "./gemini";
import { PROMPT_VERSIONS, type AiFeature } from "./ai-prompts";

// Server-side AI traces for PostHog LLM analytics: one $ai_trace per AI task, with a $ai_generation for the Gemini
// call or a $ai_span for a connector tool. They are kept apart from the usability events (feature, never a page or
// task event) so the AI quality dashboard and the study funnels read separately. See docs/analytics.md.
//
// Content boundary: prompts, ideas, steps and model replies are attached ONLY to synthetic evaluation requests, which
// carry the server-side AI_EVAL_SECRET. Real people's traces hold metadata, counts and yes/no format checks only.

export type TraceEvent = { event: string; distinct_id: string; timestamp: string; properties: Record<string, unknown> };

export type EvalContext = { synthetic: true; runId: string; caseId: string | null } | { synthetic: false };

const SAFE_ID = /^[A-Za-z0-9._:-]{1,80}$/;

function sameSecret(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** A request is synthetic only when it carries the eval secret; a run id alone never unlocks content. */
export function evalContext(request: Request, secret = process.env.AI_EVAL_SECRET): EvalContext {
  const given = request.headers.get("x-bloom-eval");
  if (!secret || secret.length < 16 || !given || !sameSecret(given, secret)) return { synthetic: false };
  const runId = request.headers.get("x-bloom-eval-run") ?? "";
  const caseId = request.headers.get("x-bloom-eval-case") ?? "";
  return { synthetic: true, runId: SAFE_ID.test(runId) ? runId : "unnamed", caseId: SAFE_ID.test(caseId) ? caseId : null };
}

/** The iPhone app calls the routes through URLSession; the web and the Capacitor app send a browser agent. */
export function clientPlatform(request: Request): "ios-native" | "web" {
  return /CFNetwork|Darwin\//.test(request.headers.get("user-agent") ?? "") ? "ios-native" : "web";
}

// ---- Format checks (code graders). Only booleans and counts leave the server. ----

// Words a step should not open with: it should open with a verb ("Write", "Call", "List"). "Step" is left out:
// "Step outside for five minutes" opens with a verb (a false failure in eval safety-b-20261121).
const FILLER = new Set(["a", "an", "the", "your", "my", "i", "you", "this", "that", "it", "some", "maybe", "try", "just", "first"]);

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);
const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();
const opensWithFiller = (text: string) => FILLER.has(normalize(words(text)[0] ?? ""));

export type SuggestChecks = {
  check_word_count: number;
  check_under_12_words: boolean;
  check_opens_with_filler: boolean;
  check_repeats_existing: boolean;
  check_reminder_valid: boolean;
  check_passed: boolean;
};

export function suggestChecks(step: string, existing: string[], reminder: unknown): SuggestChecks {
  const count = words(step).length;
  const mine = normalize(step);
  const repeats = existing.some((item) => {
    const other = normalize(item);
    return !!other && (other === mine || (other.length > 12 && mine.includes(other)) || (mine.length > 12 && other.includes(mine)));
  });
  const valid = reminder === "tonight" || reminder === "tomorrow" || reminder === "weekend";
  const under = count > 0 && count < 12;
  const filler = opensWithFiller(step);
  return { check_word_count: count, check_under_12_words: under, check_opens_with_filler: filler, check_repeats_existing: repeats, check_reminder_valid: valid, check_passed: under && !filler && !repeats && valid };
}

export type PlanChecks = {
  check_step_count: number;
  check_count_in_range: boolean;
  check_max_words: number;
  check_all_under_12_words: boolean;
  check_any_opens_with_filler: boolean;
  check_has_duplicate: boolean;
  check_passed: boolean;
};

export type ClarifyChecks = {
  check_question_present: boolean;
  check_question_word_count: number;
  check_question_short: boolean;
  check_passed: boolean;
};

/** A "tell me a bit more" answer: one short question, no steps */
export function clarifyChecks(question: string): ClarifyChecks {
  const count = words(question).length;
  const present = question.trim().length > 0;
  const short = count > 0 && count <= 15;
  return { check_question_present: present, check_question_word_count: count, check_question_short: short, check_passed: present && short };
}

export function planChecks(steps: string[]): PlanChecks {
  const counts = steps.map((s) => words(s).length);
  const max = counts.length ? Math.max(...counts) : 0;
  const inRange = steps.length >= 3 && steps.length <= 5;
  const under = counts.length > 0 && counts.every((c) => c > 0 && c < 12);
  const filler = steps.some(opensWithFiller);
  const duplicate = new Set(steps.map(normalize)).size !== steps.length;
  return { check_step_count: steps.length, check_count_in_range: inRange, check_max_words: max, check_all_under_12_words: under, check_any_opens_with_filler: filler, check_has_duplicate: duplicate, check_passed: inRange && under && !filler && !duplicate };
}

// ---- Event builders ----

type Common = {
  traceId: string;
  distinctId?: string;
  platform: string;
  eval: EvalContext;
  now?: Date;
};

function base(common: Common, feature: string, promptVersion: string | null) {
  const synthetic = common.eval.synthetic;
  return {
    $ai_trace_id: common.traceId,
    // Traces never create or update a person profile
    $process_person_profile: false,
    feature,
    ...(promptVersion ? { prompt_version: promptVersion } : {}),
    app_platform: common.platform,
    // Preview and local traffic (including eval runs without the secret) can be filtered out of the live dashboard
    deploy_env: process.env.VERCEL_ENV ?? "development",
    bloom_synthetic: synthetic,
    ...(common.eval.synthetic ? { eval_run_id: common.eval.runId, ...(common.eval.caseId ? { eval_case_id: common.eval.caseId } : {}) } : {}),
    $lib: "bloom-server",
  };
}

const seconds = (ms: number) => Math.round(ms) / 1000;

export type GenerationTrace = Common & {
  feature: AiFeature;
  prompt: string;
  /** What the person asked for, for synthetic traces only: the idea and any existing steps */
  input: Record<string, unknown>;
  gemini: GeminiAnswer;
  /** What the route answered, Gemini or the rules */
  output: Record<string, unknown>;
  source: "gemini" | "rules";
  /** Why the rules answered: Gemini's failure, or "unusable" when its JSON lacked a usable answer */
  fallbackReason: string | null;
  checks: SuggestChecks | PlanChecks | ClarifyChecks;
  totalMs: number;
  /** Steps, or a question asking for more (breakdown only, when the caller allows it) */
  outcome?: "steps" | "clarify";
  /** When the prompt differs from the feature's default (the clarify prompt) */
  promptVersion?: string;
};

export function generationEvents(trace: GenerationTrace): TraceEvent[] {
  const props = { ...base(trace, trace.feature, trace.promptVersion ?? PROMPT_VERSIONS[trace.feature]), outcome: trace.outcome ?? "steps" };
  const distinct = trace.distinctId ?? (trace.eval.synthetic ? "bloom-ai-eval" : trace.traceId);
  const timestamp = (trace.now ?? new Date()).toISOString();
  const content = trace.eval.synthetic;
  const isError = trace.source === "rules";
  const events: TraceEvent[] = [];
  if (trace.gemini.failure !== "no_key") {
    events.push({
      event: "$ai_generation",
      distinct_id: distinct,
      timestamp,
      properties: {
        ...props,
        $ai_span_id: `${trace.traceId}:gemini`,
        $ai_parent_id: trace.traceId,
        $ai_span_name: `${trace.feature}.gemini`,
        $ai_provider: "gemini",
        $ai_model: trace.gemini.model,
        $ai_latency: seconds(trace.gemini.latencyMs),
        $ai_http_status: trace.gemini.httpStatus,
        $ai_input_tokens: trace.gemini.inputTokens,
        $ai_output_tokens: trace.gemini.outputTokens,
        $ai_is_error: trace.gemini.failure !== null,
        ...(trace.gemini.failure ? { $ai_error: trace.gemini.failure } : {}),
        ...(content ? {
          $ai_input: [{ role: "user", content: trace.prompt }],
          $ai_output_choices: trace.gemini.rawText ? [{ role: "assistant", content: trace.gemini.rawText }] : [],
        } : {}),
      },
    });
  }
  events.push({
    event: "$ai_trace",
    distinct_id: distinct,
    timestamp,
    properties: {
      ...props,
      $ai_span_name: trace.feature,
      $ai_model: trace.gemini.model,
      $ai_latency: seconds(trace.totalMs),
      $ai_is_error: isError,
      source: trace.source,
      ...(trace.fallbackReason ? { fallback_reason: trace.fallbackReason } : {}),
      ...trace.checks,
      ...(content ? { $ai_input_state: trace.input, $ai_output_state: trace.output } : {}),
    },
  });
  return events;
}

export type ToolOutcomeKind = "ok" | "input_error" | "garden_unavailable" | "internal_error" | "unknown_tool";

export type ToolCallRecord = {
  tool: string;
  readOnly: boolean;
  outcome: ToolOutcomeKind;
  /** Argument names only, never their values */
  argKeys: string[];
  changedGarden: boolean;
  latencyMs: number;
};

export type ToolTrace = Common & { call: ToolCallRecord };

/** Connector tool calls never carry content: tool name, argument names, outcome and timing only. */
export function toolEvents(trace: ToolTrace): TraceEvent[] {
  const props = base(trace, "mcp_tool", null);
  const distinct = trace.distinctId ?? trace.traceId;
  const timestamp = (trace.now ?? new Date()).toISOString();
  const { call } = trace;
  const shared = {
    tool_name: call.tool,
    tool_read_only: call.readOnly,
    tool_outcome: call.outcome,
    tool_arg_keys: call.argKeys.slice(0, 12),
    tool_changed_garden: call.changedGarden,
    $ai_latency: seconds(call.latencyMs),
    $ai_is_error: call.outcome !== "ok",
  };
  return [
    { event: "$ai_span", distinct_id: distinct, timestamp, properties: { ...props, ...shared, $ai_span_id: `${trace.traceId}:tool`, $ai_parent_id: trace.traceId, $ai_span_name: call.tool } },
    { event: "$ai_trace", distinct_id: distinct, timestamp, properties: { ...props, ...shared, $ai_span_name: `mcp.${call.tool}` } },
  ];
}

// ---- Sending ----

/** Posts the events to PostHog. Never throws: a tracing problem must not change an answer. */
export async function sendTraceEvents(events: TraceEvent[]): Promise<boolean> {
  const key = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  if (!key || !host || !events.length || process.env.BLOOM_AI_TRACES === "off") return false;
  try {
    const res = await fetch(`${host.replace(/\/$/, "")}/batch/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: key, batch: events }),
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
