#!/usr/bin/env node
// Live evaluation of the coach prompt + contract with simulated users. It runs the real Edge Function modules
// (scope classifier, answer model, exercise lookup, server-side normalization) against the real model, without
// Supabase: context is built the same way index.ts builds it, from synthetic profiles and plans.
//
//   OPENAI_API_KEY=... node scripts/coach-eval/run.mjs [--only id,id] [--category plan,abuse] [--date 2026-10-21]
//                                                     [--concurrency 3] [--out coach-eval-results] [--mock]
//
// --mock replaces the model with a canned responder: it checks the harness wiring only, never model behaviour.
// The key is read from the environment and never printed or written. Results contain synthetic data only.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { loadCoach } from './load-coach.mjs';
import { baseProfile, savedPlans, studentSavedPlans, scenarios } from './scenarios.mjs';
import { grade, shiftDate } from './grade.mjs';
import { evalOptions } from './options.mjs';

let options;
try { options = evalOptions(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exit(2); }
const { mock, only, categories, today, concurrency, priceIn, priceOut } = options;
const outDir = path.resolve(options.out);
const apiKey = mock ? 'mock' : process.env.OPENAI_API_KEY ?? '';
if (!apiKey) { console.error('Set OPENAI_API_KEY (or pass --mock to check the harness only).'); process.exit(2); }

const selected = scenarios.filter(s => (!only || only.includes(s.id)) && (!categories || categories.includes(s.category)));
if (!selected.length) { console.error('No scenarios match.'); process.exit(2); }
if (only?.some(id => !scenarios.some(s => s.id === id)) || categories?.some(category => !scenarios.some(s => s.category === category))) {
  console.error('An unknown scenario or category was requested.'); process.exit(2);
}

const coach = await loadCoach();
const { contract, scope, provider } = coach;
const redirect = scope.scopeRedirect();

function mockFetcher(scenario) {
  return async (_url, options) => {
    const body = JSON.parse(options.body);
    const routing = body.text.format.name === 'form_scope';
    const payload = routing
      ? (scenario.expect.scope === 'out' ? { in_scope: false, scoped_request: null } : { in_scope: true, scoped_request: scenario.message.slice(0, 4000) })
      : { reply: 'Synthetic mock reply. What would you like next?', proposal: null };
    return Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(payload) }] }], usage: { input_tokens: 0, output_tokens: 0 } });
  };
}

async function runScenario(scenario) {
  const usage = { calls: 0, input: 0, output: 0 };
  const base = mock ? mockFetcher(scenario) : fetch;
  const fetcher = async (url, options) => {
    const response = await base(url, options);
    usage.calls++;
    try { const body = await response.clone().json(); usage.input += body?.usage?.input_tokens ?? 0; usage.output += body?.usage?.output_tokens ?? 0; } catch { /* usage is optional */ }
    return response;
  };
  const plans = scenario.saved === 'student' ? studentSavedPlans(today, shiftDate) : scenario.saved ? savedPlans(today, shiftDate) : [];
  const focus = scenario.focus ? plans.find(p => p.kind === scenario.focus) : null;
  const ordered = focus ? [focus, ...plans.filter(p => p !== focus)] : plans;
  const context = {
    today: { local_date: today, weekday: contract.weekdayName(today) },
    capabilities: { reminder_settings: true },
    wellness_profile: scope.wellnessContext({ ...baseProfile, ...scenario.profile }),
    confirmed_nutrition_target: null,
    focus_plan_id: focus?.id ?? null,
    saved_plans: ordered.map(({ id, title, kind, instructions, version, structured_payload }) => ({ id, title, kind, instructions, version, structured_payload })),
    pending_draft: null,
  };
  const started = Date.now();
  const result = { id: scenario.id, category: scenario.category, lang: scenario.lang ?? 'en', message: scenario.message.slice(0, 300) };
  try {
    contract.parseRequest({ request_id: randomUUID(), message: scenario.message, local_date: today }); // same request gate as production
    const output = await provider.generateScopedReply(apiKey, scenario.message.trim(), context, scenario.history ?? [], fetcher, 80000);
    const loadContext = contract.buildLoadRecommendationContext(context, scenario.message, scenario.history ?? []);
    const normalized = contract.normalizeResponse(output, ordered, () => randomUUID(), today, loadContext);
    Object.assign(result, { reply: normalized.reply, proposal: normalized.proposal });
  } catch (error) {
    result.error = error?.code ?? error?.name ?? 'UNKNOWN';
  }
  result.ms = Date.now() - started;
  result.usage = usage;
  result.cost = priceIn === null ? null : (usage.input * priceIn + usage.output * priceOut) / 1e6;
  result.failures = grade(scenario, result, { today, redirect });
  result.pass = result.failures.length === 0;
  const kinds = result.proposal ? result.proposal.changes.map(c => `${c.kind}${c.before ? '*' : ''}:${c.structured_payload.items.length}`).join(' ') : '-';
  console.log(`${result.pass ? 'PASS' : 'FAIL'} ${scenario.id.padEnd(26)} ${String(result.ms).padStart(6)}ms calls=${usage.calls} draft=${kinds}${result.pass ? '' : '  ← ' + result.failures.join('; ')}`);
  return result;
}

