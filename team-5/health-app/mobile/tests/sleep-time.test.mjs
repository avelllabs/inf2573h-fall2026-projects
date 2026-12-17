import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/sleep-time.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { parseClockTime, formatClockTime, shiftClockTime, minuteToDialAngle, pointToDialMinute, dialPoint, sunElevation } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputText).toString('base64')
);

test('civil clock parsing distinguishes unanswered values and preserves midnight', () => {
  assert.equal(parseClockTime(''), null);
  for (const invalid of ['24:00', '12:60', '7:30', ' 07:30', '07:30Z', 'NaN']) assert.equal(parseClockTime(invalid), null);
  assert.equal(parseClockTime('00:00'), 0);
  assert.equal(parseClockTime('23:59'), 1439);
  assert.equal(formatClockTime(0), '00:00');
});

test('explicit fifteen-minute adjustments wrap at midnight without a date or time zone', () => {
  assert.equal(shiftClockTime('23:45', 15, '07:00'), '00:00');
  assert.equal(shiftClockTime('00:00', -15, '07:00'), '23:45');
  assert.equal(shiftClockTime('', 15, '23:00'), '23:15');
  assert.equal(shiftClockTime('', -15, '07:00'), '06:45');
});

test('every quarter-hour round-trips through the arc at compact and wide layouts', () => {
  for (const size of [220, 260, 320]) {
    const center = size / 2;
    for (let minute = 0; minute < 1440; minute += 15) {
      const point = dialPoint(minuteToDialAngle(minute), center - 28, center);
      assert.equal(pointToDialMinute(point.x, point.y, center), minute, `size ${size}, minute ${minute}`);
    }
  }
});

test('dragging within the bottom gap selects its nearest end, never midday', () => {
  for (const [angle, expected] of [[61, 1425], [85, 1425], [95, 0], [119, 0]]) {
    const point = dialPoint(angle, 100, 130);
    assert.equal(pointToDialMinute(point.x, point.y, 130), expected);
  }
});

test('dragging snaps to the nearest fifteen minutes and clamps endpoint rounding', () => {
  for (const [minute, expected] of [[6, 0], [8, 15], [22, 15], [23, 30], [1420, 1425], [1439, 1425]]) {
    const point = dialPoint(minuteToDialAngle(minute), 100, 130);
    assert.equal(pointToDialMinute(point.x, point.y, 130), expected);
  }
});

test('decorative sun and moon cycle is continuous across midnight', () => {
  assert.equal(sunElevation(0), -1);
  assert.equal(sunElevation(720), 1);
  assert.ok(Math.abs(sunElevation(360)) < 1e-12);
  assert.ok(Math.abs(sunElevation(1080)) < 1e-12);
  assert.ok(Math.abs(sunElevation(1439) - sunElevation(0)) < 0.001);
});
