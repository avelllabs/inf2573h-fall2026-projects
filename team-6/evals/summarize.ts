/* Unblinds completed reviews with the answer key and writes evals/out/summary.md and responses.csv.
   Run: npm run eval:summary   (drop reviewers' exported JSON files into evals/results/ first)
   Reports only what reviewers actually submitted. With no reviews it says so. */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DIMENSIONS, FAILURE_TYPES, HARD_FAILURES } from './rubric';
import type { KeyScenario, PacketScenario } from './packet';

type Side = 'A' | 'B';
type Response = {
  scenario: string;
  A: 'x' | 'y';
  B: 'x' | 'y';
  preference: 'A' | 'B' | 'same' | 'neither';
  scores: Record<Side, Record<string, number>>;
  hardFailures: Record<Side, string[]>;
  failures: Record<Side, string[]>;
  note: string;
  completedAt?: string;
};
type Export = { reviewer: string; packetVersion: string; responses: Response[] };
type Sys = 'grid' | 'baseline';
type Row = {
  reviewer: string;
  scenario: string;
  title: string;
  type: string;
  ideal: string;
  system: Sys;
  shownNothing: boolean;
  preferred: boolean;
  preference: string;
  scores: Record<string, number | undefined>;
  quiet?: number;
  hard: string[];
  failures: string[];
  note: string;
};

const here = __dirname;
const key: { version: string; scenarios: KeyScenario[] } = JSON.parse(
  readFileSync(join(here, 'out/key.json'), 'utf8'),
);
const packet: { version: string; scenarios: PacketScenario[] } = JSON.parse(
  readFileSync(join(here, 'out/packet.json'), 'utf8'),
);
const dir = process.env.EVAL_RESULTS_DIR || join(here, 'results');
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
const exports: Export[] = files.map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
const stale = exports.filter((e) => e.packetVersion !== key.version);
const valid = exports.filter((e) => e.packetVersion === key.version);

const rows: Row[] = [];
for (const e of valid)
  for (const r of e.responses.filter((x) => x.completedAt && x.preference)) {
    const k = key.scenarios.find((s) => s.id === r.scenario);
    const p = packet.scenarios.find((s) => s.id === r.scenario);
    if (!k || !p) continue;
    for (const L of ['A', 'B'] as Side[]) {
      const system = k[r[L]];
      rows.push({
        reviewer: e.reviewer,
        scenario: r.scenario,
        title: k.title,
        type: k.type,
        ideal: k.ideal,
        system,
        shownNothing: p[r[L]].length === 0,
        preferred: r.preference === L,
        preference:
          r.preference === 'same' || r.preference === 'neither'
            ? r.preference
            : r.preference === L
              ? 'this'
              : 'other',
        scores: Object.fromEntries(DIMENSIONS.map((d) => [d.id, r.scores[L][d.id]])),
        quiet: r.scores[L].quiet,
        hard: r.hardFailures[L],
        failures: r.failures[L],
        note: r.note,
      });
    }
  }

/* ---------- metrics ---------- */
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');
const mean = (xs: number[]) =>
  xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2) : '—';
const responses = rows.length / 2;
const reviewers = new Set(rows.map((r) => r.reviewer)).size;
const grid = rows.filter((r) => r.system === 'grid');
const base = rows.filter((r) => r.system === 'baseline');
const prefGrid = grid.filter((r) => r.preferred).length;
const prefBase = base.filter((r) => r.preferred).length;
const same = grid.filter((r) => r.preference === 'same').length;
const neither = grid.filter((r) => r.preference === 'neither').length;

