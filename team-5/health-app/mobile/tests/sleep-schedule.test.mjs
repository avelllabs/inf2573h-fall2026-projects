import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/sleep-schedule.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { clockMinutes, clockText, clockRingAngle, minutesAtRingAngle, ringPoint, pointerRingAngle, unwrapRingAngle, advanceRingDrag, timeInBedMinutes, isNightMinute, schedulePreview, clockSkyPosition } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('missing schedule values remain unknown independently from visual previews', () => {
  const draft = { bedtime: '', wakeTime: '' };
  assert.deepEqual(schedulePreview(draft.bedtime, draft.wakeTime), { bedtime: 1380, wakeTime: 420, bedtimeSet: false, wakeTimeSet: false, duration: null });
  assert.deepEqual(draft, { bedtime: '', wakeTime: '' });
  assert.equal(schedulePreview('22:41', '').duration, null);
  assert.equal(schedulePreview('', '06:53').duration, null);
  assert.equal(schedulePreview('00:00', '07:00').bedtimeSet, true);
});

test('civil times include every minute and reject invalid strings', () => {
  for (const invalid of ['', '24:00', '12:60', '7:15', '07:15Z', ' 07:15']) assert.equal(clockMinutes(invalid), null);
  for (let minute = 0; minute < 1440; minute++) assert.equal(clockMinutes(clockText(minute)), minute);
  assert.equal(clockText(1439.6), '00:00');
  assert.equal(clockText(-1), '23:59');
});

test('ring geometry is a complete 24-hour circle at compact and wide sizes', () => {
  for (const size of [218, 248, 320]) {
    const center = size / 2;
    for (let minute = 0; minute < 1440; minute++) {
      const point = ringPoint(clockRingAngle(minute), center - 32, center);
      const actual = minutesAtRingAngle(pointerRingAngle(point.x, point.y, center));
      assert.equal(clockText(actual), clockText(minute));
    }
  }
});

test('fractional drag angles remain continuous and are never snapped to fifteen minutes', () => {
  assert.ok(Math.abs(minutesAtRingAngle(1.13) - 4.52) < 1e-9);
  assert.equal(clockText(minutesAtRingAngle(1.13)), '00:05');
  const next = advanceRingDrag(270.15, 272.4, 273.01);
  assert.ok(Math.abs(next - 270.76) < 1e-9);
  assert.notEqual(next, Math.round(next / 3.75) * 3.75);
});

test('clockwise and anticlockwise drags can cross midnight for multiple full turns', () => {
  for (const direction of [1, -1]) {
    let angle = 357.5;
    let pointer = 359;
    for (let move = 1; move <= 1440; move++) {
      const nextPointer = ((359 + move * direction) % 360 + 360) % 360;
      const nextAngle = advanceRingDrag(angle, pointer, nextPointer);
      assert.ok(Math.abs(nextAngle - angle - direction) < 1e-9);
      angle = nextAngle;
      pointer = nextPointer;
    }
    assert.ok(Math.abs(angle - (357.5 + 1440 * direction)) < 1e-9);
    assert.equal(clockText(minutesAtRingAngle(angle)), '23:50');
  }
  assert.equal(unwrapRingAngle(359, 1), 361);
  assert.equal(unwrapRingAngle(1, 359), -1);
});

test('cross-midnight and daytime schedules have separate circular intervals', () => {
  assert.equal(timeInBedMinutes('23:00', '07:00'), 480);
  assert.equal(timeInBedMinutes('09:10', '16:45'), 455);
  assert.equal(timeInBedMinutes('23:59', '00:01'), 2);
  assert.equal(isNightMinute(0, 1380, 420), true);
  assert.equal(isNightMinute(419, 1380, 420), true);
  assert.equal(isNightMinute(420, 1380, 420), false);
  assert.equal(isNightMinute(720, 1380, 420), false);
  assert.equal(isNightMinute(600, 550, 1005), true);
});

test('crossing midnight changes only the local boundary instead of inverting the whole ring', () => {
  for (let minute = 0; minute < 1439; minute++) {
    assert.equal(isNightMinute(minute, 1439, 420), isNightMinute(minute, 0, 420));
  }
  assert.equal(isNightMinute(1439, 1439, 420), true);
  assert.equal(isNightMinute(1439, 0, 420), false);
});

test('equal endpoints have no assumed zero-hour or twenty-four-hour duration', () => {
  for (const value of ['00:00', '07:00', '23:59']) assert.equal(timeInBedMinutes(value, value), null);
  assert.equal(schedulePreview('07:00', '07:00').duration, null);
  assert.equal(isNightMinute(420, 420, 420), false);
});

test('sunrise and sunset positions move across the horizon continuously', () => {
  assert.equal(clockSkyPosition(0).elevation, -1);
  assert.equal(clockSkyPosition(720).elevation, 1);
  assert.ok(clockSkyPosition(360).horizontal < -0.999);
  assert.ok(clockSkyPosition(1080).horizontal > 0.999);
  assert.ok(Math.abs(clockSkyPosition(1439.9).elevation - clockSkyPosition(0.1).elevation) < 1e-9);
});
