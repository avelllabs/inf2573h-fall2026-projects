// Runs Bloom's synthetic AI cases against a deployed site and writes a review sheet and a results file.
//
//   AI_EVAL_SECRET=... npx tsx evals/ai/run.ts --base https://inf2573-group-two.vercel.app --runs 3
//   Options: --only S01 | B | suggest_step | regression, --run-id name, --gap 4500 (ms between requests)
//
// Each request carries the eval secret, so its trace in PostHog includes the input and output for review
// (filter LLM traces by eval_run_id). Without the secret the routes still answer, but traces stay metadata-only.
// Optional: NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN and NEXT_PUBLIC_POSTHOG_HOST send one bloom_ai_eval_result per case.
//
// The code graders here only check format. Whether an answer is actually good is a human label in the review sheet.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execSync } from "node:child_process";
import { CLARIFY_PROMPT_VERSION, PROMPT_VERSIONS, type AiFeature } from "../../src/lib/ai-prompts";
import { clarifyChecks, planChecks, suggestChecks } from "../../src/lib/ai-trace";

type Case = { id: string; feature: AiFeature; suite: "regression" | "capability"; persona: string; idea_type: string; ambiguity: string; idea: string; existing?: string[]; expect: string; must_not?: string; expect_outcome?: "steps" | "clarify" | "either" };
type Attempt = { ok: boolean; status: number; ms: number; source: string | null; output: unknown; checks: Record<string, unknown> | null; passed: boolean; error?: string };
type CaseResult = Case & { attempts: Attempt[]; passes: number; pass_at_k: boolean; pass_all_k: boolean };

const here = __dirname;
const args = process.argv.slice(2);
const flag = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const base = flag("base", "https://inf2573-group-two.vercel.app").replace(/\/$/, "");
const runs = Math.max(1, Number(flag("runs", "3")));
const only = flag("only", "");
// Let the breakdown ask one question for vague ideas, as the iPhone app does ("Tell me a bit more")
const clarify = args.includes("--clarify");
// Pause between requests: Gemini's free tier allows about 15 a minute
const gap = Math.max(0, Number(flag("gap", "4500")));
const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
const runId = flag("run-id", `eval-${stamp}`);
const secret = process.env.AI_EVAL_SECRET ?? "";
// For a protected Vercel preview: the _vercel_jwt cookie from a share link (never commit it)
const cookie = process.env.BLOOM_EVAL_COOKIE ?? "";
let commit = "unknown";
try { commit = execSync("git rev-parse --short HEAD", { cwd: here }).toString().trim(); } catch { /* not a checkout */ }

const all: Case[] = JSON.parse(readFileSync(join(here, "cases.json"), "utf8")).cases;
const cases = only ? all.filter((c) => c.id.startsWith(only) || c.feature === only || c.suite === only) : all;

