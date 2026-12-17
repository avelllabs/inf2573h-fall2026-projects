import assert from "node:assert/strict";
import { test } from "node:test";
import { gardenDays, gardenHeadline } from "../src/lib/garden-card";

test("a garden is on day 1 the day it's planted, and counts calendar days after that", () => {
  const planted = new Date(2026, 10, 5, 23, 30).toISOString();
  assert.equal(gardenDays(planted, new Date(2026, 10, 5, 23, 45)), 1);
  assert.equal(gardenDays(planted, new Date(2026, 10, 6, 0, 5)), 2);
  assert.equal(gardenDays(planted, new Date(2026, 10, 16, 12, 0)), 12);
});

test("a clock change doesn't skip or repeat a day", () => {
  // North American clocks go back on Nov 1, 2026 and forward on Mar 14, 2027
  assert.equal(gardenDays(new Date(2026, 9, 31, 12).toISOString(), new Date(2026, 10, 2, 12)), 3);
  assert.equal(gardenDays(new Date(2027, 2, 13, 12).toISOString(), new Date(2027, 2, 15, 12)), 3);
});

test("the age never reads as nonsense", () => {
  assert.equal(gardenDays("not a date"), 1);
  assert.equal(gardenDays(new Date(2030, 0, 1).toISOString(), new Date(2026, 0, 1)), 1);
});

test("the headline names everyone, then sums up a big group", () => {
  assert.equal(gardenHeadline([], 1), "Your garden is 1 day old!");
  assert.equal(gardenHeadline(["Noor"], 12), "You & Noor's garden is 12 days old!");
  assert.equal(gardenHeadline(["Noor", "Theo", "Ana"], 2), "You, Noor, Theo & Ana's garden is 2 days old!");
  assert.equal(gardenHeadline(["Mia", "Noor", "Theo", "Ana"], 2), "You, Mia, Noor & 2 friends' garden is 2 days old!");
});

test("a very long name is shortened so the picture still fits", () => {
  assert.equal(gardenHeadline(["Bartholomew Montgomery the Third"], 3), "You & Bartholomew Montg…'s garden is 3 days old!");
});
