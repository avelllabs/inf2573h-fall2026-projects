import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test from 'node:test';

// Source guard complements XCTest and the unsigned physical-watch build. It is
// not an emulation of Swift or a claim of watchOS execution on this host.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const model = read('Sources/WorkoutModel.swift');
const store = read('Sources/WorkoutStore.swift');
const view = read('Sources/WorkoutView.swift');
function assertWideMilliseconds(source) {
  for (const field of ['startedAtMs', 'finishedAtMs', 'activeMs', 'lastTickMs', 'remainingMs']) {
    const declarations = [...source.matchAll(new RegExp(`var ${field}\\s*:\\s*(\\w+)`, 'g'))];
    assert.ok(declarations.length, `Missing ${field} declaration`);
    for (const declaration of declarations) assert.equal(declaration[1], 'Int64', `${field} must not use native-width Int`);
  }
  assert.match(source, /var exerciseActiveMs:\s*\[String:\s*Int64\]/);
  assert.doesNotMatch(source, /\bnow:\s*Int\b/);
  assert.match(source, /maximumSessionSpanMs:\s*Int64\s*=\s*30\s*\*\s*86_400_000/);
}
test('all persisted and result milliseconds and event clocks are explicitly Int64', () => {
  assertWideMilliseconds(model);
  assert.match(store, /static func clock\(\) -> Int64/);
  assert.match(store, /\(inout WatchDraft, Int64\)/);
  assert.doesNotMatch(store, /\bInt\([^\n]*timeIntervalSince1970/);
  assert.match(view, /clock\(_ milliseconds: Int64\)/);
  assert.doesNotMatch(view, /String\(format: "%d:%02d"/);
});
test('guard rejects the original platform-Int timestamp and constant regressions', () => {
  for (const mutation of [
    text => text.replace('var startedAtMs: Int64', 'var startedAtMs: Int'),
    text => text.replace('now: Int64', 'now: Int'),
    text => text.replace('maximumSessionSpanMs: Int64', 'maximumSessionSpanMs: Int'),
    text => text.replace('[String: Int64]', '[String: Int]'),
  ]) assert.throws(() => assertWideMilliseconds(mutation(model)));
});
test('synthetic modern epoch and thirty-day span exceed signed 32-bit width', () => {
  const max32 = 2n ** 31n - 1n;
  for (const value of [1_791_417_600_123n, 2_208_988_800_123n, 30n * 86_400_000n]) {
    assert.ok(value > max32); assert.notEqual(BigInt.asIntN(32, value), value);
    assert.equal(BigInt.asIntN(64, value), value); assert.equal(BigInt(Number(value)), value);
  }
});
test('clock bounds precede conversion and frozen archive validation does not rewrite retries', () => {
  const time = model.slice(model.indexOf('enum WatchTime'), model.indexOf('struct WatchLoad'));
  assert.ok(time.indexOf('guard value.isFinite') < time.indexOf('return Int64(value)'));
  assert.ok(time.indexOf('guard validTimestamp(start), validTimestamp(finish)') < time.indexOf('let span = finish - start'));
  const restore = model.slice(model.indexOf('struct WatchArchive'));
  assert.match(restore, /draft\.startedAtMs\.map\(WatchTime\.validTimestamp\)/);
  assert.match(restore, /JSONDecoder\(\)\.decode\(WatchResult\.self/);
  assert.match(restore, /result\.startedAtMs == draft\.startedAtMs/);
  assert.match(restore, /WatchTime\.validSession\(start: result\.startedAtMs/);
  assert.doesNotMatch(restore.slice(restore.indexOf('if let json = draft.frozenResultJSON')), /frozenResultJSON\s*=/);
});
