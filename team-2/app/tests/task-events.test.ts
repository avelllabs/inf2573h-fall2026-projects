import assert from "node:assert/strict";
import { test } from "node:test";
import { TaskEventQueue, voiceError, type TaskEvent } from "../src/lib/task-events";
import { sanitizeAnalyticsEvent } from "../src/lib/analytics";
import type { BloomData } from "../src/lib/types";

const ideaId = "11111111-1111-4111-8111-111111111111";
const empty: BloomData = { ideas: [], steps: [], materials: [], settings: { morningEnabled: false, morningTime: "08:00" } };

test("confirmed saves emit a queued action once; unrelated snapshots and failed writes cannot confirm it", () => {
  const queue = new TaskEventQueue();
  const events: TaskEvent[] = [];
  queue.add("step_completed", { idea_id: ideaId }, (data) => data.steps.some((step) => !!step.doneAt));
  queue.confirm(empty, (event) => events.push(event));
  assert.equal(events.length, 0);
  const saved = { ...empty, steps: [{ id: "step", ideaId, text: "Private", source: "you" as const, createdAt: "now", doneAt: "now" }] };
  queue.confirm(saved, (event) => events.push(event));
  queue.confirm(saved, (event) => events.push(event));
  assert.deepEqual(events, [{ name: "step_completed", properties: { idea_id: ideaId } }]);
});

test("task event schemas allow only opaque IDs, booleans, and approved enums", () => {
  const event = sanitizeAnalyticsEvent({ uuid: "event", event: "idea_created", $set: { email: "private" }, properties: {
    distinct_id: "account", session_mode: "account", idea_id: ideaId, input_method: "voice", has_first_step: true,
    has_reminder: false, title: "Private bookshelf", transcript: "Private speech", access_token: "secret",
    error_type: "Private arbitrary error", step_id: ideaId, $current_url: "https://example.test/?code=secret",
  } });
  assert.deepEqual(event?.properties, { distinct_id: "account", session_mode: "account", idea_id: ideaId, input_method: "voice", has_first_step: true, has_reminder: false });
  assert.equal(event?.$set, undefined);
  const invalid = sanitizeAnalyticsEvent({ uuid: "event", event: "voice_failed", properties: {
    voice_context: "Private label", error_type: "private error", idea_id: "private-title",
  } });
  assert.deepEqual(invalid?.properties, { session_mode: "demo" });
  assert.equal(voiceError("private error"), "other");
  assert.equal(voiceError("aborted"), "other");
  assert.equal(voiceError("not-allowed"), "not-allowed");
});
