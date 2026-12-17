/* Final eval pass after both unresolved passes: V3, V4 and V5 (current) on identical inputs, each
   dimension reported on its own. No overall score.
   Run: npm run eval:final  → evals/out/eval-final.md */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as V3 from './baselines/recommend-v3';
import * as V4 from './baselines/recommend-v4';
import * as V5 from '../src/lib/recommend';
import { plan } from '../src/lib/engagement';
import { build, type Spec } from './build';
import { DATASET } from './dataset';
import { currentIdeal } from './oracle';

const NOW = Date.parse('2026-11-20T15:00:00-05:00');
type Item = { key: string; kind: string; title: string; whyNow: string; more?: unknown[] };
type Out = {
  shown: Item[];
  trace: {
    candidate: { key: string; kind: string; evidence: V5.Evidence[] };
    gate: string | null;
  }[];
};
const POLICIES = { V3, V4, V5 } as const;
type Name = keyof typeof POLICIES;
const NAMES = Object.keys(POLICIES) as Name[];
const runAll = (spec: Spec) => {
  const { w, history, id } = build(spec, NOW);
  const out = Object.fromEntries(
    NAMES.map((n) => [n, POLICIES[n].recommend(w, { now: NOW, history }) as unknown as Out]),
  ) as Record<Name, Out>;
  return { w, id, history, out };
};
const L: string[] = [];
const P = (...s: string[]) => L.push(...(s.length ? s : ['']));
const row = (label: string, f: (n: Name) => string) =>
  P(`| ${label} | ${NAMES.map(f).join(' | ')} |`);
const head = () => P(`| | ${NAMES.join(' | ')} |`, `|---|${NAMES.map(() => '---').join('|')}|`);

P('# GRID recommendation evals: final pass', '');
P(
  `Fixed clock ${new Date(NOW).toISOString()} (Friday 3pm Toronto). V3 and V4 are frozen copies in \`evals/baselines/\`; V5 is \`src/lib/recommend.ts\`. Every dimension stands alone; there is no overall score. All of this is automated: none of it measures whether people find GRID useful (that needs the human review, not run).`,
  '',
);

const runs = DATASET.map((d) => ({ d, ...runAll(d.spec) }));
const n = runs.length;

// 1. Grounding
P('## 1. Grounding', '');
head();
row(
  'Scenarios where every shown item’s evidence resolves',
  (k) =>
    `${runs.filter((r) => r.out[k].shown.every((s) => (r.out[k].trace.find((t) => t.candidate.key === s.key)?.candidate.evidence || []).every((e) => V5.verifyEvidence(r.w, e)))).length}/${n}`,
);
row('Items shown', (k) => String(runs.reduce((s, r) => s + r.out[k].shown.length, 0)));
P('');

// 2. Restraint
P('## 2. Restraint', '');
head();
const agree = (o: Out, ideal: string) => (ideal === 'quiet') === (o.shown.length === 0);
row(
  'Agrees with the frozen team labels',
  (k) => `${runs.filter((r) => agree(r.out[k], r.d.ideal)).length}/${n}`,
);
row(
  'Agrees with the current oracle (s19 corrected, G15)',
  (k) => `${runs.filter((r) => agree(r.out[k], currentIdeal(r.d))).length}/${n}`,
);
row(
  'Quiet where quiet is expected (oracle)',
  (k) =>
    `${runs.filter((r) => currentIdeal(r.d) === 'quiet' && !r.out[k].shown.length).length}/${runs.filter((r) => currentIdeal(r.d) === 'quiet').length}`,
);
row('Never more than 3', (k) => (runs.every((r) => r.out[k].shown.length <= 3) ? 'yes' : 'no'));
P('');

// 3. Personalisation sensitivity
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
const sens = runs.map((r) => ({ r, alt: runAll(unrelated(r.d.spec)) }));
P('## 3. Personalisation sensitivity', '');
head();
row('Unrelated-profile swap changes what is shown (scenarios showing anything)', (k) => {
  const xs = sens.filter((x) => x.r.out[k].shown.length);
  return `${xs.filter((x) => x.r.out[k].shown.map((s) => s.key).join() !== x.alt.out[k].shown.map((s) => s.key).join()).length}/${xs.length}`;
});
P(
  '',
  'Read with section 4: from V4, time decides urgency and goal fit orders items of the same urgency, so a lower number here can be the intended result (s24).',
  '',
);

