/* Builds the blinded review packet. Each scenario gets two recommendation sets, `x` and `y`. Which
   one is GRID is decided by a seeded coin per scenario and written only to the answer key, which the
   review page never loads. */
// Packet v1 was built with the V2 policy; keep building it from the frozen copy so it never drifts.
import { recommend } from './baselines/recommend-v2';
import { build } from './build';
import { baseline, type Shown } from './baseline';
import { describe } from './describe';
import { DATASET } from './dataset';

export const PACKET_VERSION = 'v1';

/** Small deterministic PRNG so the blinding is reproducible from the version string. */
function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export type PacketScenario = {
  id: string;
  situation: string;
  records: string[];
  x: Shown[];
  y: Shown[];
};
export type KeyScenario = {
  id: string;
  title: string;
  type: string;
  ideal: 'quiet' | 'recommend';
  stress: string;
  x: 'grid' | 'baseline';
  y: 'grid' | 'baseline';
  /** What GRID showed, with keys and scores, for failure analysis. */
  grid: { key: string; kind: string; score: number }[];
  held: { key: string; gate: string | null; score: number }[];
};

export function makePacket(now: number) {
  const coin = rng(`grid-evals-${PACKET_VERSION}`);
  const scenarios: PacketScenario[] = [];
  const key: KeyScenario[] = [];
  for (const s of DATASET) {
    const { w, history } = build(s.spec, now);
    const { shown, trace } = recommend(w, { now, history });
    // Blinding: GRID's own copy names the product ("Grid never sends it for you"). Reviewers see a
    // neutral word instead so the name cannot reveal which list is which. The recommender is unchanged.
    const neutral = (t: string) =>
      t.replace(/\bGRID\b|\bGrid\b/g, 'the app').replace(/(^|[.!?]\s+)the app/g, '$1The app');
    const grid: Shown[] = shown.map((r) => ({
      title: neutral(r.title),
      body: neutral(r.body),
      reason: neutral(`${r.why} ${r.whyNow}`),
    }));
    const base = baseline(w, 3);
    const gridFirst = coin() < 0.5;
    scenarios.push({
      id: s.id,
      situation: s.situation,
      records: describe(w, now, history),
      x: gridFirst ? grid : base,
      y: gridFirst ? base : grid,
    });
    key.push({
      id: s.id,
      title: s.title,
      type: s.type,
      ideal: s.ideal,
      stress: s.stress,
      x: gridFirst ? 'grid' : 'baseline',
      y: gridFirst ? 'baseline' : 'grid',
      grid: shown.map((r) => ({ key: r.key, kind: r.kind, score: r.score })),
      held: trace
        .filter((t) => t.gate)
        .map((t) => ({ key: t.candidate.key, gate: t.gate, score: t.score })),
    });
  }
  return {
    packet: { version: PACKET_VERSION, generatedAt: new Date(now).toISOString(), scenarios },
    key: { version: PACKET_VERSION, scenarios: key },
  };
}
