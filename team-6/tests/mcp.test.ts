/* Grid as an MCP server: protocol shape, tools over the sample workspace, and safe writes. */
import { describe, expect, it } from 'vitest';
import { demoWorkspace } from '../src/lib/seed';
import { handle, PROTOCOL_VERSIONS, type Ctx } from '../src/lib/mcp/protocol';
import { TOOLS, type Change } from '../src/lib/mcp/tools';

const w = demoWorkspace('00000000-0000-4000-7000-000000000001', 'Alex');
const applied: Change[] = [];
const ctx: Ctx = { now: Date.now(), load: async () => w, apply: async (c) => void applied.push(c) };
/* eslint-disable @typescript-eslint/no-explicit-any */
const call = async (name: string, args: unknown = {}) =>
  (await handle(
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    ctx,
  )) as any;

describe('Grid MCP server', () => {
  it('initializes with a supported protocol version and the tools capability', async () => {
    const r = (await handle(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } },
      ctx,
    )) as { result: { protocolVersion: string; capabilities: object } };
    expect(r.result.protocolVersion).toBe('2025-03-26');
    expect(r.result.capabilities).toHaveProperty('tools');
    const odd = (await handle(
      { jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } },
      ctx,
    )) as { result: { protocolVersion: string } };
    expect(odd.result.protocolVersion).toBe(PROTOCOL_VERSIONS[0]);
  });
  it('does not answer notifications, and rejects unknown methods', async () => {
    expect(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }, ctx)).toBeNull();
    const r = (await handle({ jsonrpc: '2.0', id: 3, method: 'nope' }, ctx)) as {
      error: { code: number };
    };
    expect(r.error.code).toBe(-32601);
  });
  it('lists every tool with a JSON Schema and an honest read-only hint', async () => {
    const r = (await handle({ jsonrpc: '2.0', id: 4, method: 'tools/list' }, ctx)) as any;
    expect(r.result.tools).toHaveLength(TOOLS.length);
    for (const t of r.result.tools) {
      expect(t.inputSchema.type).toBe('object');
      expect(typeof t.annotations.readOnlyHint).toBe('boolean');
    }
    const writes = r.result.tools.filter(
      (t: { annotations: { readOnlyHint: boolean } }) => !t.annotations.readOnlyHint,
    );
    expect(writes.map((t: { name: string }) => t.name).sort()).toEqual([
      'complete_promise',
      'move_chat',
    ]);
  });
  it('reads people, chats, promises and next up from the workspace', async () => {
    const people = await call('list_people');
    expect(people.result.isError).toBe(false);
    expect(people.result.structuredContent.result.length).toBe(w.people.length);
    const one = await call('get_person', { person: w.people[0].name.split(' ')[0] });
    expect(one.result.structuredContent.result.name).toBe(w.people[0].name);
    const chats = await call('list_chats', { status: 'closed' });
    for (const c of chats.result.structuredContent.result) expect(c.status).toBe('Closed');
    expect((await call('list_promises')).result.isError).toBe(false);
    expect((await call('next_up')).result.structuredContent.result.length).toBeLessThanOrEqual(3);
  });
  it('bad input is a tool error, not a crash', async () => {
    expect((await call('get_person', {})).result.isError).toBe(true);
    expect((await call('get_person', { person: 'Nobody Atall' })).result.isError).toBe(true);
    expect(
      (await call('move_chat', { chat_id: w.chats[0].id, status: 'archive' })).result.isError,
    ).toBe(true);
  });
  it('writes only the two allowed fields, on the right record', async () => {
    applied.length = 0;
    const a = w.action_items.find((x) => !x.done) || w.action_items[0];
    await call('complete_promise', { promise_id: a.id });
    await call('move_chat', { chat_id: w.chats[0].id, status: 'auto' });
    expect(applied).toEqual([
      { table: 'action_items', id: a.id, set: { done: true, completed_at: expect.any(String) } },
      { table: 'chats', id: w.chats[0].id, set: { board_stage: null } },
    ]);
    await call('complete_promise', { promise_id: 'not-a-real-id' });
    expect(applied).toHaveLength(2);
  });
});
