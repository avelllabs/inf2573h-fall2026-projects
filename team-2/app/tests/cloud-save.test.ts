import assert from "node:assert/strict";
import { test } from "node:test";
import { SaveQueue } from "../src/lib/cloud-save";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

test("serializes writes and saves the latest edit with the confirmed revision", async () => {
  const gate = deferred();
  const writes: [string, number][] = [];
  const queue = new SaveQueue(4, async (value: string, revision) => {
    writes.push([value, revision]);
    if (writes.length === 1) await gate.promise;
    return revision + 1;
  });
  const first = queue.enqueue("first");
  const second = queue.enqueue("second");
  const third = queue.enqueue("third");
  assert.equal(queue.dirty, true);
  gate.resolve();
  await Promise.all([first, second, third]);
  assert.deepEqual(writes, [["first", 4], ["third", 5]]);
  assert.equal(queue.dirty, false);
});

test("retains failed edits and retries without inventing a new revision", async () => {
  const writes: number[] = [];
  let offline = true;
  const queue = new SaveQueue(7, async (_value: string, revision) => {
    writes.push(revision);
    if (offline) throw new Error("offline");
    return revision + 1;
  });
  await assert.rejects(queue.enqueue("unsaved"), /offline/);
  assert.equal(queue.dirty, true);
  offline = false;
  await queue.flush();
  assert.deepEqual(writes, [7, 7]);
  assert.equal(queue.dirty, false);
});

test("retains the latest pending edit when an earlier write fails", async () => {
  const gate = deferred();
  const writes: string[] = [];
  let offline = true;
  const queue = new SaveQueue(0, async (value: string, revision) => {
    writes.push(value);
    await gate.promise;
    if (offline) throw new Error("offline");
    return revision + 1;
  });
  const first = queue.enqueue("first");
  queue.enqueue("latest");
  gate.resolve();
  await assert.rejects(first, /offline/);
  offline = false;
  await queue.flush();
  assert.deepEqual(writes, ["first", "latest"]);
});

test("a revision conflict remains unsaved and does not force an overwrite", async () => {
  const revisions: number[] = [];
  const queue = new SaveQueue(3, async (_value: string, revision) => {
    revisions.push(revision);
    throw new Error("garden_revision_conflict");
  });
  await assert.rejects(queue.enqueue("mine"), /garden_revision_conflict/);
  await assert.rejects(queue.flush(), /garden_revision_conflict/);
  assert.deepEqual(revisions, [3, 3]);
  assert.equal(queue.dirty, true);
});

test("stopping an old session discards queued writes and rejects new edits", async () => {
  const gate = deferred();
  const writes: string[] = [];
  const queue = new SaveQueue(1, async (value: string, revision) => {
    writes.push(value);
    await gate.promise;
    return revision + 1;
  });
  const saving = queue.enqueue("in flight");
  queue.enqueue("do not send");
  queue.stop();
  gate.resolve();
  await saving;
  await assert.rejects(queue.enqueue("new account"), /no longer open/);
  assert.deepEqual(writes, ["in flight"]);
  assert.equal(queue.dirty, false);
});
