/* V3 → V4: the frozen V3 policy and the current policy on identical inputs, dimension by dimension.
   No overall score. Run: npm run eval:compare:v4  → evals/out/compare-v3-v4.md */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as V3 from './baselines/recommend-v3';
import * as V4 from './baselines/recommend-v4';
import { build, type Spec } from './build';
import { DATASET } from './dataset';
import { ORACLE_CORRECTIONS, currentIdeal } from './oracle';

const NOW = Date.parse('2026-11-20T15:00:00-05:00');
type Item = {
  key: string;
  kind: string;
  title: string;
  whyNow: string;
  more?: { key: string; text: string; due: string | null }[];
};
type Out = {
  shown: Item[];
  trace: {
    candidate: { key: string; kind: string; evidence: V4.Evidence[] };
    gate: string | null;
  }[];
};
const both = (spec: Spec) => {
  const { w, history, id } = build(spec, NOW);
  const v3 = V3.recommend(w, { now: NOW, history }) as unknown as Out;
  const v4 = V4.recommend(w, { now: NOW, history }) as unknown as Out;
  return { w, id, v3, v4 };
};
const keys = (o: Out) => o.shown.map((r) => r.key).join();
const line = (o: Out) =>
  o.shown
    .map((x) => `[${x.kind}] ${x.title}${x.more?.length ? ` (+${x.more.length} more open)` : ''}`)
    .join('; ') || 'quiet';
const L: string[] = [];
const P = (...s: string[]) => L.push(...(s.length ? s : ['']));

P('# Recommendation policy V3 → V4', '');
P(
  `Same inputs, fixed clock ${new Date(NOW).toISOString()} (Friday 3pm Toronto). V3 is the frozen copy in \`evals/baselines/recommend-v3.ts\`; V4 is \`src/lib/recommend.ts\`. Dimensions are reported separately; there is no overall score.`,
  '',
);

const runs = DATASET.map((d) => ({ d, ...both(d.spec) }));
const grounded = (o: Out, w: Parameters<typeof V4.verifyEvidence>[0]) =>
  o.shown.every((r) =>
    (o.trace.find((t) => t.candidate.key === r.key)?.candidate.evidence || []).every((e) =>
      V4.verifyEvidence(w, e),
    ),
  );
const agree = (o: Out, ideal: string) => (ideal === 'quiet') === (o.shown.length === 0);
const n = DATASET.length;
P(`## Across the ${n}-scenario dataset`, '');
P('| | V3 | V4 |', '|---|---|---|');
P(
  `| Recommendations shown | ${runs.reduce((s, r) => s + r.v3.shown.length, 0)} | ${runs.reduce((s, r) => s + r.v4.shown.length, 0)} |`,
  `| Grounding: every shown item’s evidence resolves | ${runs.filter((r) => grounded(r.v3, r.w)).length}/${n} | ${runs.filter((r) => grounded(r.v4, r.w)).length}/${n} |`,
  `| Restraint vs the frozen team labels | ${runs.filter((r) => agree(r.v3, r.d.ideal)).length}/${n} | ${runs.filter((r) => agree(r.v4, r.d.ideal)).length}/${n} |`,
  `| Restraint vs the current oracle (with corrections) | ${runs.filter((r) => agree(r.v3, currentIdeal(r.d))).length}/${n} | ${runs.filter((r) => agree(r.v4, currentIdeal(r.d))).length}/${n} |`,
  `| Stays quiet where quiet is expected (current oracle) | ${runs.filter((r) => currentIdeal(r.d) === 'quiet' && !r.v3.shown.length).length}/${runs.filter((r) => currentIdeal(r.d) === 'quiet').length} | ${runs.filter((r) => currentIdeal(r.d) === 'quiet' && !r.v4.shown.length).length}/${runs.filter((r) => currentIdeal(r.d) === 'quiet').length} |`,
  `| Never more than 3 | ${runs.every((r) => r.v3.shown.length <= 3) ? 'yes' : 'no'} | ${runs.every((r) => r.v4.shown.length <= 3) ? 'yes' : 'no'} |`,
  `| Open promises hidden with no trace on screen (one-per-kind) | ${runs.reduce((s, r) => s + r.v3.trace.filter((t) => t.candidate.kind === 'commitment' && t.gate === 'same-kind').length, 0)} | ${runs.reduce((s, r) => s + r.v4.trace.filter((t) => t.candidate.kind === 'commitment' && t.gate === 'same-kind').length, 0)} |`,
  `| Open promises listed under “N more open” | 0 | ${runs.reduce((s, r) => s + r.v4.shown.reduce((m, x) => m + (x.more?.length || 0), 0), 0)} |`,
  '',
);
for (const [id, c] of Object.entries(ORACLE_CORRECTIONS))
  P(`Oracle correction **${id}**: ${c.from} → ${c.to}. ${c.why}`, '');

