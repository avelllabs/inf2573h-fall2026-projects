import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_GARDEN } from "../src/lib/garden-model";
import { GardenUnavailable, handleMessage, PROTOCOL_VERSIONS, type GardenAccess } from "../src/lib/mcp/protocol";
import { dayIn, findTool, TOOLS, type ToolContext, type ToolOutcome } from "../src/lib/mcp/tools";
import type { BloomData, Idea, Step } from "../src/lib/types";

// 9:30 on Nov 20 in Toronto (14:30 UTC)
const NOW = new Date("2026-11-20T14:30:00Z");

function context(): ToolContext {
  let n = 0;
  return { now: NOW, newId: () => `new-${++n}`, random: () => 0 };
}

function idea(id: string, patch: Partial<Idea> = {}): Idea {
  return { id, title: `Idea ${id}`, note: `Note for ${id}`, color: "cobalt", status: "growing", createdAt: "2026-11-01T12:00:00Z", lastWateredAt: "2026-11-01T12:00:00Z", ...patch };
}

function step(id: string, ideaId: string, patch: Partial<Step> = {}): Step {
  return { id, ideaId, text: `Step ${id}`, source: "you", createdAt: "2026-11-02T12:00:00Z", remindAt: null, doneAt: null, notifiedAt: null, ...patch };
}

function garden(): BloomData {
  return {
    ...EMPTY_GARDEN,
    ideas: [idea("a"), idea("b", { status: "bloomed", createdAt: "2026-10-01T12:00:00Z" })],
    steps: [
      step("s1", "a", { remindAt: "2026-11-20T23:00:00Z" }), // 6 pm in Toronto: today
      step("s2", "a", { remindAt: "2026-11-21T03:00:00Z" }), // 10 pm in Toronto on the 20th, already the 21st in UTC
      step("s3", "a", { createdAt: "2026-11-03T12:00:00Z" }),
      step("s4", "a", { doneAt: "2026-11-20T14:00:00Z" }),
    ],
    materials: [{ id: "m1", ideaId: "a", name: "A note", type: "text/plain", size: 5, createdAt: "2026-11-05T12:00:00Z", kind: "note", note: "Remember the blue" }],
  };
}

function run(name: string, args: Record<string, unknown>, data = garden()): ToolOutcome {
  return findTool(name)!.run(args, data, context());
}

// A garden in memory, with a revision like the real one
function memoryAccess(start: BloomData) {
  const box = { data: start, saves: 0 };
  const access: GardenAccess = {
    async read() { return box.data; },
    async change(edit) {
      const outcome = edit(box.data);
      if (outcome.data) { box.data = outcome.data; box.saves++; }
      return outcome;
    },
  };
  return { box, access };
}

