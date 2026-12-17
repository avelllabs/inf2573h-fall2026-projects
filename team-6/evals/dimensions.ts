/* Automated scorecard: each quality dimension measured on its own, never summed into one number.
   Run: npm run eval:dimensions  → evals/out/dimensions.md
   These are machine checks of necessary conditions. Whether a recommendation is actually useful is
   Layer 2 (human review); this report says what can be checked without people. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { recommend, verifyEvidence, type Recommendation } from '../src/lib/recommend';
import { build } from './build';
import { DATASET } from './dataset';
import { GAPS, type EvalDimension } from './gaps';
import { ORACLE_CORRECTIONS, currentIdeal } from './oracle';

const NOW = Date.parse('2026-11-20T15:00:00-05:00');
const words = (t: string) =>
  new Set(
    (t.toLowerCase().match(/[a-z]{3,}/g) || []).filter(
      (w) => !['the', 'and', 'you', 'your', 'with', 'for', 'this', 'that'].includes(w),
    ),
  );
const jaccard = (a: string, b: string) => {
  const A = words(a),
    B = words(b);
  const inter = [...A].filter((x) => B.has(x)).length;
  return inter / Math.max(1, new Set([...A, ...B]).size);
};
// V4 measurement fix: "due <date>", "overdue" and "yesterday" are time reasons too. Before this the
// check failed two V4 items whose why-now was "It is due Sun, Nov 22." and "It was yesterday."
// The cue list changed, not the recommender.
const TIME_CUE =
  /\b(today|tomorrow|yesterday|soon|this week|still fresh|fresh|days? (ago|since|past)|coming up|on (mon|tue|wed|thu|fri|sat|sun)|past the rhythm|since you|first few days|month|disagree|(was |is )?due|overdue)\b/i;
const NO_URGENCY = /\b(not urgent|not tied to a date)\b/i;

type Item = { scenario: string; r: Recommendation; ok: boolean; why?: string };
const runs = DATASET.map((d) => {
  const { w, history } = build(d.spec, NOW);
  return { d, w, history, ...recommend(w, { now: NOW, history }) };
});
const items = runs.flatMap((x) => x.shown.map((r) => ({ scenario: x.d.id, r, w: x.w })));

// Grounding (hard): evidence resolves, quotes come from evidence, only recorded people are named.
const grounding: Item[] = items.map(({ scenario, r, w }) => {
  const bad: string[] = [];
  if (!r.evidence.every((e) => verifyEvidence(w, e))) bad.push('evidence does not resolve');
  const pool = r.evidence.map((e) => e.quote).join(' | ');
  for (const q of [...r.why.matchAll(/“([^”]+)”/g)].map((m) => m[1]))
    if (!pool.includes(q)) bad.push(`quote not in evidence: “${q}”`);
  const known = w.people.map((p) => p.name.split(' ')[0]);
  for (const n of r.people) if (!known.includes(n.split(' ')[0])) bad.push(`unknown person ${n}`);
  return { scenario, r, ok: !bad.length, why: bad.join('; ') };
});

// Explanation: the reason cites the user's own evidence and does more than restate the title.
const explanation: Item[] = items.map(({ scenario, r }) => {
  const cites = r.evidence.some(
    (e) =>
      e.quote.length >= 2 &&
      (r.why.includes(e.quote.slice(0, 40)) ||
        /\bday|rhythm|draft|notes|reflection|planned|selected|wrote|said|feedback/i.test(r.why)),
  );
  const restates = jaccard(r.why, r.title) >= 0.7;
  return {
    scenario,
    r,
    ok: cites && !restates,
    why: !cites ? 'does not cite evidence' : restates ? 'restates the title' : '',
  };
});

// Timing: "why now" names a time or relevance cue, or says honestly that nothing is urgent.
const timing = items.map(({ scenario, r }) => {
  const cue = TIME_CUE.test(r.whyNow);
  const honest = NO_URGENCY.test(r.whyNow);
  const restates = jaccard(r.whyNow, `${r.title} ${r.why}`) >= 0.5;
  return {
    scenario,
    r,
    ok: (cue || honest) && !restates,
    cue,
    honest,
    why: restates ? 'repeats the recommendation' : !(cue || honest) ? 'no timing reason' : '',
  };
});

// Restraint: did GRID show or stay quiet as the team expected before seeing output?
// Scored against the current oracle. The frozen labels are reported alongside (see evals/oracle.ts).
const restraint = runs.map((x) => ({
  id: x.d.id,
  ideal: currentIdeal(x.d),
  frozen: x.d.ideal,
  quiet: x.shown.length === 0,
}));
const tp = restraint.filter((x) => x.ideal === 'quiet' && x.quiet).length;
const fn = restraint.filter((x) => x.ideal === 'quiet' && !x.quiet).length;
const fp = restraint.filter((x) => x.ideal === 'recommend' && x.quiet).length;
const tn = restraint.filter((x) => x.ideal === 'recommend' && !x.quiet).length;

// Personalisation: does swapping in an unrelated goal and focus change what GRID shows?
const shownRuns = runs.filter((x) => x.shown.length);
const sensitivity = shownRuns.map((x) => {
  const { w, history } = build(
    {
      ...x.d.spec,
      profile: {
        ...x.d.spec.profile,
        goal: 'Become a nurse practitioner',
        goals: ['Grow in my field'],
        interests: ['Health'],
        focus: [],
      },
    },
    NOW,
  );
  const other = recommend(w, { now: NOW, history });
  const a = x.shown.map((r) => r.key).join(),
    b = other.shown.map((r) => r.key).join();
  return { id: x.d.id, changed: a !== b };
});

const pct = (a: number, b: number) => `${a}/${b} (${b ? Math.round((a / b) * 100) : 0}%)`;
const L: string[] = [];
const fails = (xs: { scenario: string; r: Recommendation; ok: boolean; why?: string }[]) =>
  xs.filter((x) => !x.ok).forEach((x) => L.push(`  - ${x.scenario} “${x.r.title}”: ${x.why}`));
const gaps = (d: EvalDimension) =>
  GAPS.filter((g) => g.dimension === d).forEach((g) =>
    L.push(
      `- **${g.id} ${g.title}** (${g.confidence}; ${g.evidence}). ${g.finding} **Now:** ${g.classification ?? g.statusV4 ?? g.status}.${g.v5 ? ` ${g.v5}` : g.v4 ? ` V4: ${g.v4}` : g.v3 ? ` V3: ${g.v3}` : ` _Proposed, not implemented:_ ${g.proposal}`}`,
    ),
  );

L.push('# GRID recommendation scorecard (automated, by dimension)', '');
L.push(
  `Dataset: ${DATASET.length} scenarios, ${items.length} recommendations shown. Fixed clock ${new Date(NOW).toISOString()}. Each dimension stands alone; there is no overall score. Human usefulness is measured separately (Layer 2).`,
  '',
);
L.push(
  '## Grounding (hard requirement)',
  '',
  `- Pass: ${pct(grounding.filter((x) => x.ok).length, grounding.length)}`,
);
fails(grounding);
gaps('grounding');
L.push(
  '',
  '## Explanation',
  '',
  `- Reason cites the user’s own evidence and does not just restate the title: ${pct(explanation.filter((x) => x.ok).length, explanation.length)}`,
);
fails(explanation);
gaps('explanation');
L.push(
  '',
  '## Timing',
  '',
  `- “Why now” gives a time or relevance reason: ${pct(timing.filter((x) => x.cue).length, timing.length)}`,
  `- Says honestly that it is not urgent: ${timing.filter((x) => x.honest).length}`,
  `- Passes (reason given, not a repeat): ${pct(timing.filter((x) => x.ok).length, timing.length)}`,
);
fails(timing as Item[]);
gaps('timing');
L.push(
  '',
  '## Restraint (vs. team expectation written before output, with oracle corrections)',
  '',
  `| | GRID quiet | GRID showed something |`,
  `|---|---|---|`,
  `| Team: should stay quiet | ${tp} | ${fn} |`,
  `| Team: should recommend | ${fp} | ${tn} |`,
  '',
);
L.push(
  `- Agreement with the current oracle: ${restraint.filter((x) => (x.ideal === 'quiet') === x.quiet).length}/${restraint.length}. With the frozen labels: ${restraint.filter((x) => (x.frozen === 'quiet') === x.quiet).length}/${restraint.length}.`,
);
Object.entries(ORACLE_CORRECTIONS).forEach(([id, c]) =>
  L.push(`- Oracle correction ${id}: ${c.from} → ${c.to} (${c.decided}). ${c.why}`),
);
restraint
  .filter((x) => (x.ideal === 'quiet') !== x.quiet)
  .forEach((x) =>
    L.push(
      `- ${x.id}: team expected ${x.ideal}; GRID ${x.quiet ? 'stayed quiet' : 'showed something'}`,
    ),
  );
gaps('restraint');
L.push(
  '',
  '## Personalisation',
  '',
  `- Replacing the user’s goal, interests and focus with an unrelated profile changed what GRID showed in ${pct(sensitivity.filter((x) => x.changed).length, sensitivity.length)} scenarios that showed anything.`,
  '- Low sensitivity is partly right (time-bound items like tomorrow’s chat should win whatever the goal) and partly the G1 floor. Read with the robustness tests, not alone.',
);
gaps('personalisation');
L.push(
  '',
  '## Ranking',
  '',
  '- Measured by pairwise robustness tests (`tests/robustness.test.ts`): same user with different goal, old vs new goal promise, focus vs non-focus practice, fresh vs stale reflection, vague vs specific promise.',
);
gaps('ranking');
const dir = join(__dirname, 'out');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'dimensions.md'), L.join('\n') + '\n');
console.log(
  `Wrote evals/out/dimensions.md (${items.length} recommendations across ${DATASET.length} scenarios).`,
);
