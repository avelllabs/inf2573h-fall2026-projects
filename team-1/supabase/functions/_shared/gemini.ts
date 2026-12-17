// Gemini (free tier) JSON calls shared by the recipes and haul functions.
import { type HaulTrace, traceGemini } from './langsmith.ts';
import { tracePostHog } from './posthog.ts';
const MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-flash-latest';
const FALLBACK_MODEL = Deno.env.get('GEMINI_FALLBACK_MODEL') ?? 'gemini-flash-lite-latest';

export type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } };
export type GeminiError = 'not_configured' | 'quota' | 'model_failed' | 'bad_output';

// Returns the model's JSON answer for the given parts and response schema.
export async function geminiJson(
  parts: GeminiPart[],
  schema: unknown,
  temperature: number,
  feature: 'haul' | 'recipes',
  scanInput?: 'image' | 'receipt_text',
  schemaFormat: 'responseSchema' | 'responseJsonSchema' = 'responseSchema',
  haulTrace?: HaulTrace,
): Promise<{ data: unknown; model: string; traceId: string } | { error: GeminiError }> {
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return { error: 'not_configured' };
  const request = JSON.stringify({
    contents: [{ role: 'user', parts }],
    generationConfig: { responseMimeType: 'application/json', [schemaFormat]: schema, temperature },
  });
  // Every attempt is traced to LangSmith and PostHog (each only if its key is set), grouped by one trace id.
  const traceId = haulTrace?.id ?? crypto.randomUUID();
  const geminiInput = feature === 'haul'
    ? (parts.some((part) => 'inline_data' in part) ? 'image' : 'receipt_text')
    : undefined;
  const trace = (t: Parameters<typeof traceGemini>[0]) => Promise.all([
    traceGemini({ ...t, geminiInput }, haulTrace),
    tracePostHog({ ...t, traceId }),
  ]);
  // Clear receipt text is already transcribed. Start with the lighter model for that route.
  const models = scanInput === 'receipt_text' ? [FALLBACK_MODEL, MODEL] : [MODEL, FALLBACK_MODEL];
  let res: Response | null = null;
  for (const [index, model] of models.entries()) {
    const start = new Date().toISOString();
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: request,
      });
    } catch (error) {
      await trace({ feature, model, start, attempt: index + 1, error: 'network_error' });
      throw error;
    }
    if (res.ok) {
      let body;
      try {
        body = await res.json();
        const text: string | undefined = body?.candidates?.[0]?.content?.parts?.[0]?.text;
        const data = JSON.parse(text ?? '');
        await trace({ feature, model, start, attempt: index + 1, status: res.status, usage: body?.usageMetadata, modelVersion: body?.modelVersion });
        return { data, model, traceId };
      } catch {
        await trace({ feature, model, start, attempt: index + 1, status: res.status, usage: body?.usageMetadata, modelVersion: body?.modelVersion, error: 'bad_output' });
        return { error: 'bad_output' };
      }
    }
    await trace({ feature, model, start, attempt: index + 1, status: res.status, error: `http_${res.status}` });
    // Provider errors can echo request content. Haul only logs the status.
    if (feature === 'haul') console.error('gemini error', model, res.status);
    else console.error('gemini error', model, res.status, await res.text());
    if (res.status !== 503 && res.status !== 500 && res.status !== 429) break;
  }
  if (!res?.ok) return { error: res?.status === 429 ? 'quota' : 'model_failed' };
  return { error: 'model_failed' };
}

export function geminiStatus(error: GeminiError): number {
  return error === 'not_configured' ? 503 : error === 'quota' ? 429 : 502;
}