const changed = runs.filter((r) => keys(r.v3) !== keys(r.v4));
P(`### Output or order changed in ${changed.length} of ${n} scenarios`, '');
for (const r of changed) {
  P(`- **${r.d.id} ${r.d.title}**`);
  P(`  - V3: ${line(r.v3)}`);
  P(`  - V4: ${line(r.v4)}`);
}
P('');

// Goal sensitivity: is personalisation still there after time-based ordering?
const unrelated = (s: Spec): Spec => ({
  ...s,
  profile: {
    ...s.profile,
    goal: 'Become a nurse practitioner',
    goals: ['Grow in my field'],
    interests: ['Health'],
    focus: [],
  },
});
const sens = runs.map((r) => {
  const alt = both(unrelated(r.d.spec));
  return {
    v3: r.v3.shown.length ? keys(r.v3) !== keys(alt.v3) : null,
    v4: r.v4.shown.length ? keys(r.v4) !== keys(alt.v4) : null,
  };
});
const rate = (k: 'v3' | 'v4') => {
  const xs = sens.filter((x) => x[k] !== null);
  return `${xs.filter((x) => x[k]).length}/${xs.length}`;
};
P('## Goal sensitivity (G1, G12)', '');
P(
  `- Unrelated-profile swap changes what is shown: V3 ${rate('v3')}, V4 ${rate('v4')} (scenarios that showed anything).`,
  '- V4 orders time-bound items by time, so a lower number here would be expected and acceptable; goal fit still orders items of the same urgency.',
  '',
);

