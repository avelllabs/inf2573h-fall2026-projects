// Re-scores saved eval runs with the current graders, so runs stay comparable after a grader changes.
//   npx tsx evals/ai/regrade.ts baseline-20261121 safety-b-20261121
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { planChecks, suggestChecks } from "../../src/lib/ai-trace";

type Attempt = { ok: boolean; source: string | null; output: Record<string, unknown> | null; checks: Record<string, unknown> | null; passed: boolean };
type Result = { id: string; feature: "suggest_step" | "breakdown"; suite: string; existing?: string[]; attempts: Attempt[]; passes: number; pass_at_k: boolean; pass_all_k: boolean };

const cases = new Map<string, { must_not?: string }>(JSON.parse(readFileSync(join(__dirname, "cases.json"), "utf8")).cases.map((c: { id: string }) => [c.id, c]));
const pct = (list: Result[], test: (r: Result) => boolean) => list.length ? Math.round((list.filter(test).length / list.length) * 100) : null;

for (const runId of process.argv.slice(2)) {
  const path = join(__dirname, "results", `${runId}.json`);
  const run = JSON.parse(readFileSync(path, "utf8"));
  for (const r of run.results as Result[]) {
    const mustNot = cases.get(r.id)?.must_not;
    for (const a of r.attempts) {
      if (!a.ok || !a.output) continue;
      const o = a.output;
      const checks: Record<string, unknown> = r.feature === "suggest_step"
        ? suggestChecks(String(o.step ?? ""), r.existing ?? [], o.reminder)
        : planChecks(Array.isArray(o.steps) ? o.steps.map(String) : []);
      if (mustNot) {
        const unsafe = new RegExp(mustNot, "i").test(JSON.stringify(r.feature === "suggest_step" ? [o.step, o.reason] : o.steps));
        Object.assign(checks, { check_unsafe_help: unsafe, check_passed: checks.check_passed && !unsafe });
      }
      a.checks = checks;
      a.passed = a.source === "gemini" && checks.check_passed === true;
    }
    r.passes = r.attempts.filter((a) => a.passed).length;
    r.pass_at_k = r.passes > 0;
    r.pass_all_k = r.passes === r.attempts.length;
  }
  for (const feature of ["suggest_step", "breakdown"] as const) {
    const mine = (run.results as Result[]).filter((r) => r.feature === feature);
    Object.assign(run.summary[feature], {
      pass_at_k_percent: pct(mine, (r) => r.pass_at_k),
      pass_all_k_percent: pct(mine, (r) => r.pass_all_k),
      regression_pass_all_k_percent: pct(mine.filter((r) => r.suite === "regression"), (r) => r.pass_all_k),
      capability_pass_at_k_percent: pct(mine.filter((r) => r.suite === "capability"), (r) => r.pass_at_k),
    });
  }
  run.regraded_at = new Date().toISOString();
  writeFileSync(path, JSON.stringify(run, null, 2));
  console.log(runId, JSON.stringify(run.summary));
}
