# Sketch 1 — real AI companion

A local, text-only companion to the [Figma critique prototype](https://www.figma.com/design/j0q0MZCixFHEMoc53MNssG). The native Figma conversation screens are illustrative states. This companion accepts free-form messages and requests fresh responses from the model available to the host's ChatGPT/Codex account.

## Run

Requires Python 3.11+ and an official Codex build supporting the App Server protocol, including `environments: []`. No Python packages are required.

```powershell
python health-app/ai-companion/server.py --codex 'C:/path/to/codex.exe'
```

Open **http://127.0.0.1:8766/** on that computer. If a managed ChatGPT sign-in is already available, the page reports **ChatGPT signed in**. A successful model reply changes that status to **Real AI replied**. Otherwise select **Connect**, follow the official sign-in link, and select **Recheck** after finishing. The program never opens an auth window by itself and never reads, exports or embeds an OAuth token. Do not put credentials in the source tree or Figma.

Run from a normal user terminal if a sandbox cannot resolve the Codex home. The service does not modify the user's Codex configuration; process and thread overrides disable computer capabilities. It reads connector names from the official tool inventory, applies per-connector disablement to a fresh thread, and verifies the resulting inventory before generation. If the current Codex profile still exposes MCP connectors, the first message fails closed before a model turn. That installation needs an isolated supported configuration rather than bypassing the check.

The listener is bound to 127.0.0.1. Group members can use it in an attended session on the host's computer. The local link is **not** a public endpoint and will not reach Eddie's computer from somebody else's phone or laptop. They can independently run it with their own authorized Codex login. Figma comments and prototype navigation can be used separately by the group.

## What is real, and what remains a design

- Real: free-form conversation, goal/equipment/experience/time/food context sent with each message, multi-turn follow-up, account readiness, managed ChatGPT login, explicit error states, fresh-conversation reset.
- Draft only: meal and fitness plans are AI text for review. There is no plan database, workout or nutrition logging, posture evaluation, wearable connection, or write-back to Figma.
- The model follows the account's available default. Access and usage limits are the host account's Codex limits; this is not an independent unlimited API entitlement.
- Messages are sent to OpenAI through the official Codex service. The UI stores no browser history or profile in local storage. Codex threads are requested as ephemeral. This does not promise zero provider-side retention. Use fictional or non-sensitive details for class critiques.
- Refreshing removes displayed conversation and resets the active local thread, so invisible earlier conversation cannot influence the next reply. **Start over** does the same while keeping the starting-point fields on screen. No conversation export is implemented. Use one tab per attended session.

## Boundaries

- Fixed HTTP endpoints, exact loopback Host/Origin checks, HttpOnly SameSite session cookies, CSRF token on writes, no CORS, no directory listing or arbitrary file routes.
- Bounded payload and field sizes, one live model turn at a time, two-minute reply timeout.
- `shell=False`; user text is only a JSON text input, never a subprocess argument or command.
- Shell/exec, apps/plugins, browser/computer use, image tools, hooks, multi-agent and web search are disabled. Every thread and turn sets `environments: []`; no dynamic tools are provided; MCP inventory must be empty or explicitly disabled with no tools/resources before generation. Unexpected tool events stop the process, and server-initiated requests are never approved.
- Health content is general educational planning. The assistant asks about constraints, labels drafts and estimates, distinguishes planned/actual records, and avoids claiming to assess physical form or diagnose injuries.

This is a local research prototype, not a remotely deployed multi-user health service. Before deployment, use a supported application backend with appropriate account, privacy, abuse-control and persistence design.

## Verification

```powershell
python -m unittest discover -s health-app/ai-companion -p test_server.py -v
```

Offline tests cover Host/Origin/CSRF checks, bounded input, restricted static serving, account/session requirements, upstream errors and MCP fail-closed behavior. They do not prove a live account is connected. Record live model verification separately rather than substituting mocked responses.

Verified on 2026-09-24: 13 offline tests passed, plus 8 browser interaction checks at a 390 px mobile viewport. One live, synthetic Chinese message returned HTTP 200 from the account's default `gpt-6-astra` model after the MCP disablement check passed. The response asked whether the beginner preferred light whole-body movement or basic strength work. The test conversation was reset afterward. This verifies the connection and one text reply; it does not validate the quality of generated meal plans, exercise plans, clinical advice, or every account configuration.

Official references: [Codex App Server](https://learn.chatgpt.com/docs/app-server), [Codex authentication](https://learn.chatgpt.com/docs/auth), [configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference). Protocol details were checked against the installed Codex-generated JSON schemas on 2026-09-24.
