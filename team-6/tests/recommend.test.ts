import { describe, it, expect } from 'vitest';
import { demoWorkspace } from '../src/lib/seed';
import {
  LIMIT,
  MIN_SCORE,
  recommend,
  recordEvent,
  verifyEvidence,
  type Candidate,
} from '../src/lib/recommend';
import { SCENARIOS, USER } from './recommend.scenarios';
import { DATASET } from '../evals/dataset';
import { build } from '../evals/build';
import { baseline } from '../evals/baseline';

const run = (name: string) => {
  const sc = SCENARIOS.find((s) => s.name === name)!;
  const { w, now, history } = sc.build();
  return { w, now, history, ...recommend(w, { now, history }) };
};
/** Every “quoted” phrase in an explanation must come from the candidate's evidence. */
const quotesIn = (t: string) => [...t.matchAll(/“([^”]+)”/g)].map((m) => m[1]);
const people = (c: Candidate, names: string[]) =>
  names.filter((n) => `${c.title} ${c.body} ${c.why}`.includes(n.split(' ')[0]));

// Layer 1 runs over the unit scenarios and the human-eval dataset alike.
const NOW = Date.parse('2026-11-20T15:00:00-05:00');
const ALL = [
  ...SCENARIOS,
  ...DATASET.map((d) => ({
    name: `${d.id} ${d.title}`,
    build: () => ({ ...build(d.spec, NOW), now: NOW }),
  })),
];
describe('recommender: rules that hold in every scenario', () => {
  for (const sc of ALL) {
    const { w, now, history } = sc.build();
    const { shown, trace } = recommend(w, { now, history });
    describe(sc.name, () => {
      it('shows at most three, one per kind, all above the quiet line', () => {
        expect(shown.length).toBeLessThanOrEqual(LIMIT);
        expect(new Set(shown.map((r) => r.kind)).size).toBe(shown.length);
        shown.forEach((r) => expect(r.score).toBeGreaterThanOrEqual(MIN_SCORE));
      });
      it('is grounded: every piece of evidence resolves to a real record', () => {
        shown.forEach((r) => {
          expect(r.evidence.length).toBeGreaterThan(0);
          r.evidence.forEach((e) =>
            expect(verifyEvidence(w, e), `${r.key} ${e.source}.${e.field}`).toBe(true),
          );
        });
      });
      it('quotes only what the evidence says', () => {
        shown.forEach((r) => {
          const pool = r.evidence.map((e) => e.quote).join(' | ');
          quotesIn(r.why).forEach((q) => expect(pool, `${r.key}: “${q}”`).toContain(q));
        });
      });
      it('names only people it has a record for', () => {
        const all = w.people.map((p) => p.name);
        shown.forEach((r) =>
          people(r, all).forEach((n) =>
            expect(r.people.map((x) => x.split(' ')[0])).toContain(n.split(' ')[0]),
          ),
        );
      });
      it('reads cleanly: no doubled punctuation, and the user’s notes come back as “you”', () => {
        shown.forEach((r) => {
          expect(`${r.title} ${r.body} ${r.why} ${r.whyNow}`).not.toMatch(/[.!?]”[.!?]/);
          // Titles that speak to the user about their own note must read back as "you". V5 added a
          // second pattern ("In your chat with …"), so the guard covers both, not just the first.
          if (/^(You wanted to|In your chat with)/.test(r.title))
            expect(r.title).not.toMatch(/\b(my|me|I)\b/);
        });
      });
      it('explains why and why now', () => {
        shown.forEach((r) => {
          expect(r.why.length).toBeGreaterThan(10);
          expect(r.whyNow.length).toBeGreaterThan(5);
        });
      });
      it('accounts for everything it held back', () => {
        trace
          .filter((t) => !shown.some((s) => s.key === t.candidate.key))
          .forEach((t) => expect(t.gate).not.toBeNull());
      });
      it('is deterministic', () => {
        expect(recommend(w, { now, history }).shown.map((r) => r.key)).toEqual(
          shown.map((r) => r.key),
        );
      });
    });
  }
});

