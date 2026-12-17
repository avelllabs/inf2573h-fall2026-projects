// Scan evals. Runs scans through the same prompt, schema and clean-up as the live scan (functions/haul)
// and scores them. Keys come from your own shell; this never writes to the database.
//
// Made-up receipts (cases.json, drawn by make_receipts.py):
//   GEMINI_API_KEY=... deno run -A --no-lock supabase/evals/haul/run.ts
//
// Real scans (photo_scans rows people have saved from the review screen):
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... deno run -A --no-lock supabase/evals/haul/run.ts --source live --stored
//       scores what the model said at the time, no Gemini calls (split by model and prompt version)
//   ...plus GEMINI_API_KEY, without --stored: re-runs the kept photos through today's prompt
//
// Options: --only <id>        one case or scan id
//          --limit 50         live: newest N labelled scans (default 50)
//          --min-recall 0.9   exit 1 if recall, category or storage falls below this
// Each run is saved to results/<timestamp>.json (git-ignored: live results hold real food lists).
import { encodeBase64 } from 'jsr:@std/encoding@1/base64';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { geminiJson } from '../../functions/_shared/gemini.ts';
import { cleanItems, type HaulItem } from '../../functions/haul/items.ts';
import { PROMPT, promptVersion, SCHEMA } from '../../functions/haul/prompt.ts';
import { liveCase, needsReview, type LiveLabel } from './live.ts';
import { scoreCase, totals, type CaseScore, type EvalCase } from './score.ts';

const here = new URL('.', import.meta.url);
const args = Deno.args;
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const source = flag('--source') ?? 'fixtures';
const stored = args.includes('--stored');
const only = flag('--only');
const limit = Number(flag('--limit') ?? 50);
const minRecall = flag('--min-recall') ? Number(flag('--min-recall')) : undefined;

// Keep eval calls out of the app's LLM analytics.
Deno.env.delete('POSTHOG_API_KEY');
Deno.env.delete('LANGSMITH_API_KEY');

function need(name: string) {
  if (!Deno.env.get(name)) {
    console.error(`Set ${name} in your shell first.`);
    Deno.exit(2);
  }
}

interface Run {
  c: EvalCase;
  image?: { data: Uint8Array; mime: string };
  storedItems?: HaulItem[];
  group: string; // model and prompt version the result belongs to
  review?: boolean;
}

async function fixtureRuns(): Promise<Run[]> {
  const { cases } = JSON.parse(await Deno.readTextFile(new URL('cases.json', here))) as { cases: EvalCase[] };
  const runs: Run[] = [];
  for (const c of cases.filter((c) => !only || c.id === only)) {
    try {
      runs.push({ c, image: { data: await Deno.readFile(new URL(`images/${c.id}.jpg`, here)), mime: 'image/jpeg' }, group: '' });
    } catch {
      console.error(`No images/${c.id}.jpg. Run make_receipts.py first.`);
      Deno.exit(2);
    }
  }
  return runs;
}

async function liveRuns(): Promise<Run[]> {
  need('SUPABASE_URL');
  need('SUPABASE_SERVICE_ROLE_KEY');
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await db
    .from('photo_scans')
    .select('id, model, prompt_version, items, photo_path, label')
    .not('label', 'is', null)
    .not(stored ? 'label' : 'photo_path', 'is', null) // re-runs need the photo
    .match(only ? { id: only } : {})
    .order('labelled_at', { ascending: false })
    .limit(limit);
  if (error) {
    console.error('Could not read scans:', error.message);
    Deno.exit(2);
  }
  const runs: Run[] = [];
  for (const row of data ?? []) {
    const label = row.label as LiveLabel;
    const run: Run = { c: liveCase(row.id, label), group: `${row.model ?? '?'} · prompt ${row.prompt_version ?? '?'}`, review: needsReview(label) };
    if (stored) run.storedItems = (row.items ?? []) as HaulItem[];
    else {
      const { data: file, error: fileError } = await db.storage.from('scan-photos').download(row.photo_path);
      if (fileError || !file) continue; // swept since
      run.image = { data: new Uint8Array(await file.arrayBuffer()), mime: file.type || 'image/jpeg' };
    }
    runs.push(run);
  }
  return runs;
}

if (!stored) need('GEMINI_API_KEY');
const runs = source === 'live' ? await liveRuns() : await fixtureRuns();
if (!runs.length) {
  console.log('No scans to score yet.');
  Deno.exit(0);
}
const today = `today's prompt ${await promptVersion()}`;
const pct = (n: number) => `${Math.round(n * 100)}%`.padStart(5);

const scores: (CaseScore & { group: string; kind?: string })[] = [];
for (const run of runs) {
  let items = run.storedItems;
  let group = run.group;
  let kind: string | undefined;
  if (!items) {
    const answer = await geminiJson(
      [{ inline_data: { mime_type: run.image!.mime, data: encodeBase64(run.image!.data) } }, { text: PROMPT }],
      SCHEMA,
      0.2,
      'haul',
    );
    if ('error' in answer) {
      console.error(`${run.c.id}: scan failed (${answer.error})`);
      Deno.exit(1);
    }
    const reply = answer.data as { kind?: string; items?: unknown[] };
    items = cleanItems(reply.items);
    kind = reply.kind;
    group = `${answer.model} · ${today}`;
  }
  const s = scoreCase(run.c, items);
  scores.push({ ...s, group, kind });

  const storage = s.storageChecked ? `  storage ${s.storageRight}/${s.storageChecked}` : '';
  console.log(`\n${s.id}${run.review ? '  [check by hand]' : ''}  found ${s.found}/${s.expected}  category ${s.categoryRight}/${s.found}${storage}${kind ? `  kind ${kind}` : ''}`);
  for (const m of s.misses) {
    if (m.field === 'missing') console.log(`   missed   ${m.line}`);
    else console.log(`   ${m.field.padEnd(8)} ${m.line} -> "${m.got}" was ${m.actual}, expected ${m.expected}`);
  }
  for (const e of s.extras) console.log(`   extra    "${e}"`);
}

const groups = [...new Set(scores.map((s) => s.group))];
console.log('');
for (const g of groups) {
  const t = totals(scores.filter((s) => s.group === g));
  console.log(`${g || 'all'}:  ${t.cases} scans   recall ${pct(t.recall)}   precision ${pct(t.precision)}   category ${pct(t.category)}   storage ${pct(t.storage)}`);
}
const all = totals(scores);

await Deno.mkdir(new URL('results/', here), { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
await Deno.writeTextFile(new URL(`results/${source}-${stamp}.json`, here), JSON.stringify({ source, stored, totals: all, scores }, null, 2));

if (minRecall !== undefined && (all.recall < minRecall || all.category < minRecall || all.storage < minRecall)) {
  console.error(`Below ${pct(minRecall).trim()}.`);
  Deno.exit(1);
}
