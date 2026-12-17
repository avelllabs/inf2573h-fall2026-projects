/* V2 → V3: runs the frozen V2 policy and the current policy on identical inputs and reports the
   differences dimension by dimension. No overall score.
   Run: npm run eval:compare  → evals/out/compare-v2-v3.md */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as V2 from './baselines/recommend-v2';
import * as V3 from './baselines/recommend-v3';
import { build, type Spec } from './build';
import { DATASET } from './dataset';

const NOW = Date.parse('2026-11-20T15:00:00-05:00');
type Out = {
  shown: { key: string; kind: string; title: string; why: string }[];
  trace: {
    candidate: { key: string; kind: string; evidence: V3.Evidence[] };
    gate: string | null;
  }[];
};
const both = (spec: Spec) => {
  const { w, history, id } = build(spec, NOW);
  const v2 = V2.recommend(w, { now: NOW, history }) as unknown as Out;
  const v3 = V3.recommend(w, { now: NOW, history }) as unknown as Out;
  return { w, id, v2, v3 };
};
const kinds = (o: Out) => o.shown.map((r) => r.kind);
const keys = (o: Out) => o.shown.map((r) => r.key).join();
const L: string[] = [];
const P = (...s: string[]) => L.push(...(s.length ? s : ['']));

P('# Recommendation policy V2 → V3', '');
P(
  `Same inputs, fixed clock ${new Date(NOW).toISOString()}. V2 is the frozen copy in \`evals/baselines/recommend-v2.ts\`; V3 is \`src/lib/recommend.ts\`. Dimensions are reported separately; there is no overall score.`,
  '',
);

// ---------- Dataset-wide ----------
const runs = DATASET.map((d) => ({ d, ...both(d.spec) }));
const grounded = (o: Out, w: Parameters<typeof V3.verifyEvidence>[0]) =>
  o.shown.every((r) =>
    (o.trace.find((t) => t.candidate.key === r.key)?.candidate.evidence || []).every((e) =>
      V3.verifyEvidence(w, e),
    ),
  );
const quietAgree = (o: Out, ideal: string) => (ideal === 'quiet') === (o.shown.length === 0);
P('## Across the 26-scenario dataset', '');
P('| | V2 | V3 |', '|---|---|---|');
P(
  `| Recommendations shown | ${runs.reduce((n, r) => n + r.v2.shown.length, 0)} | ${runs.reduce((n, r) => n + r.v3.shown.length, 0)} |`,
);
P(
  `| Grounding: every shown item’s evidence resolves | ${runs.filter((r) => grounded(r.v2, r.w)).length}/26 | ${runs.filter((r) => grounded(r.v3, r.w)).length}/26 |`,
);
P(
  `| Restraint: show/quiet matches the team’s prior expectation | ${runs.filter((r) => quietAgree(r.v2, r.d.ideal)).length}/26 | ${runs.filter((r) => quietAgree(r.v3, r.d.ideal)).length}/26 |`,
);
P(
  `| Stays quiet where the team expected quiet | ${runs.filter((r) => r.d.ideal === 'quiet' && !r.v2.shown.length).length}/8 | ${runs.filter((r) => r.d.ideal === 'quiet' && !r.v3.shown.length).length}/8 |`,
);
P(
  `| Never more than 3 | ${runs.every((r) => r.v2.shown.length <= 3) ? 'yes' : 'no'} | ${runs.every((r) => r.v3.shown.length <= 3) ? 'yes' : 'no'} |`,
);
P('');
const changed = runs.filter((r) => keys(r.v2) !== keys(r.v3));
P(`### Output changed in ${changed.length} of 26 scenarios`, '');
for (const r of changed) {
  P(`- **${r.d.id} ${r.d.title}**`);
  P(`  - V2: ${r.v2.shown.map((x) => `[${x.kind}] ${x.title}`).join('; ') || 'quiet'}`);
  P(`  - V3: ${r.v3.shown.map((x) => `[${x.kind}] ${x.title}`).join('; ') || 'quiet'}`);
}
P('');

