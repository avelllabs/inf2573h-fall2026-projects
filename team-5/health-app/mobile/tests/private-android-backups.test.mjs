import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { AndroidConfig, XML, withPlugins } = require('expo/config-plugins');
const withPrivateAndroidBackups = require('../plugins/with-private-android-backups');
const withSecureStore = require('expo-secure-store/app.plugin').default;
const { expo } = require('../app.json');
const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const nativeRoot = path.join(projectRoot, 'android');
const resourcePath = (root, name) => path.join(root, 'app', 'src', 'main', 'res', 'xml', name);
const domains = [
  'database', 'device_database', 'device_file', 'device_root',
  'device_sharedpref', 'external', 'file', 'root', 'sharedpref',
];
const ruleFiles = ['forme_backup_rules.xml', 'forme_data_extraction_rules.xml'];
const secureStoreOptions = expo.plugins.find(plugin => Array.isArray(plugin) && plugin[0] === 'expo-secure-store')[1];

function configured() {
  return withPlugins({ name: 'Synthetic backup test', slug: 'backup-test', android: { allowBackup: true }, _internal: { projectRoot } }, [
    [withSecureStore, secureStoreOptions], withPrivateAndroidBackups,
  ]);
}

function assertNoData(section) {
  assert.equal(section.include, undefined, 'No inclusion may bypass full-domain exclusions');
  assert.deepEqual(section.exclude.map(entry => entry.$.domain).sort(), domains);
  for (const entry of section.exclude) assert.deepEqual(entry.$, { domain: entry.$.domain, path: '.' });
}

test('Expo config disables backup and replaces the SecureStore-only rules', () => {
  assert.equal(expo.android.allowBackup, false);
  assert.equal(secureStoreOptions.configureAndroidBackup, false);
  assert(expo.plugins.includes('./plugins/with-private-android-backups'));
});

test('native manifest disables backup and references both private-data rule resources', async () => {
  const manifest = await AndroidConfig.Manifest.readAndroidManifestAsync(path.join(nativeRoot, 'app', 'src', 'main', 'AndroidManifest.xml'));
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  assert.equal(application.$['android:allowBackup'], 'false');
  assert.equal(application.$['android:fullBackupContent'], '@xml/forme_backup_rules');
  assert.equal(application.$['android:dataExtractionRules'], '@xml/forme_data_extraction_rules');
});

test('legacy backup, cloud backup and device transfer exclude every private storage domain', async () => {
  const legacy = await XML.readXMLAsync({ path: resourcePath(nativeRoot, ruleFiles[0]) });
  const modern = await XML.readXMLAsync({ path: resourcePath(nativeRoot, ruleFiles[1]) });
  assertNoData(legacy['full-backup-content']);
  assertNoData(modern['data-extraction-rules']['cloud-backup'][0]);
  assertNoData(modern['data-extraction-rules']['device-transfer'][0]);
});

test('installed Expo and SecureStore mods preserve the stronger rules when upgrading a manifest', async () => {
  const config = configured();
  const original = {
    manifest: { application: [{ $: {
      'android:name': '.MainApplication', 'android:label': 'Synthetic',
      'android:allowBackup': 'true',
      'android:fullBackupContent': '@xml/secure_store_backup_rules',
      'android:dataExtractionRules': '@xml/secure_store_data_extraction_rules',
    }, 'meta-data': [{ $: { 'android:name': 'synthetic-preserved', 'android:value': 'yes' } }] }] },
  };
  const run = result => config.mods.android.manifest({
    ...config, modResults: result,
    modRequest: { projectRoot, platformProjectRoot: nativeRoot, platform: 'android', modName: 'manifest' },
  });
  const result = (await run(structuredClone(original))).modResults;
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(result);
  assert.equal(config.android.allowBackup, false);
  assert.deepEqual(application.$, {
    'android:name': '.MainApplication', 'android:label': 'Synthetic',
    'android:allowBackup': 'false',
    'android:fullBackupContent': '@xml/forme_backup_rules',
    'android:dataExtractionRules': '@xml/forme_data_extraction_rules',
  });
  assert.deepEqual(application['meta-data'], original.manifest.application[0]['meta-data']);
  assert.deepEqual((await run(structuredClone(result))).modResults, result);
});

test('prebuild mod recreates identical rules in a clean Android directory without changing other resources', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'forme-private-backup-'));
  try {
    const android = path.join(root, 'android');
    const config = configured();
    const run = () => config.mods.android.dangerous({
      ...config, modResults: {},
      modRequest: { projectRoot: root, platformProjectRoot: android, platform: 'android', modName: 'dangerous' },
    });
    await run();
    const untouched = resourcePath(android, 'other_feature.xml');
    await fs.writeFile(untouched, '<synthetic/>');
    await fs.writeFile(resourcePath(android, ruleFiles[0]), '<full-backup-content/>');
    await run();
    assert.equal(await fs.readFile(untouched, 'utf8'), '<synthetic/>');
    for (const file of ruleFiles) {
      const generated = await fs.readFile(resourcePath(android, file), 'utf8');
      const committed = await fs.readFile(resourcePath(nativeRoot, file), 'utf8');
      assert.equal(generated, committed.replaceAll('\r\n', '\n'));
    }
  } finally {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert(path.basename(root).startsWith('forme-private-backup-'));
    await fs.rm(root, { recursive: true, force: true });
  }
});
