// One request to Gemini that answers in JSON. Gives no value when there's no key (see .env.example)
// or when anything goes wrong, so callers can fall back to the built-in rules. The reason is kept so a
// fallback shows up in the AI traces instead of passing silently.
// The default is Google's "latest Flash-Lite" alias: it answers in about a second (full Flash took 25 s
// or was overloaded on the free tier), and the alias keeps working when older models retire.

export type GeminiFailure = "no_key" | "timeout" | "http_error" | "bad_json" | "empty" | "network";

export type GeminiAnswer = {
  value: unknown;
  /** Why there is no value; null when Gemini answered with JSON */
  failure: GeminiFailure | null;
  model: string;
  latencyMs: number;
  httpStatus: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  /** The model's raw reply, for synthetic evaluation traces only */
  rawText: string | null;
};

export const geminiModel = () => process.env.GEMINI_MODEL || "gemini-flash-lite-latest";

export async function askGeminiDetailed(prompt: string, temperature = 0.6): Promise<GeminiAnswer> {
  const model = geminiModel();
  const started = Date.now();
  const answer = (patch: Partial<GeminiAnswer>): GeminiAnswer => ({
    value: null, failure: null, model, latencyMs: Date.now() - started, httpStatus: null, inputTokens: null, outputTokens: null, rawText: null, ...patch,
  });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return answer({ failure: "no_key", latencyMs: 0 });
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature },
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    return answer({ failure: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network" });
  }
  if (!res.ok) return answer({ failure: "http_error", httpStatus: res.status });
  try {
    const json = await res.json();
    const usage = json?.usageMetadata;
    const tokens = {
      httpStatus: res.status,
      inputTokens: typeof usage?.promptTokenCount === "number" ? usage.promptTokenCount : null,
      outputTokens: typeof usage?.candidatesTokenCount === "number" ? usage.candidatesTokenCount : null,
    };
    const text: string | undefined = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return answer({ ...tokens, failure: "empty" });
    try {
      return answer({ ...tokens, value: JSON.parse(text), rawText: text });
    } catch {
      return answer({ ...tokens, failure: "bad_json", rawText: text });
    }
  } catch {
    return answer({ failure: "bad_json", httpStatus: res.status });
  }
}

export async function askGeminiJson(prompt: string, temperature = 0.6): Promise<unknown> {
  return (await askGeminiDetailed(prompt, temperature)).value;
}