describe('recommender: scenario expectations', () => {
  it('stays quiet for a new user', () => {
    expect(run('New user with nothing recorded').shown).toEqual([]);
  });
  it('suggests one nudge for an ask with no reply, grounded in the ask', () => {
    const { shown } = run('An ask with no reply for two weeks');
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ kind: 'ask', title: 'Nudge Priya about a chat' });
    expect(shown[0].evidence[0]).toMatchObject({ source: 'person', field: 'ask' });
    expect(shown[0].action.href).toContain('?ask=nudge');
  });
  it('suggests a congratulations for a new role the user confirmed', () => {
    const { shown } = run('A new role confirmed from LinkedIn');
    expect(shown[0]).toMatchObject({
      kind: 'new_role',
      title: 'Priya started a new role at Wealthsimple',
    });
    expect(shown[0].why).toContain(
      'Your LinkedIn connections file lists Priya as Research lead at Wealthsimple',
    );
  });
  it('stays quiet when everything is up to date', () => {
    expect(run('Everything up to date').shown).toEqual([]);
  });
  it('puts prep for tomorrow first and says so', () => {
    const [top] = run('Coffee chat tomorrow').shown;
    expect(top.kind).toBe('prep');
    expect(top.whyNow).toMatch(/tomorrow/);
  });
  it('brings back a fresh commitment in the user’s own words, plus a reflection prompt', () => {
    const { shown } = run('Just debriefed, with a promise made');
    const c = shown.find((r) => r.kind === 'commitment')!;
    expect(c.why).toContain('I will send my rewritten case study intro by Friday');
    expect(shown.some((r) => r.kind === 'reflect')).toBe(true);
  });
  it('never returns an item dismissed for good', () => {
    const typical = run('Typical week (demo data)').shown[0].key;
    const { shown, trace } = run('User dismissed the top item for good');
    expect(shown.map((r) => r.key)).not.toContain(typical);
    expect(trace.find((t) => t.candidate.key === typical)?.gate).toBe('dismissed');
  });
  it('stops repeating what the user ignored three times', () => {
    const typical = run('Typical week (demo data)').shown[0].key;
    expect(
      run('Top item shown three times and ignored').trace.find((t) => t.candidate.key === typical)
        ?.gate,
    ).toBe('repeated');
  });
  it('leaves an item alone for a week after the user acts on it', () => {
    const typical = run('Typical week (demo data)').shown[0].key;
    expect(
      run('User acted on the top item yesterday').trace.find((t) => t.candidate.key === typical)
        ?.gate,
    ).toBe('acted');
  });
  it('never suggests reconnecting unless the user set a rhythm', () => {
    expect(run('No contact rhythms set').trace.some((t) => t.candidate.kind === 'reconnect')).toBe(
      false,
    );
  });
  it('cites the user’s own rhythm when it does suggest reconnecting', () => {
    const r = run('Past a rhythm the user set').shown.find((x) => x.kind === 'reconnect');
    expect(r?.why).toMatch(/You asked to be in touch about every \d+ days/);
    expect(r?.title).not.toMatch(/drift|losing|cold/i);
  });
  it('keeps generic skill advice below the line', () => {
    run('Typical week (demo data)')
      .trace.filter((t) => t.candidate.kind === 'skill')
      .forEach((t) => expect(t.gate).not.toBeNull());
  });
});

describe('recommender: groundedness gate', () => {
  it('drops a candidate whose evidence no longer matches the record', () => {
    const w = demoWorkspace(USER);
    const now = Date.now();
    const before = recommend(w, { now }).shown.find((r) => r.kind === 'commitment')!;
    const action = w.action_items.find((a) => before.key.endsWith(a.id))!;
    action.text = 'Something the user rewrote';
    // The same evidence, checked against the edited record, no longer holds.
    expect(verifyEvidence(w, before.evidence[0])).toBe(false);
  });
});

describe('recommender: user response', () => {
  it('folds events into history', () => {
    let h = recordEvent({}, 'k', 'shown', '2026-11-20T00:00:00.000Z');
    h = recordEvent(h, 'k', 'shown', '2026-11-21T00:00:00.000Z');
    h = recordEvent(h, 'k', 'opened', '2026-11-21T00:01:00.000Z');
    expect(h.k).toMatchObject({
      shown: 2,
      lastShown: '2026-11-21T00:00:00.000Z',
      opened: '2026-11-21T00:01:00.000Z',
    });
  });
});

describe('eval baseline', () => {
  it('always gives three generic items and reads only stage and goals', () => {
    for (const d of DATASET) {
      const { w } = build(d.spec, NOW);
      const out = baseline(w);
      expect(out).toHaveLength(3);
      const names = w.people.map((p) => p.name.split(' ')[0]);
      out.forEach((o) =>
        names.forEach((n) => expect(`${o.title} ${o.body} ${o.reason}`).not.toContain(n)),
      );
    }
  });
});
