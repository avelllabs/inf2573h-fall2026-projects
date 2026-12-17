import assert from "node:assert/strict";
import test from "node:test";
import { appJoinLink, cleanGardenName, MAX_GARDEN_NAME } from "../src/lib/join";

test("a garden name from an invite link is trimmed, cut to length, and never empty", () => {
  assert.equal(cleanGardenName("  Zine crew  "), "Zine crew");
  assert.equal(cleanGardenName(["First", "Second"]), "First");
  assert.equal(cleanGardenName("   "), null);
  assert.equal(cleanGardenName(undefined), null);
  assert.equal(cleanGardenName("🌷".repeat(60))?.length, MAX_GARDEN_NAME * 2, "cut by characters, not UTF-16 halves");
});

test("the app link keeps the exact name, with spaces, & and + encoded", () => {
  const link = appJoinLink("Tuesday club & friends + 🌷");
  assert.match(link, /^bloom:\/\/join\?garden=/);
  assert.ok(!/[ &+]/.test(link.slice("bloom://join?".length + "garden=".length)));
  assert.equal(new URL(link).searchParams.get("garden"), "Tuesday club & friends + 🌷");
});
