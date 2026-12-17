import { assertEquals } from 'jsr:@std/assert@1';
import { tracePostHog } from './posthog.ts';

Deno.test('sends one metadata-only $ai_generation event', async () => {
  Deno.env.set('POSTHOG_API_KEY', 'phc_test');
  Deno.env.set('POSTHOG_HOST', 'https://example.posthog.test/');
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = ((url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return Promise.resolve(new Response('{}', { status: 200 }));
  }) as typeof fetch;
  try {
    await tracePostHog({
      feature: 'haul', model: 'gemini-flash-latest', start: new Date(Date.now() - 1500).toISOString(), attempt: 1, traceId: 't-1', status: 200,
      usage: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 5 },
    });
  } finally {
    globalThis.fetch = realFetch;
  }
  assertEquals(calls.length, 1);
  assertEquals(calls[0].url, 'https://example.posthog.test/i/v0/e/');
  const props = calls[0].body.properties as Record<string, unknown>;
  assertEquals(calls[0].body.event, '$ai_generation');
  assertEquals(props.$ai_trace_id, 't-1');
  assertEquals(props.$ai_input_tokens, 100);
  assertEquals(props.$ai_output_tokens, 25);
  assertEquals(props.$ai_is_error, false);
  assertEquals(props.$process_person_profile, false);
  assertEquals('$ai_input' in props || '$ai_output_choices' in props, false);
});

Deno.test('does nothing without a key', async () => {
  Deno.env.delete('POSTHOG_API_KEY');
  let called = false;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (() => { called = true; return Promise.resolve(new Response('{}')); }) as typeof fetch;
  try {
    await tracePostHog({ feature: 'recipes', model: 'm', start: new Date().toISOString(), attempt: 1, traceId: 't' });
  } finally {
    globalThis.fetch = realFetch;
  }
  assertEquals(called, false);
});
