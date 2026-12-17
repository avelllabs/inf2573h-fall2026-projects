import assert from "node:assert/strict";
import { test } from "node:test";
import { breakdownsLeft, creditsResetDate, FREE_MONTHLY_BREAKDOWNS, spendBreakdown } from "../src/lib/credits";

const nov = new Date(2026, 10, 5);
const dec = new Date(2026, 11, 2);

test("a new account starts with the full monthly allowance", () => {
  assert.equal(breakdownsLeft(undefined, nov), FREE_MONTHLY_BREAKDOWNS);
});

test("each breakdown uses one credit and the count never goes below zero", () => {
  const once = spendBreakdown(undefined, nov);
  assert.deepEqual(once, { month: "2026-11", used: 1 });
  assert.equal(breakdownsLeft(once, nov), FREE_MONTHLY_BREAKDOWNS - 1);
  assert.equal(breakdownsLeft({ month: "2026-11", used: FREE_MONTHLY_BREAKDOWNS + 5 }, nov), 0);
});

test("the allowance starts again in a new month", () => {
  const spent = { month: "2026-11", used: FREE_MONTHLY_BREAKDOWNS };
  assert.equal(breakdownsLeft(spent, nov), 0);
  assert.equal(breakdownsLeft(spent, dec), FREE_MONTHLY_BREAKDOWNS);
  assert.deepEqual(spendBreakdown(spent, dec), { month: "2026-12", used: 1 });
});

test("the reset date is the first of next month, including across a new year", () => {
  assert.match(creditsResetDate(nov), /Dec.*1|1.*Dec/);
  assert.match(creditsResetDate(dec), /Jan.*1|1.*Jan/);
});
