import assert from "node:assert/strict";
import { test } from "node:test";
import { ALL_FLOWERS, FIRST_FLOWERS, flowerOf, flowersToPlant, foundBy, foundFlowers, pickFlower } from "../src/lib/flower-kinds";
import { SPECIES, STARTERS } from "../src/lib/garden-art/flowers";
import { sampleData } from "../src/lib/sample";
import type { Idea } from "../src/lib/types";

const idea = (id: string, extra: Partial<Idea> = {}): Idea => ({
  id, title: id, note: "", color: "cobalt", status: "growing", createdAt: "2026-11-01T10:00:00.000Z", lastWateredAt: "2026-11-01T10:00:00.000Z", ...extra,
});
const bloomed = (id: string, at: string) => idea(id, { status: "bloomed", finishedAt: at });

test("every kind of flower has a drawing, and the first five are the ones the garden always had", () => {
  for (const kind of ALL_FLOWERS) assert.ok(SPECIES.some((s) => s.id === kind), kind);
  assert.equal(ALL_FLOWERS.length, SPECIES.length);
  assert.deepEqual(FIRST_FLOWERS, STARTERS);
});

test("an idea planted before there was a choice keeps the kind it always had, from its id", () => {
  // the same rule as before: one of the first five, by the id's hash
  assert.equal(flowerOf(idea("s-cat")), "tulip");
  assert.equal(flowerOf(idea("s-cat", { flower: "lotus" })), "lotus");
  // a kind this version doesn't know falls back rather than breaking
  assert.equal(flowerOf(idea("s-cat", { flower: "sunflower" })), "tulip");
});

test("each idea that blooms finds the next flower, oldest bloom first", () => {
  const ideas = [bloomed("b", "2026-11-20T10:00:00.000Z"), idea("g"), bloomed("a", "2026-11-10T10:00:00.000Z"), idea("c", { status: "composted" })];
  const found = foundFlowers(ideas);
  assert.deepEqual(found.map((f) => [f.kind, f.by.id, f.at]), [["lotus", "a", "2026-11-10T10:00:00.000Z"], ["plum", "b", "2026-11-20T10:00:00.000Z"]]);
  assert.deepEqual(flowersToPlant(ideas), [...FIRST_FLOWERS, "lotus", "plum"]);
  assert.equal(foundBy(ideas, "b")?.kind, "plum");
  assert.equal(foundBy(ideas, "g"), undefined);
});

test("after seven blooms every flower is found, and more blooms find nothing new", () => {
  const ideas = Array.from({ length: 9 }, (_, i) => bloomed(`i${i}`, `2026-11-${String(10 + i).padStart(2, "0")}T10:00:00.000Z`));
  assert.equal(foundFlowers(ideas).length, 7);
  assert.equal(foundBy(ideas, "i8"), undefined);
  assert.deepEqual(flowersToPlant(ideas), ALL_FLOWERS);
});

test("a new idea grows any of the garden's flowers, picked at random", () => {
  const ideas = [bloomed("a", "2026-11-10T10:00:00.000Z")];
  assert.equal(pickFlower(ideas, () => 0), "cosmos");
  assert.equal(pickFlower(ideas, () => 0.999), "lotus");
  assert.equal(pickFlower([], () => 0.999), "aster");
  // never a kind the garden hasn't found
  for (let n = 0; n < 50; n++) assert.ok(flowersToPlant(ideas).includes(pickFlower(ideas)));
});

test("the demo garden has found three flowers and grows a few of them", () => {
  const { ideas } = sampleData(new Date("2026-11-25T12:00:00"));
  assert.deepEqual(foundFlowers(ideas).map((f) => f.kind), ["lotus", "plum", "orchid"]);
  for (const i of ideas) assert.ok(flowersToPlant(ideas).includes(flowerOf(i)), i.id);
});
