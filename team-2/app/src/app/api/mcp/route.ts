import { connectorConfigured, openGarden } from "@/lib/mcp/garden-access";
import { after } from "next/server";
import { sendTraceEvents, toolEvents, type TraceEvent } from "@/lib/ai-trace";
import { failure, handleMessage, type ToolCallObservation } from "@/lib/mcp/protocol";

// The Bloom connector: someone adds this address to Claude, ChatGPT or another assistant that supports MCP, signs in
// with Google and allows it, and the assistant can then read their garden and plant, add and tick off steps.
// Every request carries the person's own access token; without one the answer points to how to get it.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "WWW-Authenticate",
};

function unauthorized(request: Request, invalid: boolean) {
  const metadata = `${new URL(request.url).origin}/.well-known/oauth-protected-resource/api/mcp`;
  return Response.json(
    { error: invalid ? "invalid_token" : "unauthorized", error_description: "Sign in to Bloom and allow this assistant to use your garden." },
    { status: 401, headers: { ...CORS, "WWW-Authenticate": `Bearer resource_metadata="${metadata}"${invalid ? ', error="invalid_token"' : ""}` } },
  );
}

export async function POST(request: Request) {
  if (!connectorConfigured) return Response.json({ error: "Bloom's cloud isn't set up on this server." }, { status: 503, headers: CORS });
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return unauthorized(request, false);
  const garden = await openGarden(token);
  if (!garden) return unauthorized(request, true);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(failure(null, -32700, "Parse error"), { status: 400, headers: CORS });
  }
  const ctx = { now: new Date(), newId: () => crypto.randomUUID(), random: Math.random };
  // One AI trace per tool call, with the tool's name, argument names and outcome only (see lib/ai-trace.ts)
  const traces: TraceEvent[] = [];
  const observe = (call: ToolCallObservation) => {
    traces.push(...toolEvents({ traceId: crypto.randomUUID(), distinctId: garden.user.id, platform: "mcp-connector", eval: { synthetic: false }, call }));
  };
  // Older clients may send several messages in one list
  const answers = Array.isArray(body)
    ? (await Promise.all(body.map((message) => handleMessage(message, garden.access, ctx, observe)))).filter((a) => a !== null)
    : await handleMessage(body, garden.access, ctx, observe);
  if (traces.length) after(() => sendTraceEvents(traces));
  if (answers === null || (Array.isArray(answers) && !answers.length)) return new Response(null, { status: 202, headers: CORS });
  return Response.json(answers, { headers: CORS });
}

// The server keeps no open stream for the assistant to listen on
export function GET() {
  return new Response("Bloom's connector takes POST requests from an AI assistant.", { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