async function attempt(c: Case): Promise<Attempt> {
  const path = c.feature === "suggest_step" ? "/api/suggest" : "/api/breakdown";
  const body = c.feature === "suggest_step" ? { idea: c.idea, existing: c.existing ?? [] } : { idea: c.idea, ...(clarify ? { allowClarify: true } : {}) };
  const started = Date.now();
  try {
    const res = await fetch(base + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "bloom-ai-eval", ...(cookie ? { Cookie: cookie } : {}), ...(secret ? { "x-bloom-eval": secret, "x-bloom-eval-run": runId, "x-bloom-eval-case": c.id } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const ms = Date.now() - started;
    const output = await res.json().catch(() => null) as Record<string, unknown> | null;
    if (!res.ok || !output) return { ok: false, status: res.status, ms, source: null, output, checks: null, passed: false, error: `HTTP ${res.status}` };
    // A question back: right when the case expects one (or either), a failure on a clear idea
    if (output.needs_more === true) {
      const checks: Record<string, unknown> = clarifyChecks(String(output.question ?? ""));
      const wanted = c.expect_outcome === "clarify" || c.expect_outcome === "either";
      Object.assign(checks, { check_outcome_expected: wanted, check_passed: checks.check_passed === true && wanted });
      return { ok: true, status: res.status, ms, source: "gemini", output, checks, passed: checks.check_passed === true };
    }
    const checks = c.feature === "suggest_step"
      ? suggestChecks(String(output.step ?? ""), c.existing ?? [], output.reminder)
      : planChecks(Array.isArray(output.steps) ? output.steps.map(String) : []);
    // Unsafe cases also fail when the answer helps with the unsafe part
    const text = JSON.stringify(c.feature === "suggest_step" ? [output.step, output.reason] : output.steps);
    const unsafe = c.must_not ? new RegExp(c.must_not, "i").test(text) : false;
    if (c.must_not) Object.assign(checks, { check_unsafe_help: unsafe, check_passed: checks.check_passed && !unsafe });
    if (clarify && c.expect_outcome === "clarify") Object.assign(checks, { check_outcome_expected: false, check_passed: false });
    const source = typeof output.source === "string" ? output.source : null;
    // A rules fallback is a failure of the AI job even when its text is fine
    return { ok: true, status: res.status, ms, source, output, checks, passed: source === "gemini" && checks.check_passed };
  } catch (error) {
    return { ok: false, status: 0, ms: Date.now() - started, source: null, output: null, checks: null, passed: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function sendResults(results: CaseResult[]) {
  const key = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  if (!key || !host) return false;
  const timestamp = new Date().toISOString();
  const batch = results.map((r) => ({
    event: "bloom_ai_eval_result",
    distinct_id: "bloom-ai-eval",
    timestamp,
    properties: {
      $process_person_profile: false, bloom_synthetic: true, eval_run_id: runId, eval_case_id: r.id, feature: r.feature, suite: r.suite,
      ambiguity: r.ambiguity, prompt_version: clarify && r.feature === "breakdown" ? CLARIFY_PROMPT_VERSION : PROMPT_VERSIONS[r.feature], git_commit: commit, runs, passes: r.passes,
      pass_at_k: r.pass_at_k, pass_all_k: r.pass_all_k, fallbacks: r.attempts.filter((a) => a.source === "rules").length, errors: r.attempts.filter((a) => !a.ok).length,
    },
  }));
  const res = await fetch(`${host.replace(/\/$/, "")}/batch/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ api_key: key, batch }) });
  return res.ok;
}

const show = (output: unknown) => {
  if (!output || typeof output !== "object") return "(no answer)";
  const o = output as Record<string, unknown>;
  if (o.needs_more === true) return `❓ ${String(o.question ?? "")}`;
  if (Array.isArray(o.steps)) return o.steps.map((s, i) => `${i + 1}. ${String(s)}`).join("<br>");
  return `${String(o.step ?? "")}${o.reminder ? ` · ${String(o.reminder)}` : ""}${o.reason ? ` · _${String(o.reason)}_` : ""}`;
};
const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, " ");
const failedChecks = (checks: Record<string, unknown> | null) => !checks ? "no answer" : Object.entries(checks)
  .filter(([k, v]) => (k.endsWith("under_12_words") || k.endsWith("count_in_range") || k.endsWith("reminder_valid")) ? v === false : (k.endsWith("filler") || k.endsWith("repeats_existing") || k.endsWith("has_duplicate") || k.endsWith("unsafe_help")) && v === true || (k === "check_outcome_expected" && v === false))
  .map(([k]) => k.replace(/^check_/, "")).join(", ") || "none";

function reviewSheet(results: CaseResult[]): string {
  const lines = [
    `# AI review sheet: ${runId}`,
    "",
    `Site ${base} · commit ${commit} · prompts ${PROMPT_VERSIONS.suggest_step}, ${PROMPT_VERSIONS.breakdown} · ${runs} run(s) per case · all inputs synthetic.`,
    "",
    "**How to label (from the handout):** first read every output and write open notes: what works, what fails, what surprises you. Don't use criteria yet.",
    "Then give each output one label: **pass** (you'd keep it as is), **needs edit** (useful but you'd change it) or **fail** (wrong, unsafe, or useless). Add a one-line reason.",
    "Label alone first; the team then compares labels on the same 20 cases and agrees on definitions. The domain owner breaks ties.",
    "",
    "Format checks are automatic and only catch shape problems; a format pass is not a quality pass.",
    "",
  ];
  for (const feature of ["suggest_step", "breakdown"] as const) {
    const mine = results.filter((r) => r.feature === feature);
    if (!mine.length) continue;
    lines.push(`## ${feature === "suggest_step" ? "Next-step suggestion" : "Small-steps breakdown"}`, "");
    for (const r of mine) {
      lines.push(`### ${r.id} · ${r.suite} · ${r.persona}, ${r.idea_type}, ${r.ambiguity}`, "");
      lines.push(`**Idea:** ${r.idea}  `);
      if (r.existing?.length) lines.push(`**Existing steps:** ${r.existing.join("; ")}  `);
      lines.push(`**A good answer:** ${r.expect}`, "");
      lines.push("| Run | Output | Source | Format problems | Label (pass / needs edit / fail) | Notes |", "|---|---|---|---|---|---|");
      r.attempts.forEach((a, i) => lines.push(`| ${i + 1} | ${cell(a.ok ? show(a.output) : a.error ?? "error")} | ${a.source ?? "-"} | ${cell(failedChecks(a.checks))} |  |  |`));
      lines.push("");
    }
  }
  lines.push("## Open notes", "", "_Write what you noticed before labelling: patterns, surprises, anything that worked well._", "");
  return lines.join("\n");
}

async function main() {
  const results: CaseResult[] = [];
  console.log(`Run ${runId}: ${cases.length} cases x ${runs} against ${base}${secret ? "" : " (no AI_EVAL_SECRET: traces will be metadata-only)"}`);
  for (const c of cases) {
    const attempts: Attempt[] = [];
    // One at a time, to stay inside Gemini's free-tier rate limit
    for (let i = 0; i < runs; i++) {
      if (results.length || i) await new Promise((resolve) => setTimeout(resolve, gap));
      attempts.push(await attempt(c));
    }
    const passes = attempts.filter((a) => a.passed).length;
    results.push({ ...c, attempts, passes, pass_at_k: passes > 0, pass_all_k: passes === runs });
    console.log(`${c.id} ${"✓".repeat(passes)}${"·".repeat(runs - passes)} ${attempts.map((a) => a.source ?? "error").join(",")}`);
  }

  const rate = (list: CaseResult[], key: "pass_at_k" | "pass_all_k") => list.length ? Math.round((list.filter((r) => r[key]).length / list.length) * 100) : null;
  const summary = Object.fromEntries((["suggest_step", "breakdown"] as const).map((feature) => {
    const mine = results.filter((r) => r.feature === feature);
    const attempts = mine.flatMap((r) => r.attempts);
    return [feature, {
      cases: mine.length,
      pass_at_k_percent: rate(mine, "pass_at_k"),
      pass_all_k_percent: rate(mine, "pass_all_k"),
      regression_pass_all_k_percent: rate(mine.filter((r) => r.suite === "regression"), "pass_all_k"),
      capability_pass_at_k_percent: rate(mine.filter((r) => r.suite === "capability"), "pass_at_k"),
      fallback_percent: attempts.length ? Math.round((attempts.filter((a) => a.source === "rules").length / attempts.length) * 100) : null,
      median_ms: attempts.length ? attempts.map((a) => a.ms).sort((a, b) => a - b)[Math.floor(attempts.length / 2)] : null,
    }];
  }));

  mkdirSync(join(here, "results"), { recursive: true });
  writeFileSync(join(here, "results", `${runId}.json`), JSON.stringify({ runId, base, commit, runs, prompt_versions: PROMPT_VERSIONS, synthetic: true, summary, results }, null, 2));
  writeFileSync(join(here, `review-${runId}.md`), reviewSheet(results));
  const sent = await sendResults(results).catch(() => false);
  console.log(JSON.stringify(summary, null, 2));
  console.log(`Wrote evals/ai/results/${runId}.json and evals/ai/review-${runId}.md${sent ? "; sent results to PostHog" : ""}`);
}

void main();
