const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');

// See docs/eddie/dependency-security-adapters.md. Only bridge CJS to the fixed
// upstream ESM decoder; leave both libraries' algorithms and MIT licenses intact.
const originalDigest = 'caa3f2c8b45dfe1e91db22ae10743af68de8d96f26515132bb52485ec0f037fa';
const patchedDigest = 'fc1ca6e1961ba005e554b1bc0de932d6454bf59bfaea03d02c7261dbdcafcdbd';
const originalImport = "const decodeComponent = require('decode-uri-component');";
const patchedImport = "const decodeComponent = require('decode-uri-component').default;";
const digest = source => createHash('sha256').update(source).digest('hex');

function adaptQueryString(source, queryStringVersion, decoderVersion) {
  if (queryStringVersion !== '7.1.3' || decoderVersion !== '0.5.1') {
    throw new Error('Query-string security adapter: unexpected dependency versions; review the adapter before building.');
  }
  const current = digest(source);
  if (current === patchedDigest && source.split(patchedImport).length === 2) return source;
  if (current !== originalDigest || source.split(originalImport).length !== 2) {
    throw new Error('Query-string security adapter: unrecognized source digest or import; no changes applied.');
  }
  const patched = source.replace(originalImport, patchedImport);
  if (digest(patched) !== patchedDigest) throw new Error('Query-string security adapter: unexpected result; no changes applied.');
  return patched;
}

function applyAdapter() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 13)) throw new Error('Forme dependency adapters require Node 22.13 or newer.');
  const routerRequire = createRequire(require.resolve('expo-router/package.json'));
  const entry = routerRequire.resolve('query-string');
  const consumerRequire = createRequire(entry);
  const queryPackage = JSON.parse(fs.readFileSync(path.join(path.dirname(entry), 'package.json'), 'utf8'));
  const decoderEntry = consumerRequire.resolve('decode-uri-component');
  const decoderPackage = JSON.parse(fs.readFileSync(path.join(path.dirname(decoderEntry), 'package.json'), 'utf8'));
  const source = fs.readFileSync(entry, 'utf8');
  const patched = adaptQueryString(source, queryPackage.version, decoderPackage.version);
  if (typeof consumerRequire('decode-uri-component').default !== 'function') {
    throw new Error('Query-string security adapter: decoder default export unavailable; no changes applied.');
  }
  if (patched !== source) fs.writeFileSync(entry, patched);
  console.log('Verified query-string 7.1.3 adapter for upstream decode-uri-component 0.5.1.');
}

module.exports = { adaptQueryString };
if (require.main === module) applyAdapter();