// ---------- Goal sensitivity (G1/G12) ----------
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
    id: r.d.id,
    v2: r.v2.shown.length ? keys(r.v2) !== keys(alt.v2) : null,
    v3: r.v3.shown.length ? keys(r.v3) !== keys(alt.v3) : null,
  };
});
const rate = (k: 'v2' | 'v3') => {
  const xs = sens.filter((x) => x[k] !== null);
  return `${xs.filter((x) => x[k]).length}/${xs.length}`;
};
P('## Goal sensitivity (G1, G12)', '');
P(
  'Swap the user’s goal, interests and focus for an unrelated profile (nurse practitioner, Health). Does what GRID shows change?',
  '',
);
P(`- V2: changed in ${rate('v2')} scenarios that showed anything.`);
P(`- V3: changed in ${rate('v3')}.`);
P(
  '- Changing is not automatically good: tomorrow’s chat should stay first whatever the goal. What matters is that goal now orders items of similar urgency.',
  '',
);

// ---------- Targeted probes ----------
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
type Probe = {
  id: string;
  dim: string;
  name: string;
  spec: Spec;
  read: (o: Out, id: (k: string) => string) => string;
};
const firstKey = (o: Out, kind: string) => o.shown.find((x) => x.kind === kind);
const probes: Probe[] = [
  {
    id: 'G1',
    dim: 'Ranking / personalisation',
    name: 'Two chats in 4 days; the user’s goal changes to investment banking: which prep is first?',
    spec: {
      profile: { ...student, goal: 'Break into investment banking' },
      people: [priya, jordan],
      chats: [
        { key: 'c1', person: 'priya', goal: 'Learn how UX research teams hire interns', inDays: 4 },
        {
          key: 'c2',
          person: 'jordan',
          goal: 'Learn how investment banking analysts get hired',
          inDays: 4,
        },
      ],
    },
    read: (o, id) =>
      o.shown[0]?.key === `prep:${id('c2')}`
        ? 'banking chat first (follows the goal)'
        : o.shown[0]?.key === `prep:${id('c1')}`
          ? 'UX chat first (ignores the new goal)'
          : 'other',
  },
  {
    id: 'G3',
    dim: 'Post-conversation',
    name: 'Planned chat was yesterday, no notes',
    spec: {
      profile: student,
      people: [priya],
      chats: [{ key: 'c1', person: 'priya', goal: 'Portfolio review', inDays: -1 }],
    },
    read: (o) => (o.shown.length ? o.shown.map((x) => `“${x.title}”`).join('; ') : 'quiet'),
  },
  {
    id: 'G5',
    dim: 'Conflicting records',
    name: 'Thank-you promise open, follow-up marked sent',
    spec: {
      profile: student,
      people: [priya],
      chats: [
        {
          key: 'c1',
          person: 'priya',
          goal: 'Portfolio review',
          daysAgo: 3,
          followUpDraft: 'Hi Priya,\n\nThanks!',
          followUpSent: true,
        },
      ],
      actions: [{ key: 'a1', chat: 'c1', text: 'I will send Priya a thank-you note' }],
    },
    read: (o, id) => {
      const t = o.trace.find((x) => x.candidate.key === `commitment:${id('a1')}`);
      return firstKey(o, 'commitment') ? 'nudged to send it again' : `suppressed (${t?.gate})`;
    },
  },
  {
    id: 'G5b',
    dim: 'Conflicting records',
    name: 'Ambiguous: “follow up with Priya about the case study”, follow-up marked sent',
    spec: {
      profile: student,
      people: [priya],
      chats: [
        {
          key: 'c1',
          person: 'priya',
          goal: 'Portfolio review',
          daysAgo: 3,
          followUpDraft: 'Hi Priya,\n\nThanks!',
          followUpSent: true,
        },
      ],
      actions: [
        { key: 'a1', chat: 'c1', text: 'I will follow up with Priya about the case study' },
      ],
    },
    read: (o) => firstKey(o, 'commitment')?.title || 'not shown',
  },
  ...[29, 31, 45, 90].map((d) => ({
    id: 'G6',
    dim: 'Stale commitments',
    name: `Promise to a mentor, ${d} days old`,
    spec: {
      profile: student,
      people: [priya],
      chats: [
        { key: 'c1', person: 'priya', goal: 'Mentorship', kind: 'mentorship' as const, daysAgo: d },
      ],
      actions: [{ key: 'a1', chat: 'c1', text: 'I will send Priya an update on my applications' }],
    },
    read: (o: Out) =>
      firstKey(o, 'commitment') ? `shown: “${firstKey(o, 'commitment')!.title}”` : 'gone',
  })),
  {
    id: 'G2',
    dim: 'Ranking',
    name: 'Chats in 19h and 36h, plus a promise, a fresh reflection and practice',
    spec: {
      profile: student,
      people: [priya, jordan],
      chats: [
        {
          key: 'c1',
          person: 'priya',
          goal: 'Learn how UX research teams hire interns',
          inDays: 0.8,
        },
        { key: 'c2', person: 'jordan', goal: 'Learn how analysts get hired', inDays: 1.5 },
        {
          key: 'c3',
          person: 'priya',
          goal: 'Portfolio review',
          daysAgo: 1,
          summary: 'Lead with decisions.',
          reflection: null,
        },
      ],
      actions: [
        {
          key: 'a1',
          chat: 'c3',
          text: 'I will send Priya my case study by Friday',
          due_hint: 'Friday',
        },
      ],
      practice: [
        {
          key: 'p1',
          scenario: 'introduce-yourself',
          daysAgo: 1,
          improve: ['Name the role you want first.'],
        },
      ],
    },
    read: (o) =>
      `${kinds(o).join(', ')}${
        o.trace.some((t) => t.gate === 'displaced')
          ? ` (displaced: ${o.trace
              .filter((t) => t.gate === 'displaced')
              .map((t) => t.candidate.kind)
              .join(', ')})`
          : ''
      }`,
  },
  {
    id: 'G4',
    dim: 'Explanation / confidence',
    name: '“I will follow up” vs a specific promise, same day',
    spec: {
      profile: student,
      people: [priya, jordan],
      chats: [
        { key: 'c1', person: 'priya', goal: 'Portfolio review', daysAgo: 3 },
        { key: 'c2', person: 'jordan', goal: 'Industry chat', daysAgo: 3 },
      ],
      actions: [
        {
          key: 'a1',
          chat: 'c1',
          text: 'I will send Priya my revised case study by Friday',
          due_hint: 'Friday',
        },
        { key: 'a2', chat: 'c2', text: 'I will follow up' },
      ],
    },
    read: (o, id) => {
      const t = (
        o.trace as unknown as { candidate: { key: string; title: string }; score?: number }[]
      ).find((x) => x.candidate.key === `commitment:${id('a2')}`);
      return `vague item titled “${t?.candidate.title}”`;
    },
  },
  {
    id: 'G9',
    dim: 'Ranking (tradeoff)',
    name: 'Four open promises; one is due this week but off-goal',
    spec: {
      profile: student,
      people: [priya, jordan],
      chats: [
        { key: 'c1', person: 'priya', goal: 'Portfolio review', daysAgo: 12 },
        { key: 'c2', person: 'jordan', goal: 'Industry chat', daysAgo: 5 },
      ],
      actions: [
        { key: 'a1', chat: 'c1', text: 'I will rewrite my case study intro' },
        { key: 'a2', chat: 'c1', text: 'I will send Priya my portfolio link' },
        { key: 'a3', chat: 'c2', text: 'I will send Jordan my resume', due_hint: 'this week' },
        { key: 'a4', chat: 'c2', text: 'I will read the article Jordan sent' },
      ],
    },
    read: (o) => `shown: “${firstKey(o, 'commitment')?.title}”`,
  },
];
P('## Targeted probes', '');
P('| Gap | Dimension | Situation | V2 | V3 |', '|---|---|---|---|---|');
for (const p of probes) {
  const r = both(p.spec);
  P(`| ${p.id} | ${p.dim} | ${p.name} | ${p.read(r.v2, r.id)} | ${p.read(r.v3, r.id)} |`);
}
P('');
P(
  'Probe G9 shows a tradeoff introduced by the G1 fix: the on-goal promise now outranks the off-goal one that is due this week, and one-per-kind hides the due one.',
);
const dir = join(__dirname, 'out');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'compare-v2-v3.md'), L.join('\n') + '\n');
console.log('Wrote evals/out/compare-v2-v3.md');