// ---------- Probes ----------
const student = {
  name: 'Maya',
  stage: 'Student',
  goals: ['Land a role'],
  goal: 'Land a UX research internship',
  interests: ['Design', 'Research'],
  focus: ['user-research'],
};
const priya = { key: 'priya', name: 'Priya Shah', role: 'UX researcher', company: 'Shopify' };
const jordan = {
  key: 'jordan',
  name: 'Jordan Lee',
  role: 'Investment banking analyst',
  company: 'RBC',
};
const pastChats: Spec['chats'] = [
  { key: 'cp', person: 'priya', goal: 'UX research portfolio review', daysAgo: 4 },
  { key: 'cj', person: 'jordan', goal: 'What banking analysts do', daysAgo: 4 },
];
const base: Spec = { profile: student, people: [priya, jordan], chats: pastChats };
type Probe = {
  id: string;
  name: string;
  spec: Spec;
  read: (o: Out, id: (k: string) => string) => string;
};
const firstPromise = (o: Out) => o.shown.find((x) => x.kind === 'commitment');
const order = (o: Out) => o.shown.map((x) => x.kind).join(' → ') || 'quiet';
const probes: Probe[] = [
  {
    id: 'G13',
    name: 'Off-goal promise due tomorrow vs on-goal promise with no date',
    spec: {
      ...base,
      actions: [
        { key: 'on', chat: 'cp', text: 'I will rewrite my UX research case study intro' },
        { key: 'off', chat: 'cj', text: 'I will send Jordan my resume', dueInDays: 1 },
      ],
    },
    read: (o, id) =>
      firstPromise(o)?.key === `commitment:${id('off')}`
        ? `due one shown (“${firstPromise(o)!.whyNow}”)`
        : 'on-goal undated one shown; the due one is hidden',
  },
  {
    id: 'G13b',
    name: 'Overdue off-goal promise vs on-goal undated',
    spec: {
      ...base,
      actions: [
        { key: 'on', chat: 'cp', text: 'I will rewrite my UX research case study intro' },
        { key: 'late', chat: 'cj', text: 'I will send Jordan my transcript', dueInDays: -2 },
      ],
    },
    read: (o, id) =>
      firstPromise(o)?.key === `commitment:${id('late')}`
        ? 'overdue one shown'
        : 'overdue one hidden',
  },
  {
    id: 'G9',
    name: 'Four open promises (one due this week)',
    spec: {
      ...base,
      actions: [
        { key: 'a1', chat: 'cp', text: 'I will rewrite my case study intro' },
        { key: 'a2', chat: 'cp', text: 'I will send Priya my portfolio link' },
        { key: 'a3', chat: 'cj', text: 'I will send Jordan my resume', due_hint: 'this week' },
        { key: 'a4', chat: 'cj', text: 'I will read the article Jordan sent' },
      ],
    },
    read: (o) => {
      const p = firstPromise(o);
      return p
        ? `1 shown${p.more?.length ? `, ${p.more.length} more open` : ', no hint of the other 3'}`
        : 'none';
    },
  },
  {
    id: 'G14a',
    name: 'Chat tomorrow vs promise due today',
    spec: {
      ...base,
      chats: [
        ...pastChats!,
        { key: 'n', person: 'priya', goal: 'UX research portfolio review', inDays: 0.8 },
      ],
      actions: [{ key: 't', chat: 'cj', text: 'I will send Jordan my resume', dueInDays: 0 }],
    },
    read: order,
  },
  {
    id: 'G14b',
    name: 'Chat in 3 days vs overdue promise',
    spec: {
      ...base,
      chats: [
        ...pastChats!,
        { key: 'n', person: 'priya', goal: 'UX research portfolio review', inDays: 3 },
      ],
      actions: [{ key: 'o', chat: 'cj', text: 'I will send Jordan my resume', dueInDays: -1 }],
    },
    read: order,
  },
  {
    id: 'G14c',
    name: 'Chat tomorrow vs on-goal undated promise and practice point',
    spec: {
      ...base,
      chats: [
        ...pastChats!,
        { key: 'n', person: 'jordan', goal: 'Banking recruiting timeline', inDays: 0.8 },
      ],
      actions: [{ key: 'u', chat: 'cp', text: 'I will rewrite my UX research case study intro' }],
      practice: [
        {
          key: 'p',
          scenario: 'introduce-yourself',
          daysAgo: 1,
          improve: ['Name the research role you want first.'],
        },
      ],
    },
    read: order,
  },
  {
    id: 'G7',
    name: 'Career fair yesterday, two people added, nothing written',
    spec: {
      profile: student,
      people: [
        {
          key: 'r1',
          name: 'Lena Park',
          role: 'University recruiter',
          company: 'Shopify',
          met: 'Fall career fair',
          addedDaysAgo: 1,
        },
        {
          key: 'r2',
          name: 'Tom Reyes',
          role: 'Product manager',
          company: 'Wealthsimple',
          met: 'Fall career fair',
          addedDaysAgo: 1,
        },
      ],
      moments: [
        { key: 'm', kind: 'event', people: ['r1', 'r2'], title: 'Fall career fair', daysAgo: 1 },
      ],
    },
    read: (o) => (o.shown.length ? o.shown.map((x) => `“${x.title}”`).join('; ') : 'quiet'),
  },
];
P('## Targeted probes', '');
P('| Gap | Situation | V3 | V4 |', '|---|---|---|---|');
for (const p of probes) {
  const r = both(p.spec);
  P(`| ${p.id} | ${p.name} | ${p.read(r.v3, r.id)} | ${p.read(r.v4, r.id)} |`);
}
P('');

const dir = join(__dirname, 'out');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'compare-v3-v4.md'), L.join('\n') + '\n');
console.log('Wrote evals/out/compare-v3-v4.md');
