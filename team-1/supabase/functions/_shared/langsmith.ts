type Usage = { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; totalTokenCount?: number };
type Trace = { feature: 'haul' | 'recipes'; model: string; start: string; attempt: number; status?: number; error?: string; usage?: Usage; geminiInput?: 'image' | 'receipt_text'; modelVersion?: string };

export type HaulTrace = {
  id: string;
  start: string;
  attempts: GeminiRun[];
};

function dottedOrder(start: string, id: string): string {
  return start.replace(/[-:.]/g, '').replace('Z', '000Z') + id;
}

// Only operational metadata is sent: never pass prompts, photos, model output, or user identifiers.
function geminiRun(trace: Trace) {
  const usage = trace.usage;
  const outputTokens = usage?.candidatesTokenCount == null && usage?.thoughtsTokenCount == null
    ? undefined : (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
  return {
    id: crypto.randomUUID(), name: `gemini.${trace.feature}`, run_type: 'llm',
    start_time: trace.start, end_time: new Date().toISOString(),
    inputs: { feature: trace.feature, gemini_input: trace.geminiInput },
    outputs: { usage_metadata: { input_tokens: usage?.promptTokenCount, output_tokens: outputTokens, total_tokens: usage?.totalTokenCount } },
    extra: { metadata: {
      ls_provider: 'google_genai', ls_model_name: trace.model, feature: trace.feature, attempt: trace.attempt,
      http_status: trace.status, scan_input: trace.geminiInput, gemini_input: trace.geminiInput, model_version: trace.modelVersion,
    } },
    ...(trace.error ? { error: trace.error } : {}),
  };
}

type GeminiRun = ReturnType<typeof geminiRun>;
let warnedMissingHaulConfig = false;

export async function traceGemini(trace: Trace, haul?: HaulTrace): Promise<void> {
  const run = geminiRun(trace);
  if (haul) {
    haul.attempts.push(run);
    return;
  }
  await sendRuns([run]);
}

export async function traceHaul(haul: HaulTrace, metadata: Record<string, string | number | undefined>, error?: string): Promise<void> {
  const parentOrder = dottedOrder(haul.start, haul.id);
  const root = {
    id: haul.id, trace_id: haul.id, dotted_order: parentOrder,
    name: 'scan.server', run_type: 'chain',
    start_time: haul.start, end_time: new Date().toISOString(),
    inputs: {}, outputs: {}, extra: { metadata },
    ...(error ? { error } : {}),
  };
  const children = haul.attempts.map((run) => ({
    ...run, trace_id: haul.id, parent_run_id: haul.id,
    dotted_order: `${parentOrder}.${dottedOrder(run.start_time, run.id)}`,
  }));
  await sendRuns([root, ...children], haul.id);
}

async function sendRuns(runs: object[], haulId?: string): Promise<void> {
  const key = Deno.env.get('LANGSMITH_API_KEY')?.trim();
  const project = Deno.env.get('LANGSMITH_PROJECT')?.trim();
  if (!key || !project) {
    if (haulId && !warnedMissingHaulConfig) {
      warnedMissingHaulConfig = true;
      console.warn('LangSmith scan tracing disabled', { missing_key: !key, missing_project: !project });
    }
    return;
  }
  const workspace = Deno.env.get('LANGSMITH_WORKSPACE_ID');
  const endpoint = (Deno.env.get('LANGSMITH_ENDPOINT') ?? 'https://api.smith.langchain.com').replace(/\/+$/, '');
  const payload = runs.map((run) => ({ ...run, session_name: project }));
  const task = Promise.resolve().then(async () => {
    const res = await fetch(`${endpoint}/runs${haulId ? '/batch' : ''}`, {
      method: 'POST',
      headers: { 'x-api-key': key, 'Content-Type': 'application/json', ...(workspace ? { 'x-tenant-id': workspace } : {}) },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify(haulId ? { post: payload } : payload[0]),
    });
    if (!res.ok) console.error('LangSmith trace failed', res.status, haulId);
    else if (haulId) console.info('haul.trace_submitted', { trace_id: haulId });
  }).catch(() => console.error('LangSmith trace failed', haulId));
  const runtime = (globalThis as typeof globalThis & { EdgeRuntime?: { waitUntil(promise: Promise<void>): void } }).EdgeRuntime;
  if (runtime) runtime.waitUntil(task);
  else await task;
}