const lines: string[] = [];
const L = (s = '') => lines.push(s);
L(`# GRID recommendation evals: summary (packet ${key.version})`);
L();
L(`Generated ${new Date().toISOString()}. Two layers, reported separately.`);
L();
L('## Layer 1: system correctness');
L();
L(
  'Run `npm test -- tests/recommend.test.ts`. It checks, for every scenario (unit scenarios plus this dataset): grounding of every piece of evidence, quotes taken only from evidence, people named only from records, at most three items and one per kind, a stated "why" and "why now", a reason for everything held back, and deterministic output. Scenario tests cover dismissal, repetition, acted-on suppression, quiet states and no reconnect without a user-set rhythm.',
);
L();
L('## Team expectation vs GRID’s show/stay-quiet decision');
L();
L('Written by the team before seeing output; this is not human evaluation.');
L();
const expect = key.scenarios.map((s) => ({ s, quiet: s.grid.length === 0 }));
const qIdeal = expect.filter((x) => x.s.ideal === 'quiet');
const rIdeal = expect.filter((x) => x.s.ideal === 'recommend');
L(
  `- Should stay quiet: GRID stayed quiet in ${qIdeal.filter((x) => x.quiet).length} of ${qIdeal.length}.`,
);
L(
  `- Should recommend: GRID showed something in ${rIdeal.filter((x) => !x.quiet).length} of ${rIdeal.length}.`,
);
const misses = expect.filter((x) => (x.s.ideal === 'quiet') !== x.quiet);
if (misses.length) {
  L(`- Disagreements:`);
  misses.forEach((x) =>
    L(
      `  - ${x.s.id} ${x.s.title}: team expected ${x.s.ideal === 'quiet' ? 'quiet' : 'a recommendation'}; GRID ${x.quiet ? 'stayed quiet' : `showed ${x.s.grid.map((g) => g.kind).join(', ')}`}.`,
    ),
  );
}
L();
L('## Layer 2: human quality (blinded, GRID vs generic baseline)');
L();
if (stale.length)
  L(`> ${stale.length} result file(s) were for a different packet version and were left out.`);