test("today follows the person's own day, not the server's", () => {
  const today = JSON.parse(run("get_today", { timezone: "America/Toronto" }).text);
  assert.equal(today.today, "2026-11-20");
  assert.deepEqual(today.due.map((s: { id: string }) => s.id).sort(), ["s1", "s2"]);
  assert.deepEqual(today.done_today.map((s: { id: string }) => s.id), ["s4"]);
  assert.deepEqual(today.no_date.map((s: { id: string }) => s.id), ["s3"]);
  assert.equal(today.due[0].idea, "Idea a");
  // In UTC the 10 pm step is tomorrow's
  const utc = JSON.parse(run("get_today", { timezone: "UTC" }).text);
  assert.deepEqual(utc.coming_up.map((s: { id: string }) => s.id), ["s2"]);
  assert.equal(dayIn("Asia/Shanghai")(NOW), "2026-11-20");
  assert.throws(() => run("get_today", { timezone: "Mars/Olympus" }), /isn't a time zone/);
});

test("ideas list shows progress and the next step, growing by default", () => {
  const growing = JSON.parse(run("list_ideas", {}).text);
  assert.equal(growing.count, 1);
  assert.equal(growing.ideas[0].steps_done, 1);
  assert.equal(growing.ideas[0].steps_open, 3);
  assert.equal(growing.ideas[0].next_step.id, "s1");
  assert.equal(JSON.parse(run("list_ideas", { status: "all" }).text).count, 2);
  const full = JSON.parse(run("get_idea", { idea_id: "a" }).text);
  assert.equal(full.steps.length, 4);
  assert.equal(full.materials[0].text, "Remember the blue");
  assert.throws(() => run("get_idea", { idea_id: "nope" }), /list_ideas/);
});

test("planting makes an idea the app would make, marked as from the connector", () => {
  const before = garden();
  const outcome = run("plant_idea", { note: "learn to make dumplings\nwith grandma's recipe", steps: [{ text: "Call grandma", remind_at: "2026-11-21T10:00:00-05:00" }, { text: "Buy flour" }] }, before);
  const planted = outcome.data!.ideas[0];
  assert.equal(planted.title, "Learn to make dumplings");
  assert.equal(planted.status, "growing");
  assert.equal(planted.color, "cobalt");
  assert.equal(planted.via, "connector");
  const steps = outcome.data!.steps.filter((s) => s.ideaId === planted.id);
  assert.deepEqual(steps.map((s) => s.text), ["Call grandma", "Buy flour"]);
  assert.equal(steps[0].remindAt, "2026-11-21T15:00:00.000Z");
  assert.ok(steps[0].createdAt < steps[1].createdAt, "steps keep their order");
  assert.equal(steps[0].source, "you");
  assert.equal(before.ideas.length, 2, "the garden it was given isn't changed in place");
  assert.throws(() => run("plant_idea", { note: "  " }), /required/);
  assert.throws(() => run("plant_idea", { note: "x", steps: [{ text: "a", remind_at: "tomorrow" }] }), /offset/);
  assert.throws(() => run("plant_idea", { note: "x", steps: Array.from({ length: 11 }, () => ({ text: "a" })) }), /at most 10/);
});

test("steps are added to growing ideas only, after the others", () => {
  const added = run("add_steps", { idea_id: "a", steps: [{ text: "Sketch it" }] });
  assert.equal(added.data!.steps.at(-1)!.text, "Sketch it");
  assert.equal(added.data!.steps.at(-1)!.via, "connector");
  assert.throws(() => run("add_steps", { idea_id: "b", steps: [{ text: "More" }] }), /bloomed/);
  assert.throws(() => run("add_steps", { idea_id: "a", steps: [] }), /at least one/);
});

test("ticking a step done waters its idea; ticking it again changes nothing", () => {
  const done = run("complete_step", { step_id: "s1" });
  assert.equal(done.data!.steps.find((s) => s.id === "s1")!.doneAt, NOW.toISOString());
  assert.equal(done.data!.ideas.find((i) => i.id === "a")!.lastWateredAt, NOW.toISOString());
  assert.equal(run("complete_step", { step_id: "s4" }).data, undefined);
  const undone = run("complete_step", { step_id: "s4", done: false });
  assert.equal(undone.data!.steps.find((s) => s.id === "s4")!.doneAt, null);
  assert.equal(undone.data!.ideas.find((i) => i.id === "a")!.lastWateredAt, "2026-11-01T12:00:00Z");
});

test("a changed reminder rings again; null clears it", () => {
  const data = garden();
  data.steps[0] = { ...data.steps[0], notifiedAt: "2026-11-20T23:00:00Z" };
  const moved = run("update_step", { step_id: "s1", remind_at: "2026-11-22T09:00:00-05:00" }, data).data!.steps[0];
  assert.equal(moved.remindAt, "2026-11-22T14:00:00.000Z");
  assert.equal(moved.notifiedAt, null);
  assert.equal(run("update_step", { step_id: "s1", remind_at: null }).data!.steps[0].remindAt, null);
  assert.equal(run("update_step", { step_id: "s1", text: "New words" }).data!.steps[0].text, "New words");
  assert.throws(() => run("update_step", { step_id: "s1" }), /Give new/);
});

test("no tool can delete anything", () => {
  assert.ok(TOOLS.every((t) => !t.annotations.destructiveHint));
  for (const t of TOOLS.filter((t) => !t.annotations.readOnlyHint)) assert.ok(!/delete|remove/i.test(t.name));
});

test("initialize, tools/list and notifications follow the protocol", async () => {
  const { access } = memoryAccess(garden());
  const init = await handleMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } }, access, context());
  assert.deepEqual((init as { result: { protocolVersion: string } }).result.protocolVersion, "2025-06-18");
  const newer = await handleMessage({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "2099-01-01" } }, access, context());
  assert.equal((newer as { result: { protocolVersion: string } }).result.protocolVersion, PROTOCOL_VERSIONS[0]);
  assert.equal(await handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, access, context()), null);
  const list = await handleMessage({ jsonrpc: "2.0", id: 3, method: "tools/list" }, access, context()) as { result: { tools: { name: string }[] } };
  assert.deepEqual(list.result.tools.map((t) => t.name), ["get_today", "list_ideas", "get_idea", "plant_idea", "add_steps", "complete_step", "update_step"]);
  const unknown = await handleMessage({ jsonrpc: "2.0", id: 4, method: "resources/list" }, access, context()) as { error: { code: number } };
  assert.equal(unknown.error.code, -32601);
});

test("tool calls save changes once, and report mistakes to the assistant as tool errors", async () => {
  const { box, access } = memoryAccess(garden());
  const call = (id: number, name: string, args: Record<string, unknown>) =>
    handleMessage({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }, access, context()) as Promise<{ result: { isError: boolean; content: { text: string }[] } }>;
  const read = await call(1, "list_ideas", {});
  assert.equal(read.result.isError, false);
  assert.equal(box.saves, 0, "reading saves nothing");
  const planted = await call(2, "plant_idea", { note: "Write a song" });
  assert.equal(planted.result.isError, false);
  assert.equal(box.saves, 1);
  assert.equal(box.data.ideas[0].title, "Write a song");
  const wrong = await call(3, "complete_step", { step_id: "missing" });
  assert.equal(wrong.result.isError, true);
  assert.match(wrong.result.content[0].text, /No step/);
  assert.equal(box.saves, 1);
  const missing = await handleMessage({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "delete_everything" } }, access, context()) as { error: { code: number } };
  assert.equal(missing.error.code, -32602);
});

test("a garden that can't be reached becomes a readable tool error", async () => {
  const access: GardenAccess = {
    async read() { throw new GardenUnavailable("Bloom couldn't open the garden just now. Please try again."); },
    async change() { throw new Error("socket hang up"); },
  };
  const read = await handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_today", arguments: {} } }, access, context()) as { result: { isError: boolean; content: { text: string }[] } };
  assert.equal(read.result.isError, true);
  assert.match(read.result.content[0].text, /couldn't open/);
  const write = await handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "plant_idea", arguments: { note: "x" } } }, access, context()) as { result: { isError: boolean; content: { text: string }[] } };
  assert.equal(write.result.isError, true);
  assert.doesNotMatch(write.result.content[0].text, /socket/, "internal errors aren't passed on");
});