// Probe helpers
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
const table = (
  title: string,
  probes: { name: string; spec: Spec; read: (o: Out, id: (k: string) => string) => string }[],
  note = '',
) => {
  P(`## ${title}`, '');
  P(`| Situation | ${NAMES.join(' | ')} |`, `|---|${NAMES.map(() => '---').join('|')}|`);
  for (const p of probes) {
    const r = runAll(p.spec);
    P(`| ${p.name} | ${NAMES.map((k) => p.read(r.out[k], r.id)).join(' | ')} |`);
  }
  P('');
  if (note) P(note, '');
};
const order = (o: Out) => o.shown.map((x) => x.kind).join(' → ') || 'quiet';
const lead = (o: Out, kind: string) => o.shown.find((x) => x.kind === kind);

// 4. Temporal priority
table('4. Temporal priority', [
  {
    name: 'Chat tomorrow vs non-urgent promise',
    spec: {
      ...base,
      chats: [
        ...pastChats!,
        { key: 'n', person: 'priya', goal: 'UX research portfolio review', inDays: 0.8 },
      ],
      actions: [{ key: 'u', chat: 'cp', text: 'I will rewrite my UX research case study intro' }],
    },
    read: order,
  },
  {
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
    name: 'Off-goal chat tomorrow vs on-goal promise and practice',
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
]);

// 5. Commitment visibility
table('5. Commitment visibility', [
  {
    name: 'Off-goal promise due tomorrow vs on-goal undated',
    spec: {
      ...base,
      actions: [
        { key: 'on', chat: 'cp', text: 'I will rewrite my UX research case study intro' },
        { key: 'off', chat: 'cj', text: 'I will send Jordan my resume', dueInDays: 1 },
      ],
    },
    read: (o, id) =>
      lead(o, 'commitment')?.key === `commitment:${id('off')}` ? 'due one shown' : 'due one hidden',
  },
  {
    name: 'Four open promises',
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
      const c = lead(o, 'commitment');
      return c ? `1 shown, ${c.more?.length || 0} listed` : 'none';
    },
  },
]);
P(
  `Dataset-wide: open promises hidden with no trace on screen: ${NAMES.map((k) => `${k} ${runs.reduce((s, r) => s + r.out[k].trace.filter((t) => t.candidate.kind === 'commitment' && t.gate === 'same-kind').length, 0)}`).join(', ')}.`,
  '',
);

// 6. Post-event capture
const fair = (daysAgo: number, note = ''): Spec => ({
  profile: student,
  people: [{ ...priya, met: 'Design career fair', addedDaysAgo: 1 }],
  moments: [
    { key: 'm', kind: 'event', people: ['priya'], title: 'Design career fair', daysAgo, note },
  ],
});
const asks = (o: Out) => (o.shown.some((x) => x.kind === 'event_capture') ? 'asks' : 'quiet');
table('6. Post-event capture', [
  { name: 'Event yesterday, a person added, nothing written', spec: fair(1), read: asks },
  { name: 'Event 3.1 days ago', spec: fair(3.1), read: asks },
  {
    name: 'Event yesterday with a written note',
    spec: fair(1, 'Priya said portfolio reviews matter more than grades.'),
    read: asks,
  },
]);

