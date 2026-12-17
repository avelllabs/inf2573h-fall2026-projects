import { authorizationServer } from "@/lib/mcp/garden-access";

// Tells an AI assistant where people sign in to use the Bloom connector (/api/mcp): Supabase Auth, the same sign-in
// as the app. Answers at /.well-known/oauth-protected-resource and at …/api/mcp, since assistants ask either way.
export function GET(request: Request) {
  const origin = new URL(request.url).origin;
  const server = authorizationServer();
  if (!server) return Response.json({ error: "Bloom's cloud isn't set up on this server." }, { status: 503 });
  return Response.json(
    { resource: `${origin}/api/mcp`, authorization_servers: [server], bearer_methods_supported: ["header"], resource_name: "Bloom" },
    { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" } },
  );
}
