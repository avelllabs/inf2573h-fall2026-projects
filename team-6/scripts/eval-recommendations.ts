/* Prints what Grid would recommend for each eval scenario, with factor scores and the gate that held
   anything back. Run: npm run eval:recs */
import { recommend, WEIGHTS, PENALTY_WEIGHTS, MIN_SCORE } from '../src/lib/recommend';
import { SCENARIOS } from '../tests/recommend.scenarios';

const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s.padEnd(n));
console.log(
  `weights ${JSON.stringify(WEIGHTS)}\npenalties ${JSON.stringify(PENALTY_WEIGHTS)}\nquiet below ${MIN_SCORE}\n`,
);
for (const sc of SCENARIOS) {
  const { w, now, history } = sc.build();
  const { shown, trace } = recommend(w, { now, history });
  console.log(`■ ${sc.name}\n  ${sc.expect}`);
  if (!shown.length) console.log('  → stays quiet');
  shown.forEach((r, i) =>
    console.log(
      `  ${i + 1}. [${r.kind}] ${r.title}  (${r.score})\n     why: ${r.why}\n     now: ${r.whyNow}`,
    ),
  );
  trace
    .filter((t) => t.gate)
    .forEach((t) =>
      console.log(`     · held: ${pad(t.candidate.key, 46)} ${pad(t.gate!, 16)} ${t.score}`),
    );
  console.log('');
}
