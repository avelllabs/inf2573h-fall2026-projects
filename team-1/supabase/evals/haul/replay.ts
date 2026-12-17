// Compare the existing image route with locally recognized receipt lines, using
// the same Gemini client and parser as haul. Run with an untracked GEMINI_API_KEY.
import { encodeBase64 } from 'jsr:@std/encoding@1/base64';
import { receiptPurchaseLines, type RecognizedLine } from '../../../mobile/src/lib/receiptText.ts';
import { type HaulInput, readHaul } from '../../functions/haul/read.ts';
import { scoreCase, type EvalCase } from './score.ts';

interface NativeSample {
  id: string;
  pass: number;
  ocrMs: number;
  lines?: RecognizedLine[];
}

const [fixtureDir, ocrFile, resultFile, passes = '3'] = Deno.args;
if (!fixtureDir || !ocrFile || !resultFile || !Deno.env.get('GEMINI_API_KEY')) {
  throw new Error('Use replay.ts <fixture-dir> <ocr.json> <results.jsonl> [passes], with GEMINI_API_KEY set.');
}
Deno.env.delete('LANGSMITH_API_KEY');
Deno.env.delete('POSTHOG_API_KEY');

async function timed(input: HaulInput) {
  const started = performance.now();
  const result = await readHaul(input);
  return { result, ms: Math.round(performance.now() - started) };
}

const { cases } = JSON.parse(await Deno.readTextFile(`${fixtureDir}/cases.json`)) as { cases: EvalCase[] };
const samples = JSON.parse(await Deno.readTextFile(ocrFile)) as NativeSample[];
if (!samples.length) throw new Error('No device samples found.');
await Deno.writeTextFile(resultFile, '');

for (const sample of samples) {
  if (sample.pass > Number(passes)) continue;
  const fixture = cases.find((test) => test.id === sample.id);
  if (!fixture) throw new Error(`Missing answer key for ${sample.id}`);
  const image = encodeBase64(await Deno.readFile(`${fixtureDir}/images/${sample.id}.jpg`));
  const receiptText = receiptPurchaseLines(sample.lines ?? []);
  const runImage = () => timed({ type: 'image', image, mimeType: 'image/jpeg' });
  const runText = () => receiptText ? timed({ type: 'receipt_text', text: receiptText }) : Promise.resolve(null);
  let imageRun: Awaited<ReturnType<typeof runImage>>;
  let textRun: Awaited<ReturnType<typeof runText>>;
  // Alternate the order so the same route does not always run first.
  if (sample.pass % 2) {
    imageRun = await runImage();
    textRun = await runText();
  } else {
    textRun = await runText();
    imageRun = await runImage();
  }

  const acceptedText = textRun && !('error' in textRun.result) ? textRun : null;
  const fallback = acceptedText === null;
  const hybrid = acceptedText ?? imageRun;
  const record = {
    id: sample.id,
    pass: sample.pass,
    route: fallback ? 'image' : 'receipt_text',
    ocrMs: Math.round(sample.ocrMs),
    imageMs: imageRun.ms,
    textMs: textRun?.ms ?? null,
    hybridMs: Math.round(sample.ocrMs + (textRun?.ms ?? 0) + (fallback ? imageRun.ms : 0)),
    image: imageRun.result,
    hybrid: hybrid.result,
    imageScore: 'error' in imageRun.result ? null : scoreCase(fixture, imageRun.result.items),
    hybridScore: 'error' in hybrid.result ? null : scoreCase(fixture, hybrid.result.items),
  };
  await Deno.writeTextFile(resultFile, JSON.stringify(record) + '\n', { append: true });
  console.log(record.id, record.pass, record.route, record.imageMs, record.hybridMs);
}
