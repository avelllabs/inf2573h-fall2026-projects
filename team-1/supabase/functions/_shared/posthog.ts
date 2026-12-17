type Usage = { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; totalTokenCount?: number };
type Trace = {
  feature: 'haul' | 'recipes';
  model: string;
  start: string;
  attempt: number;
  traceId: string;
  status?: number;
  error?: string;
  usage?: Usage;
};

// PostHog LLM analytics, as one `$ai_generation` event per Gemini attempt (same data as langsmith.ts).
// Only operational metadata is sent: never pass prompts, photos, model output, or user identifiers.
export async function tracePostHog(trace: Trace): Promise<void> {
  const key = Deno.env.get('POSTHOG_API_KEY');
  if (!key) return;
  const host = (Deno.env.get('POSTHOG_HOST') ?? 'https://us.i.posthog.com').replace(/\/$/, '');
  const usage = trace.usage;
  const outputTokens = usage?.candidatesTokenCount == null && usage?.thoughtsTokenCount == null
    ? undefined : (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
  const task = fetch(`${host}/i/v0/e/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      api_key: key,
      event: '$ai_generation',
      properties: {
        // One shared server id, and no person profile, so no user is identified.
        distinct_id: 'fridgepal-edge-functions',
        $process_person_profile: false,
        $ai_trace_id: trace.traceId,
        $ai_session_id: null,
        $ai_span_name: `gemini.${trace.feature}`,
        $ai_provider: 'gemini',
        $ai_model: trace.model,
        $ai_input_tokens: usage?.promptTokenCount,
        $ai_output_tokens: outputTokens,
        $ai_latency: (Date.now() - new Date(trace.start).getTime()) / 1000,
        $ai_http_status: trace.status,
        $ai_base_url: 'https://generativelanguage.googleapis.com/v1beta',
        $ai_is_error: Boolean(trace.error),
        ...(trace.error ? { $ai_error: trace.error } : {}),
        feature: trace.feature,
        attempt: trace.attempt,
      },
    }),
  }).then((res) => { if (!res.ok) console.error('PostHog trace failed', res.status); })
    .catch(() => console.error('PostHog trace failed'));
  const runtime = (globalThis as typeof globalThis & { EdgeRuntime?: { waitUntil(promise: Promise<void>): void } }).EdgeRuntime;
  if (runtime) runtime.waitUntil(task);
  else await task;
}
