// Gemini lists purchases from text when on-device OCR can read a whole receipt, or from an image.
// Scan rows enforce the daily limit and support review labels. Only image scans retain a photo.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { adminClient, json, preflight } from '../_shared/email.ts';
import { geminiStatus } from '../_shared/gemini.ts';
import { type HaulTrace, traceHaul } from '../_shared/langsmith.ts';
import { BUCKET, savePhoto, sweepOldPhotos } from './photos.ts';
import { COMPACT_RECEIPT_PROMPT, COMPACT_RECEIPT_SCHEMA, RECEIPT_PROMPT, promptVersion } from './prompt.ts';
import { parseHaulInput, readHaul, usesCompactReceipt } from './read.ts';
import { clientTiming } from './timing.ts';
import { authenticateScan, processScan, uuid } from './records.ts';

const admin = adminClient();
const PROMPT_VERSION = await promptVersion();
const RECEIPT_PROMPT_VERSION = await promptVersion(RECEIPT_PROMPT);
const COMPACT_RECEIPT_PROMPT_VERSION = await promptVersion(COMPACT_RECEIPT_PROMPT, COMPACT_RECEIPT_SCHEMA);

let firstRequest = true;

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const start = performance.now();
  const trace: HaulTrace = { id: crypto.randomUUID(), start: new Date().toISOString(), attempts: [] };
  const metrics: Record<string, string | number | undefined> = {
    edge_first_request: Number(firstRequest),
    edge_region: Deno.env.get('SB_REGION'),
  };
  firstRequest = false;
  let phaseStart = start;
  function mark(phase: string) {
    const now = performance.now();
    metrics[phase] = Math.round(now - phaseStart);
    phaseStart = now;
  }

  async function finish(body: Record<string, unknown>, status = 200, error?: string) {
    const serverMs = Math.round(performance.now() - start);
    const response = json({ ...body, timing: { trace_id: trace.id, server_ms: serverMs } }, status);
    const lastAttempt = trace.attempts.at(-1)?.extra.metadata;
    const metadata = {
      ...metrics,
      server_ms: serverMs,
      http_status: status,
      gemini_attempts: trace.attempts.length,
      gemini_input: lastAttempt?.gemini_input,
      gemini_model: lastAttempt?.model_version ?? lastAttempt?.ls_model_name,
    };
    console.info('haul.scan_timing', { trace_id: trace.id, ...metadata, error });
    await traceHaul(trace, metadata, error);
    return response;
  }

  try {
    const token = req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    const identity = token ? await authenticateScan(admin, token) : null;
    mark('auth_ms');
    if (!identity) return finish({ error: 'unauthorized' }, 401, 'unauthorized');

    const body = await req.json().catch(() => null);
    const input = parseHaulInput(body);
    Object.assign(metrics, clientTiming(body?.client_timing));
    mark('parse_ms');
    if (!input) return finish({ error: 'bad_image' }, 400, 'bad_image');
    if (body.scan_request_id !== undefined && !uuid(body.scan_request_id)) {
      return finish({ error: 'bad_scan_id' }, 400, 'bad_scan_id');
    }
    const scanId = body.scan_request_id ?? crypto.randomUUID();
    metrics.scan_input = input.type;
    if (input.type === 'receipt_text') metrics.receipt_lines = input.text.split('\n').length;
    else metrics.image_bytes = Math.floor(input.image.length * 0.75);
    const status = await processScan(identity, scanId);
    mark('quota_check_ms');
    if (status.status === 'saved') {
      const kind = status.kind === 'receipt' ? 'receipt' : 'groceries';
      return finish({ scan_id: scanId, kind, items: status.items });
    }
    if (status.status === 'unauthorized') return finish({ error: 'unauthorized' }, 401, 'unauthorized');
    if (status.status === 'id_conflict') return finish({ error: 'bad_scan_id' }, 409, 'bad_scan_id');
    if (status.status === 'scan_limit') return finish({ error: 'scan_limit' }, 429, 'scan_limit');

    const answer = await readHaul(input, trace, () => mark('gemini_ms'));
    mark('item_cleanup_ms');
    if ('error' in answer) {
      const status = answer.error === 'receipt_unreadable' ? 422 : geminiStatus(answer.error);
      return finish({ error: answer.error }, status, answer.error);
    }

    const kind = answer.kind === 'receipt' ? 'receipt' : 'groceries';
    const items = answer.items;
    metrics.detected_kind = kind;
    metrics.items_found = items.length;
    const photoPath = input.type === 'image'
      ? await savePhoto(admin, identity.userId, scanId, input.image, input.mimeType)
      : null;
    if (input.type === 'image') mark('photo_save_ms');
    const receiptPromptVersion = usesCompactReceipt(input) ? COMPACT_RECEIPT_PROMPT_VERSION : RECEIPT_PROMPT_VERSION;
    const saved = await processScan(identity, scanId, {
      kind: answer.kind ?? null,
      model: answer.model,
      prompt_version: input.type === 'receipt_text' ? receiptPromptVersion : PROMPT_VERSION,
      trace_id: answer.traceId,
      items,
      photo_path: photoPath,
    });
    mark('record_save_ms');
    if (saved.status === 'scan_limit') {
      if (photoPath) await admin.storage.from(BUCKET).remove([photoPath]);
      return finish({ error: 'scan_limit' }, 429, 'scan_limit');
    }
    if (saved.status === 'unauthorized') return finish({ error: 'unauthorized' }, 401, 'unauthorized');
    if (saved.status === 'id_conflict') return finish({ error: 'bad_scan_id' }, 409, 'bad_scan_id');
    if (saved.status !== 'saved') return finish({ error: 'scan_unavailable' }, 503, 'record_not_saved');
    const sweep = sweepOldPhotos(admin).catch(() => {});
    const runtime = (globalThis as typeof globalThis & { EdgeRuntime?: { waitUntil(p: Promise<void>): void } }).EdgeRuntime;
    if (runtime) runtime.waitUntil(sweep);
    return finish({ scan_id: scanId, kind: saved.kind === 'receipt' ? 'receipt' : 'groceries', items: saved.items });
  } catch {
    mark('failed_phase_ms');
    return finish({ error: 'scan_unavailable' }, 503, 'unexpected_error');
  }
});
