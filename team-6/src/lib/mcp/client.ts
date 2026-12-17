/*
 * A small MCP client (Streamable HTTP, JSON responses) for Grid's own pages: initialize, then
 * tools/list and tools/call. Used by Connect LinkedIn to talk to /api/mcp/linkedin.
 */
type Result = {
  content?: { type: string; text?: string }[];
  structuredContent?: { result?: unknown };
  isError?: boolean;
};

export type McpSession = {
  server: { name: string; title?: string; version: string };
  tools: { name: string; title?: string; description?: string }[];
  call: <T = unknown>(name: string, args?: Record<string, unknown>) => Promise<T>;
};

export async function connectMcp(url: string): Promise<McpSession> {
  let next = 0;
  const post = (body: unknown) =>
    fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify(body),
    });
  const rpc = async <T>(method: string, params: unknown): Promise<T> => {
    const r = await post({ jsonrpc: '2.0', id: ++next, method, params });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error)
      throw new Error(j.error?.message || j.error || 'The connector did not answer.');
    return j.result as T;
  };
  const init = await rpc<{ serverInfo: McpSession['server'] }>('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'grid-web', version: '1.0.0' },
  });
  await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const { tools } = await rpc<{ tools: McpSession['tools'] }>('tools/list', {});
  return {
    server: init.serverInfo,
    tools,
    call: async <T>(name: string, args: Record<string, unknown> = {}) => {
      const out = await rpc<Result>('tools/call', { name, arguments: args });
      if (out.isError) throw new Error(out.content?.[0]?.text || `${name} failed`);
      return out.structuredContent?.result as T;
    },
  };
}
