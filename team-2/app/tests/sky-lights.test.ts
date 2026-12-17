import assert from "node:assert/strict";
import { test } from "node:test";
import { skyLights } from "../src/lib/garden-art/dream";

// Local times, like the device's own clock
const at = (hhmm: string) => new Date(`2026-11-25T${hhmm}:00`);

test("by day the sun crosses the sky, rising on the left and highest at noon; the moon is down", () => {
  const morning = skyLights(at("08:00")), noon = skyLights(at("12:00")), evening = skyLights(at("16:00"));
  assert.equal(noon.moon, null);
  assert.deepEqual(noon.sun, { x: 0.5, y: 0.3, opacity: 1 });
  assert.ok(morning.sun!.x < noon.sun!.x && noon.sun!.x < evening.sun!.x);
  assert.ok(noon.sun!.y < morning.sun!.y);
  assert.equal(morning.sun!.y, evening.sun!.y);
});

test("at night the moon takes the same path, highest at midnight; the sun is down", () => {
  const midnight = skyLights(at("00:00")), late = skyLights(at("22:00")), early = skyLights(at("03:00"));
  assert.equal(midnight.sun, null);
  assert.deepEqual(midnight.moon, { x: 0.5, y: 0.3, opacity: 1 });
  assert.ok(late.moon!.x < midnight.moon!.x && midnight.moon!.x < early.moon!.x);
});

test("at dusk and dawn both are in the sky, one setting on the right as the other rises on the left", () => {
  for (const time of ["18:00", "06:00"]) {
    const { sun, moon } = skyLights(at(time));
    const setting = time === "18:00" ? sun! : moon!, rising = time === "18:00" ? moon! : sun!;
    assert.ok(setting.x > 0.85 && rising.x < 0.15, time);
    assert.ok(setting.opacity === 1 && rising.opacity === 1, time);
  }
  // fading in as it clears the horizon, and out as it sets
  assert.equal(skyLights(at("17:45")).moon!.opacity, 0.5);
  assert.equal(skyLights(at("18:15")).sun!.opacity, 0.5);
  assert.equal(skyLights(at("18:30")).sun, null);
  assert.equal(skyLights(at("05:30")).sun, null);
});

test("the sky is never empty, and they stay above the hills", () => {
  for (let m = 0; m < 24 * 60; m += 1) {
    const { sun, moon } = skyLights(new Date(2026, 10, 25, 0, m));
    const shown = [sun, moon].filter((l) => l && l.opacity >= 0.5);
    assert.ok(shown.length > 0, `nothing in the sky at minute ${m}`);
    for (const l of [sun, moon]) if (l) assert.ok(l.x >= 0.1 && l.x <= 0.9 && l.y >= 0.3 && l.y <= 0.72, `${m}`);
  }
});
