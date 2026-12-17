import { authorizationServer } from "@/lib/mcp/garden-access";

// Some assistants look for the sign-in server's details on Bloom's own address instead of following
// oauth-protected-resource. This passes on Supabase Auth's own, unchanged.
export async function GET() {
  const server = authorizationServer();
  if (!server) return Response.json({ error: "Bloom's cloud isn't set up on this server." }, { status: 503 });
  const { origin, pathname } = new URL(server);
  try {
    const answer = await fetch(`${origin}/.well-known/oauth-authorization-server${pathname}`, { signal: AbortSignal.timeout(10000) });
    return new Response(await answer.text(), {
      status: answer.status,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Cache-Control": answer.ok ? "public, max-age=3600" : "no-store" },
    });
  } catch {
    return Response.json({ error: "The sign-in server couldn't be reached." }, { status: 502 });
  }
}
