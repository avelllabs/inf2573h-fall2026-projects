/* Writes the review packet, the answer key and the single-file review page.
   Run: npm run eval:packet   (re-run only when the dataset or recommender changes; bump PACKET_VERSION then) */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makePacket } from './packet';
import { DIMENSIONS, FAILURE_TYPES, HARD_FAILURES, PREFERENCES } from './rubric';

// A fixed clock, so the packet reads the same whenever it is opened and results stay comparable.
const NOW = Date.parse('2026-11-20T15:00:00-05:00');
const dir = join(__dirname, 'out');
mkdirSync(dir, { recursive: true });
const { packet, key } = makePacket(NOW);
// A packet version is frozen once reviewers may have it. If the recommender or dataset changed, the
// regenerated lists would no longer match what reviewers saw, so refuse rather than silently overwrite.
const existing = join(dir, 'packet.json');
if (existsSync(existing)) {
  const prev = JSON.parse(readFileSync(existing, 'utf8'));
  if (
    prev.version === packet.version &&
    JSON.stringify(prev.scenarios) !== JSON.stringify(packet.scenarios) &&
    !process.env.FORCE_PACKET
  ) {
    console.error(
      `Packet ${packet.version} would change. It is frozen for review; bump PACKET_VERSION in evals/packet.ts to make a new one.`,
    );
    process.exit(1);
  }
}
const rubric = {
  dimensions: DIMENSIONS,
  hardFailures: HARD_FAILURES,
  failureTypes: FAILURE_TYPES,
  preferences: PREFERENCES,
};
writeFileSync(join(dir, 'packet.json'), JSON.stringify(packet, null, 2));
// The key says which list is GRID. Never send it to reviewers.
writeFileSync(join(dir, 'key.json'), JSON.stringify(key, null, 2));
const html = readFileSync(join(__dirname, 'review.template.html'), 'utf8')
  .replace('/*__PACKET__*/null', JSON.stringify(packet))
  .replace('/*__RUBRIC__*/null', JSON.stringify(rubric));
writeFileSync(join(dir, `review-${packet.version}.html`), html);
console.log(
  `Wrote evals/out/packet.json, key.json and review-${packet.version}.html (${packet.scenarios.length} scenarios).`,
);
