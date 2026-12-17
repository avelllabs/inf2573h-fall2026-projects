/*
 * Grid's LinkedIn connector: a real MCP server (Streamable HTTP, JSON responses) at
 * /api/mcp/linkedin. Grid's own Connect LinkedIn step is an MCP client of it, and Claude can use it
 * too with a Grid token.
 *
 * What it can see, honestly: LinkedIn only shares a member's connections with approved partners, so
 * the connector works with what the user owns:
 *   - get_profile        the LinkedIn identity from "Sign in with LinkedIn" (name, email, photo)
 *   - import_connections the rows of the user's own LinkedIn data export (Connections.csv)
 *   - list_connections / search_connections   what was imported, scoped to this user only
 * Read-only towards LinkedIn: nothing is ever posted or sent.
 */
import { z } from 'zod';
import { PROTOCOL_VERSIONS, schemaOf } from './protocol';

export const connectionInput = z.object({
  name: z.string().trim().min(1).max(160),
  position: z.string().max(200).default(''),
  company: z.string().max(200).default(''),
  url: z.string().max(300).nullable().optional(),
  connected_on: z.string().max(40).nullable().optional(),
});
export type Connection = z.infer<typeof connectionInput>;
export type LinkedInIdentity = {
  connected: boolean;
  signed_in_with: 'linkedin' | 'google' | 'microsoft' | 'email' | 'sample';
  name: string | null;
  email: string | null;
  picture: string | null;
};
export type LinkedInCtx = {
  identity: () => Promise<LinkedInIdentity>;
  list: () => Promise<Connection[]>;
  /** Replaces the user's imported connections. Returns how many were saved. */
  replace: (rows: Connection[]) => Promise<number>;
};

export const SERVER = { name: 'grid-linkedin', title: 'Grid · LinkedIn', version: '1.0.0' };
const INSTRUCTIONS =
  'Reads the user’s LinkedIn identity (from Sign in with LinkedIn) and the connections they imported from their own LinkedIn data export. Read-only towards LinkedIn: it never posts, messages or invites.';

type Tool = {
  name: string;
  title: string;
  description: string;
  input: z.ZodTypeAny;
  readOnly: boolean;
  run: (ctx: LinkedInCtx, args: never) => Promise<{ text: string; data: unknown }>;
};
const match = (c: Connection, q: string) =>
  `${c.name} ${c.position} ${c.company}`.toLowerCase().includes(q.trim().toLowerCase());

export const LINKEDIN_TOOLS: Tool[] = [
  {
    name: 'get_profile',
    title: 'LinkedIn profile',
    description:
      'The signed-in user’s LinkedIn identity: name, email and photo, from Sign in with LinkedIn. connected is false if they signed in another way.',
    input: z.object({}),
    readOnly: true,
    run: async (ctx) => {
      const me = await ctx.identity();
      return {
        text: me.connected
          ? `Signed in with LinkedIn as ${me.name ?? 'this user'}.`
          : `Not signed in with LinkedIn (signed in with ${me.signed_in_with}).`,
        data: me,
      };
    },
  },
  {
    name: 'list_connections',
    title: 'List LinkedIn connections',
    description:
      'Connections the user imported from their LinkedIn data export, alphabetically. Empty until they import Connections.csv.',
    input: z.object({
      limit: z.number().int().min(1).max(500).default(100),
      offset: z.number().int().min(0).default(0),
    }),
    readOnly: true,
    run: async (ctx, args: { limit: number; offset: number }) => {
      const all = await ctx.list();
      const page = all.slice(args.offset, args.offset + args.limit);
      return {
        text: all.length
          ? `${all.length} imported connections; showing ${page.length}.`
          : 'No connections imported yet. Import Connections.csv from the LinkedIn data export.',
        data: { total: all.length, connections: page },
      };
    },
  },
  {
    name: 'search_connections',
    title: 'Search LinkedIn connections',
    description: 'Find imported connections by name, position or company.',
    input: z.object({ query: z.string().trim().min(1).max(100) }),
    readOnly: true,
    run: async (ctx, args: { query: string }) => {
      const found = (await ctx.list()).filter((c) => match(c, args.query)).slice(0, 50);
      return { text: `${found.length} connections match “${args.query}”.`, data: found };
    },
  },
  {
    name: 'import_connections',
    title: 'Import LinkedIn connections',
    description:
      'Save the rows of the user’s own LinkedIn export (Connections.csv), replacing any earlier import. Only call when the user provides their export.',
    input: z.object({ connections: z.array(connectionInput).min(1).max(5000) }),
    readOnly: false,
    run: async (ctx, args: { connections: Connection[] }) => {
      const seen = new Set<string>();
      const rows = args.connections.filter((c) => {
        const k = `${c.name}|${c.company}`.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      const saved = await ctx.replace(rows);
      return { text: `Saved ${saved} connections.`, data: { saved } };
    },
  },
];

type Rpc = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: unknown };
const err = (id: string | number | null, code: number, message: string) => ({
  jsonrpc: '2.0' as const,
  id,
  error: { code, message },
});

export async function handleLinkedIn(msg: unknown, ctx: LinkedInCtx) {
  const m = msg as Rpc;
  if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string')
    return err(null, -32600, 'Invalid request');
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
          serverInfo: SERVER,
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
          tools: LINKEDIN_TOOLS.map((t) => ({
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
      const t = LINKEDIN_TOOLS.find((x) => x.name === p?.name);
      if (!t) return err(id, -32602, `Unknown tool: ${p?.name}`);
      const args = t.input.safeParse(p.arguments ?? {});
      if (!args.success)
        return {
          jsonrpc: '2.0',
          id,
          result: { isError: true, content: [{ type: 'text', text: args.error.message }] },
        };
      try {
        const out = await t.run(ctx, args.data as never);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: `${out.text}\n${JSON.stringify(out.data, null, 2)}` }],
            structuredContent: { result: out.data },
            isError: false,
          },
        };
      } catch (e) {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: e instanceof Error ? e.message : 'Tool failed' }],
          },
        };
      }
    }
    default:
      return err(id, -32601, `Method not found: ${m.method}`);
  }
}

/** The sample workspace's connections, for "Try it with sample data" only. */
export const SAMPLE_CONNECTIONS: Connection[] = [
  { name: 'Maya Patel', position: 'Product designer', company: 'Notion' },
  { name: 'Jordan Lee', position: 'Product manager', company: 'Linear' },
  { name: 'Priya Shah', position: 'UX researcher', company: 'Shopify' },
  { name: 'Sam Kim', position: 'Senior product designer', company: 'Fable Studio' },
  { name: 'Nina Okafor', position: 'Senior analyst', company: 'RBC' },
  { name: 'Omar Haddad', position: 'Engineering manager', company: 'Wealthsimple' },
  { name: 'Grace Chen', position: 'Design lead', company: 'Shopify' },
].map((c) => ({
  ...c,
  url: `https://www.linkedin.com/in/${c.name.toLowerCase().replace(/ /g, '-')}`,
}));