// 7. Reconnect timing
const rhythm = (daysSince: number, extra: Partial<Spec> = {}): Spec => ({
  profile: student,
  people: [{ ...priya, rhythm_days: 30 }],
  chats: [{ key: 'c1', person: 'priya', goal: 'Catch up', daysAgo: daysSince }],
  ...extra,
});
const rec = (o: Out) => (o.shown.some((x) => x.kind === 'reconnect') ? 'reminder' : '—');
table('7. Reconnect timing (rhythm the user set: 30 days)', [
  { name: 'Day 29', spec: rhythm(29), read: rec },
  { name: 'Day 30 (rhythm reached)', spec: rhythm(30), read: rec },
  { name: 'Day 31', spec: rhythm(31), read: rec },
  {
    name: 'Day 45, chat with them already planned',
    spec: rhythm(45, {
      chats: [
        { key: 'c1', person: 'priya', goal: 'Catch up', daysAgo: 45 },
        { key: 'c2', person: 'priya', goal: 'Coffee', inDays: 4 },
      ],
    }),
    read: rec,
  },
]);
{
  const { w, history } = build(rhythm(60), NOW);
  const p = plan(
    w,
    { type: 'background' },
    { now: NOW, history, prefs: { notifications: 'urgent-only' } },
  );
  P(
    `Interrupt for a reconnect 30 days overdue, notifications on: ${p.interrupt ? 'yes' : 'no'} (current engagement policy; reconnect is never an interruption).`,
    '',
  );
}

// 8. Practice-intention persistence
const tn = (
  tryNext: string[],
  daysAgo: number,
  next?: { who: string; goal: string; inDays: number },
): Spec => ({
  profile: student,
  people: [priya, jordan],
  chats: [
    {
      key: 'past',
      person: 'priya',
      goal: 'Portfolio review',
      daysAgo,
      reflection: { try_next: tryNext, daysAgo },
    },
    ...(next ? [{ key: 'next', person: next.who, goal: next.goal, inDays: next.inDays }] : []),
  ],
});
const intent = (o: Out) => {
  const shown = o.shown.find(
    (x) =>
      x.kind === 'practice' &&
      (x.key.startsWith('intention:') || x.key.startsWith('practice:reflection')),
  );
  if (shown) return 'shown';
  const t = o.trace.find(
    (x) =>
      x.candidate.key.startsWith('intention:') || x.candidate.key.startsWith('practice:reflection'),
  );
  return t ? `held (${t.gate})` : 'no candidate';
};
table(
  '8. Practice-intention persistence',
  [
    {
      name: 'Skill intention, 2 days old, no chat coming up',
      spec: tn(['Ask more follow-ups'], 2),
      read: intent,
    },
    {
      name: 'Skill intention, 6.5 days old, no chat coming up',
      spec: tn(['Ask more follow-ups'], 6.5),
      read: intent,
    },
    {
      name: 'Skill intention, 40 days old, chat with Jordan in 2 days',
      spec: tn(['Ask more follow-ups'], 40, {
        who: 'jordan',
        goal: 'Banking recruiting timeline',
        inDays: 2,
      }),
      read: intent,
    },
    {
      name: 'Specific intention, chat with the same person in 3 days',
      spec: tn(['Bring my printed portfolio'], 10, {
        who: 'priya',
        goal: 'Second chat',
        inDays: 3,
      }),
      read: intent,
    },
    {
      name: 'Specific intention, unrelated chat in 2 days',
      spec: tn(['Bring my printed portfolio'], 10, {
        who: 'jordan',
        goal: 'Banking recruiting timeline',
        inDays: 2,
      }),
      read: intent,
    },
  ],
  'V3/V4 had no notion of "waiting": the intention either cleared the score line or fell below it, depending on age and how often it had been shown. V5 shows it only at a moment it fits and otherwise keeps it (trace gate "waiting-for-moment"; listed on the chat prep page).',
);

// 9. Impression accuracy
P('## 9. Impression accuracy (what "shown" means)', '');
P(
  '| | V3 | V4 | V5 |',
  '|---|---|---|---|',
  '| Definition | every Home render | ≥50% on screen for 1 s, tab visible, once per tab session | same as V4 |',
  '| Below-fold item on load | counted | not counted (browser-checked 22 Nov) | not counted (code unchanged) |',
  '| Reload in the same session | counted again | not counted again (browser-checked) | same |',
  '| Unit tests | none | 11 (`tests/exposure.test.ts`) | 11 |',
  '',
  'Thresholds are judgement calls, not validated (G18). Exposure is logged only in the browser; nothing reaches Supabase yet.',
  '',
);

const dir = join(__dirname, 'out');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'eval-final.md'), L.join('\n') + '\n');
console.log('Wrote evals/out/eval-final.md');
