/*
 * A minimal MCP server over Streamable HTTP: JSON-RPC 2.0 requests in, JSON responses out
 * (no server-initiated streams, no sessions). Enough for tools; see https://modelcontextprotocol.io.
 */
import { z } from 'zod';
import { TOOLS, type Change } from './tools';
import type { Workspace } from '../types';

export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
export const SERVER_INFO = { name: 'grid', title: 'Grid', version: '1.0.0' };
const INSTRUCTIONS =
  'Grid is the user’s networking workspace: the people they talk to about work, their planned and past conversations, and the promises that came out of them. Read before you write; only mark a promise done or move a chat when the user asks. Grid never sends messages for the user.';

type Rpc = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: unknown };
type Reply = { jsonrpc: '2.0'; id: string | number | null; result?: unknown; error?: unknown };
export type Ctx = {
  load: () => Promise<Workspace>;
  apply: (c: Change) => Promise<void>;
  now: number;
};

const err = (id: Reply['id'], code: number, message: string): Reply => ({
  jsonrpc: '2.0',
  id,
  error: { code, message },
});

/** JSON Schema for a tool's zod input (only the shapes Grid's tools use). */
export function schemaOf(s: z.ZodTypeAny): Record<string, unknown> {
  return z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
}

export async function handle(msg: unknown, ctx: Ctx): Promise<Reply | null> {
  const m = msg as Rpc;
  if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string')
    return err(null, -32600, 'Invalid request');
  // Notifications (no id) get no reply.
  if (m.id === undefined) return null;
  const id = m.id;
  switch (m.method) {
    case 'initialize': {
      const asked = (m.params as { protocolVersion?: string })?.protocolVersion;
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion:
            asked && PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        },
      };
    }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: TOOLS.map((t) => ({
            name: t.name,
            title: t.title,
            description: t.description,
            inputSchema: schemaOf(t.input),
            annotations: { readOnlyHint: t.readOnly, destructiveHint: false, openWorldHint: false },
          })),
        },
      };
    case 'tools/call': {
      const p = m.params as { name?: string; arguments?: unknown };
      const t = TOOLS.find((x) => x.name === p?.name);
      if (!t) return err(id, -32602, `Unknown tool: ${p?.name}`);
      const args = t.input.safeParse(p.arguments ?? {});
      if (!args.success)
        return {
          jsonrpc: '2.0',
          id,
          result: { isError: true, content: [{ type: 'text', text: args.error.message }] },
        };
      const w = await ctx.load();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const out = t.run(w, args.data as any, ctx.now);
      if (out.change && !out.isError) await ctx.apply(out.change);
      const text =
        out.data === undefined ? out.text : `${out.text}\n${JSON.stringify(out.data, null, 2)}`;
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text }],
          ...(out.data !== undefined ? { structuredContent: { result: out.data } } : {}),
          isError: !!out.isError,
        },
      };
    }
    default:
      return err(id, -32601, `Method not found: ${m.method}`);
  }
}
