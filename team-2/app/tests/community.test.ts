import assert from "node:assert/strict";
import { test } from "node:test";
import { personColor, SAMPLE_TEAMMATES } from "../src/lib/community";

test("a sample teammate's avatar matches their flower", () => {
  for (const flower of SAMPLE_TEAMMATES) assert.equal(personColor(flower.author), flower.color);
});

test("a friend always gets the same colour, including names outside English", () => {
  for (const name of ["Mia", "小明", "Sijun"]) assert.equal(personColor(name), personColor(name));
  assert.ok(["periwinkle", "blush", "butter", "plum", "cobalt"].includes(personColor("小明")));
});
