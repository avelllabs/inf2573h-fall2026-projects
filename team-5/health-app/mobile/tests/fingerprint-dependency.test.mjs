import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
// Exercise the real consumer: the security override changes its Minimatch major.
const fingerprint = require('@expo/fingerprint/build/utils/Path');

test('fingerprint matching keeps hidden files, native paths and monorepo dependencies excluded', () => {
  for (const [file, patterns, expected] of [
    ['.env.local', ['**/.env*'], true],
    ['nested/.env.local', ['**/.env*'], true],
    ['../../node_modules/synthetic/index.js', ['**/node_modules/**'], true],
    ['android/app/build/synthetic.bin', ['android/**/build/**'], true],
    ['ios/build/synthetic.bin', ['{android,ios}/**/build/**'], true],
    ['src/synthetic.ts', ['**/.env*', '**/node_modules/**'], false],
  ]) assert.equal(fingerprint.isIgnoredPath(file, patterns), expected, file);
  assert.equal(fingerprint.isIgnoredPath('ANDROID/app/build/synthetic.bin', ['android/**'], { nocase: true }), true);
});

test('fingerprint negation retains explicitly included files and directory traversal', () => {
  const matchers = fingerprint.buildPathMatchObjects(['native/**', '!native/keep/**', 'generated/**']);
  assert.equal(fingerprint.isIgnoredPathWithMatchObjects('native/hidden/file.txt', matchers), true);
  assert.equal(fingerprint.isIgnoredPathWithMatchObjects('native/keep/file.txt', matchers), false);
  const directories = fingerprint.buildDirMatchObjects(matchers);
  assert.equal(fingerprint.isIgnoredPathWithMatchObjects('native', directories), false);
  assert.equal(fingerprint.isIgnoredPathWithMatchObjects('generated', directories), true);
  fingerprint.appendIgnorePath(matchers, 'logs/**');
  assert.equal(fingerprint.isIgnoredPathWithMatchObjects('logs/event.txt', matchers), true);
});
