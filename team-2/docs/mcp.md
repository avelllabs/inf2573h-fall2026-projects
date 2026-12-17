# Bloom connector (MCP)

People can use their own garden from an AI assistant they already use, such as Claude or ChatGPT. The assistant connects to Bloom over the [Model Context Protocol](https://modelcontextprotocol.io).

It can then:
- read today's steps and the person's ideas;
- plant ideas;
- add, reword and reschedule steps;
- tick steps done.

It can't delete anything or open photos and files.

## How a person connects

1. In Bloom: **Settings → Use Bloom from your AI**, then copy the address `https://inf2573-group-two.vercel.app/api/mcp`.
2. In the assistant, add a custom connector with that address. In Claude this is **Customize → Connectors → + Add → Add custom connector** (claude.ai/customize/connectors). On Team and Enterprise plans only owners can add one.
3. The assistant opens Bloom's permission page. The person signs in with Google if needed, sees what the assistant could do, and picks **Allow**.
4. Done. Ask, for example, "What's on my Bloom list today?" or "Plant my idea about a zine and break it into small steps".

To disconnect, go to **Settings → Use Bloom from your AI → Disconnect**.

## How it works

| Piece | Where | What it does |
| --- | --- | --- |
| Endpoint | `app/src/app/api/mcp/route.ts` | Answers MCP requests over HTTP POST with JSON (Streamable HTTP, no sessions). Without a valid token it answers `401` with a `WWW-Authenticate` header that points to the metadata below. |
| Tools | `app/src/lib/mcp/tools.ts` | `get_today`, `list_ideas`, `get_idea`, `plant_idea`, `add_steps`, `complete_step`, `update_step`. Plain functions of the garden, tested in `app/tests/mcp.test.ts`. |
| Protocol | `app/src/lib/mcp/protocol.ts` | `initialize`, `ping`, `tools/list`, `tools/call`. |
| Garden access | `app/src/lib/mcp/garden-access.ts` | Opens the garden with the person's own token. Supabase's row rules apply exactly as in the app, so the server needs no `service_role` key. Saves go through `save_bloom_garden` with the revision; on a clash it re-reads and retries, so nothing made in the app is overwritten. |
| Sign-in details | `app/src/app/.well-known/…` | `oauth-protected-resource` names Supabase Auth (`https://<project>.supabase.co/auth/v1`) as the sign-in server. `oauth-authorization-server` passes on Supabase's own details for older clients. |
| Permission page | `app/src/app/oauth/consent/page.tsx` | Supabase's OAuth 2.1 server sends people here. Signed-out visitors sign in with Google and come back to this page; the entry page remembers it for that tab. |
| Settings | `app/src/components/ConnectAssistant.tsx` | Shows the address with **Copy**, the assistants already allowed, and **Disconnect** for each. |

Ideas and steps added by an assistant have `via: "connector"`. Steps keep `source: "you"`, so the app and the study's analytics treat them as the person's own, while `via` shows where they came from.

"Today" is worked out in the person's time zone. `get_today` takes `timezone` and defaults to `America/Toronto`.

The connector costs nothing to run beyond hosting: the person's own assistant does the thinking. So it's free for everyone and doesn't use Bloom's AI breakdowns. Pro stays about Bloom's built-in AI and storage.

## Switching it on (in this order)

1. **Deploy** the web app (merge to `main`), so `/api/mcp` and `/oauth/consent` are live.
2. **In Supabase** (project admin), under **Authentication → OAuth Server**:
   - turn on the OAuth 2.1 server;
   - set **Authorization Path** to `/oauth/consent`;
   - turn on **dynamic client registration**.

   **Site URL** must be `https://inf2573-group-two.vercel.app`; it already is.
3. **Try it:** connect Claude as above, ask for today's steps, and plant a test idea. Check that the idea shows up in the app and on the phone.

If the assistant fails right after **Allow**, check **JWT signing keys** in Supabase. An assistant that asks for the `openid` scope needs RS256 or ES256 keys rather than the older HS256. Don't switch keys without the team: it affects everyone's sign-in.

## Limits

- Supabase's OAuth 2.1 server is in beta.
- Supabase access tokens don't name Bloom as their audience. A Bloom app token would also work at `/api/mcp`, but it reaches only that same person's garden.
- No resources or prompts yet; tools only.