if (!responses) {
  L(
    '**No completed reviews yet.** Send `evals/out/review-' +
      key.version +
      '.html` to reviewers, put their exported JSON files in `evals/results/`, and run `npm run eval:summary` again.',
  );
} else {
  L(
    `**Sample: ${reviewers} reviewer${reviewers === 1 ? '' : 's'}, ${responses} scenario judgements** (of ${packet.scenarios.length} scenarios × ${reviewers}). Treat small samples as directional.`,
  );
  L();
  L('### Preference');
  L();
  L(`| Preferred | Count | Share |`);
  L(`|---|---|---|`);
  L(`| GRID | ${prefGrid} | ${pct(prefGrid, responses)} |`);
  L(`| Generic baseline | ${prefBase} | ${pct(prefBase, responses)} |`);
  L(`| About the same | ${same} | ${pct(same, responses)} |`);
  L(`| Neither | ${neither} | ${pct(neither, responses)} |`);
  L();
  L('### Average score by dimension (1–5, lists that showed something)');
  L();
  L(`| Dimension | GRID | Baseline | n (GRID / baseline) |`);
  L(`|---|---|---|---|`);
  for (const d of DIMENSIONS) {
    const g = grid.filter((r) => !r.shownNothing && r.scores[d.id]).map((r) => r.scores[d.id]!);
    const b = base.filter((r) => !r.shownNothing && r.scores[d.id]).map((r) => r.scores[d.id]!);
    L(`| ${d.label} | ${mean(g)} | ${mean(b)} | ${g.length} / ${b.length} |`);
  }
  L();
  L('### Groundedness (hard failure: any one fails the list)');
  L();
  // A quiet list makes no claims, so only lists that showed something count.
  const failRate = (all: Row[]) => {
    const xs = all.filter((r) => !r.shownNothing);
    const n = xs.filter((r) => r.hard.length).length;
    return `${n} of ${xs.length} lists (${pct(n, xs.length)})`;
  };
  L(`- GRID: ${failRate(grid)}`);
  L(`- Baseline: ${failRate(base)}`);
  for (const h of HARD_FAILURES) {
    const g = grid.filter((r) => r.hard.includes(h.id)).length;
    const b = base.filter((r) => r.hard.includes(h.id)).length;
    if (g || b) L(`  - ${h.label}: GRID ${g}, baseline ${b}`);
  }
  L();
  L('### Staying quiet');
  L();
  const quietRows = grid.filter((r) => r.shownNothing);
  L(
    `- Times reviewers saw GRID stay quiet: ${quietRows.length}. "Right call" score: ${mean(quietRows.map((r) => r.quiet!).filter(Boolean))} / 5.`,
  );
  const qi = grid.filter((r) => r.ideal === 'quiet');
  L(
    `- In scenarios the team marked "should stay quiet" (${qi.length} judgements): reviewers preferred GRID ${qi.filter((r) => r.preferred).length}, baseline ${qi.filter((r) => r.preference === 'other').length}, same/neither ${qi.filter((r) => r.preference === 'same' || r.preference === 'neither').length}.`,
  );
  L();
  L('### Failure types (reviewer-tagged)');
  L();
  L(`| Type | GRID | Baseline |`);
  L(`|---|---|---|`);
  for (const f of FAILURE_TYPES)
    L(
      `| ${f.label} | ${grid.filter((r) => r.failures.includes(f.id)).length} | ${base.filter((r) => r.failures.includes(f.id)).length} |`,
    );
  L();
  L('### By scenario type');
  L();
  L(`| Type | Judgements | GRID preferred | Baseline preferred | Same / neither |`);
  L(`|---|---|---|---|---|`);
  for (const t of [...new Set(key.scenarios.map((s) => s.type))]) {
    const xs = grid.filter((r) => r.type === t);
    if (!xs.length) continue;
    L(
      `| ${t} | ${xs.length} | ${xs.filter((r) => r.preferred).length} | ${xs.filter((r) => r.preference === 'other').length} | ${xs.filter((r) => r.preference === 'same' || r.preference === 'neither').length} |`,
    );
  }
  L();
  // Per-scenario margin: average GRID score minus average baseline score across reviewers.
  const avg = (r: Row) => {
    const v = DIMENSIONS.map((d) => r.scores[d.id]).filter((x): x is number => !!x);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : (r.quiet ?? 0);
  };
  const margins = packet.scenarios
    .map((p) => {
      const g = grid.filter((r) => r.scenario === p.id);
      const b = base.filter((r) => r.scenario === p.id);
      // Margins compare list quality, so skip scenarios where GRID stayed quiet (scored on a different question).
      if (!g.length || g.some((r) => r.shownNothing)) return null;
      const m =
        g.reduce((n, r) => n + avg(r), 0) / g.length - b.reduce((n, r) => n + avg(r), 0) / b.length;
      return {
        id: p.id,
        title: g[0].title,
        margin: m,
        pref: g.filter((r) => r.preferred).length,
        n: g.length,
        notes: [...g, ...b].map((r) => r.note).filter(Boolean),
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.margin - a.margin);
  const show = (x: (typeof margins)[number]) => {
    const k = key.scenarios.find((s) => s.id === x.id)!;
    const p = packet.scenarios.find((s) => s.id === x.id)!;
    const out = p[k.x === 'grid' ? 'x' : 'y'];
    L(
      `- **${x.id} ${x.title}** · margin ${x.margin >= 0 ? '+' : ''}${x.margin.toFixed(2)} · GRID preferred ${x.pref}/${x.n}`,
    );
    L(
      `  - GRID showed: ${out.length ? out.map((o) => `“${o.title}”`).join('; ') : 'nothing (stayed quiet)'}`,
    );
    x.notes.slice(0, 2).forEach((n) => L(`  - Reviewer note: “${n}”`));
  };
  L(
    '### Where personalisation helped most (lists both systems showed; quiet cases are under "Staying quiet")',
  );
  L();
  margins
    .filter((m) => m.margin > 0)
    .slice(0, 3)
    .forEach(show);
  L();
  L('### Where it made things worse');
  L();
  const worse = margins
    .filter((m) => m.margin < 0)
    .reverse()
    .slice(0, 3);
  if (worse.length) worse.forEach(show);
  else L('- None in this sample.');
  if (reviewers >= 2) {
    L();
    L('### Reviewer agreement');
    L();
    let agree = 0,
      pairs = 0;
    for (const p of packet.scenarios) {
      const picks = grid
        .filter((r) => r.scenario === p.id)
        .map((r) => (r.preferred ? 'grid' : r.preference === 'other' ? 'baseline' : 'tie'));
      for (let i = 0; i < picks.length; i++)
        for (let j = i + 1; j < picks.length; j++) {
          pairs++;
          if (picks[i] === picks[j]) agree++;
        }
    }
    L(`- Pairwise agreement on preference: ${pct(agree, pairs)} (${pairs} pairs).`);
  }
}
writeFileSync(join(here, 'out/summary.md'), lines.join('\n') + '\n');

const head = [
  'reviewer',
  'scenario',
  'title',
  'type',
  'ideal',
  'system',
  'shown_nothing',
  'preference',
  ...DIMENSIONS.map((d) => d.id),
  'quiet_right_call',
  'hard_failures',
  'failure_types',
  'note',
];
const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const csv = [
  head.join(','),
  ...rows.map((r) =>
    [
      r.reviewer,
      r.scenario,
      r.title,
      r.type,
      r.ideal,
      r.system,
      r.shownNothing,
      r.preference,
      ...DIMENSIONS.map((d) => r.scores[d.id]),
      r.quiet,
      r.hard.join('|'),
      r.failures.join('|'),
      r.note,
    ]
      .map(cell)
      .join(','),
  ),
];
writeFileSync(join(here, 'out/responses.csv'), csv.join('\n') + '\n');
console.log(
  `Wrote evals/out/summary.md and responses.csv from ${reviewers} reviewer(s), ${responses} judgements.`,
);
