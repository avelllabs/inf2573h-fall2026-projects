import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { prepareGoogleServices } = require('../scripts/prepare-google-services.cjs');
const dynamicConfig = require('../app.config.js');
const packageJson = require('../package.json');
const fixture = {
  project_info: { project_number: '123456789' },
  client: [{ client_info: { mobilesdk_app_id: 'synthetic-app-id', android_client_info: { package_name: 'com.eddie.forme' } }, api_key: [{ current_key: 'synthetic-public-client-value' }] }],
};

function project(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'forme-firebase-build-'));
  try {
    fs.writeFileSync(path.join(root, 'app.json'), JSON.stringify({ expo: { android: { package: 'com.eddie.forme', googleServicesFile: './google-services.json' } } }));
    return run(root, path.join(root, 'android', 'app', 'google-services.json'));
  } finally {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert(path.basename(root).startsWith('forme-firebase-build-'));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('local npm Android builds and EAS both prepare the committed-native Firebase input', () => {
  assert.equal(packageJson.scripts.android, 'expo run:android');
  assert.equal(packageJson.scripts.preandroid, 'node scripts/prepare-google-services.cjs');
  assert.equal(packageJson.scripts['eas-build-pre-install'], packageJson.scripts.preandroid);
});

test('Firebase config prepares the identical ignored native file from local and EAS file paths', () => {
  for (const cloud of [false, true]) project((root, output) => {
    const source = path.join(root, cloud ? 'eas-file-variable.json' : 'google-services.json');
    const raw = JSON.stringify(fixture, null, 2);fs.writeFileSync(source, raw);
    assert.equal(prepareGoogleServices(root, cloud ? { EAS_BUILD_PLATFORM: 'android', GOOGLE_SERVICES_JSON: source } : {}), true);
    assert.equal(fs.readFileSync(output, 'utf8'), raw);
  });
});

test('Firebase config rejects a mismatched client and never replaces existing native configuration', () => {
  project((root, output) => {
    const wrong = structuredClone(fixture);wrong.client[0].client_info.android_client_info.package_name = 'com.other.app';
    fs.writeFileSync(path.join(root, 'google-services.json'), JSON.stringify(wrong));
    fs.mkdirSync(path.dirname(output), { recursive: true });fs.writeFileSync(output, 'previous');
    assert.throws(() => prepareGoogleServices(root, {}), /matching the Android package/);
    assert.equal(fs.readFileSync(output, 'utf8'), 'previous');
  });
});

test('Firebase config rejects service-account input and missing files before creating a native file', () => {
  project((root, output) => {
    assert.throws(() => prepareGoogleServices(root, {}), /missing or invalid/);
    fs.writeFileSync(path.join(root, 'google-services.json'), JSON.stringify({ type: 'service_account', private_key: 'synthetic-not-a-private-key' }));
    assert.throws(() => prepareGoogleServices(root, {}), /never a private service-account key/);
    assert.equal(fs.existsSync(output), false);
  });
});

test('Firebase preparation skips iOS without requiring an Android client file', () => {
  project((root, output) => {
    assert.equal(prepareGoogleServices(root, { EAS_BUILD_PLATFORM: 'ios' }), false);
    assert.equal(fs.existsSync(output), false);
  });
});

test('dynamic Expo config changes only the Android client-file path', () => {
  const previous = process.env.GOOGLE_SERVICES_JSON;
  const config = { name: 'Forme', ios: { bundleIdentifier: 'com.eddie.form' }, android: { package: 'com.eddie.forme', googleServicesFile: './google-services.json' } };
  try {
    delete process.env.GOOGLE_SERVICES_JSON;assert.deepEqual(dynamicConfig({ config }), config);
    process.env.GOOGLE_SERVICES_JSON = '/synthetic/eas-file-variable.json';
    const resolved = dynamicConfig({ config });
    assert.equal(resolved.android.googleServicesFile, process.env.GOOGLE_SERVICES_JSON);
    assert.deepEqual(resolved.ios, config.ios);assert.equal(resolved.name, config.name);
    assert.equal(config.android.googleServicesFile, './google-services.json');
  } finally { if (previous === undefined) delete process.env.GOOGLE_SERVICES_JSON; else process.env.GOOGLE_SERVICES_JSON = previous; }
});