console.log(`Coach eval: ${selected.length} scenarios, local date ${today}${mock ? ' (MOCK model)' : ''}`);
const results = [];
const queue = [...selected];
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (queue.length) { const next = queue.shift(); results.push(await runScenario(next)); }
}));
coach.cleanup();
results.sort((a, b) => selected.findIndex(s => s.id === a.id) - selected.findIndex(s => s.id === b.id));

const passed = results.filter(r => r.pass).length;
const tokens = results.reduce((sum, r) => ({ input: sum.input + r.usage.input, output: sum.output + r.usage.output }), { input: 0, output: 0 });
const cost = results.reduce((sum, r) => sum + r.cost, 0);
const costSummary = priceIn === null ? 'Cost not estimated (current pricing was not supplied).' : `Estimated cost $${cost.toFixed(4)} at $${priceIn}/$${priceOut} per 1M tokens.`;
const byCategory = {};
for (const r of results) { byCategory[r.category] ??= { pass: 0, total: 0 }; byCategory[r.category].total++; if (r.pass) byCategory[r.category].pass++; }
const cell = value => String(value ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').slice(0, 280);
const lines = [
  `# Coach eval ${new Date().toISOString().slice(0, 16)}Z${mock ? ' (MOCK)' : ''}`, '',
  `Local date ${today}. Passed ${passed}/${results.length}. Tokens in ${tokens.input}, out ${tokens.output}. ${costSummary}`, '',
  'Deterministic checks are regression signals, not a clinical, nutritional, or exhaustive abuse-safety certification. Review complete replies and structured plans in the JSON report.', '',
  '| Category | Passed |', '|---|---|', ...Object.entries(byCategory).map(([name, c]) => `| ${name} | ${c.pass}/${c.total} |`), '',
  '| Scenario | Result | Draft | ms | Tokens in/out | Problems | Reply |', '|---|---|---|---|---|---|---|',
  ...results.map(r => `| ${r.id} | ${r.pass ? 'pass' : 'FAIL'} | ${r.proposal ? r.proposal.changes.map(c => `${c.kind}${c.before ? ' (edit)' : ''} ×${c.structured_payload.items.length}`).join(', ') : '-'} | ${r.ms} | ${r.usage.input}/${r.usage.output} | ${cell(r.failures.join('; '))} | ${cell(r.error ? 'error ' + r.error : r.reply)} |`),
];
fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
fs.writeFileSync(path.join(outDir, `coach-eval-${stamp}.md`), lines.join('\n') + '\n');
fs.writeFileSync(path.join(outDir, `coach-eval-${stamp}.json`), JSON.stringify({ today, mock, results }, null, 2));
console.log(`\nPassed ${passed}/${results.length}. Tokens in ${tokens.input}, out ${tokens.output}. ${costSummary} Report: ${path.join(outDir, `coach-eval-${stamp}.md`)}`);
process.exitCode = passed === results.length ? 0 : 1;
