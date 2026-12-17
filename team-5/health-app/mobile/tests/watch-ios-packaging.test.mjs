import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const xcode = require('xcode');
const plist = require('@expo/plist').default;
const { IOSConfig } = require('expo/config-plugins');
const plugin = require('../plugins/with-forme-watch');
const { applyWatchTarget } = plugin;
const { expo } = require('../app.json');
const eas = require('../eas.json');
const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const iosRoot = path.join(projectRoot, 'ios');
const watchRoot = path.resolve(projectRoot, '../wearables/watchos');
const nativeProject = path.join(iosRoot, 'Form.xcodeproj/project.pbxproj');
const uq = value => String(value ?? '').replace(/^"|"$/g, '');
const entries = section => Object.entries(section ?? {}).filter(([key]) => !key.endsWith('_comment'));
const target = (project, name) => entries(project.hash.project.objects.PBXNativeTarget).find(([, item]) => uq(item.name) === name);
const configurations = (project, item) => project.hash.project.objects.XCConfigurationList[item.buildConfigurationList].buildConfigurations.map(ref => project.hash.project.objects.XCBuildConfiguration[ref.value]);
const phase = (project, item, type) => item.buildPhases.map(ref => project.hash.project.objects[type]?.[ref.value]).filter(Boolean);
function parse(file = nativeProject) { const project = xcode.project(file); project.parseSync(); return project; }

// A minimal new Expo-like phone graph, deliberately without dependency sections.
function freshPhone(name = 'Form') {
  const project = xcode.project('synthetic.pbxproj');
  const id = number => String(number).padStart(24, '0');
  const config = (name, version, build) => ({ isa: 'XCBuildConfiguration', name, buildSettings: {
    PRODUCT_NAME: name, PRODUCT_BUNDLE_IDENTIFIER: '"com.eddie.form"',
    MARKETING_VERSION: version, CURRENT_PROJECT_VERSION: build, INFOPLIST_FILE: `${name}/Info.plist`,
    SYNTHETIC_PRESERVED: 'unchanged',
  } });
  project.hash = { project: { archiveVersion: 1, classes: {}, objectVersion: 54, rootObject: id(1), objects: {
    PBXProject: { [id(1)]: { isa: 'PBXProject', mainGroup: id(2), targets: [{ value: id(4), comment: 'Form' }] } },
    PBXGroup: {
      [id(2)]: { isa: 'PBXGroup', children: [{ value: id(3), comment: 'Products' }], sourceTree: '"<group>"' },
      [id(3)]: { isa: 'PBXGroup', name: 'Products', children: [{ value: id(8), comment: 'Form.app' }], sourceTree: '"<group>"' },
      [`${id(3)}_comment`]: 'Products',
    },
    PBXNativeTarget: { [id(4)]: { isa: 'PBXNativeTarget', name, productName: name, productType: '"com.apple.product-type.application"',
      productReference: id(8), buildConfigurationList: id(5), buildPhases: [{ value: id(9), comment: 'Sources' }], buildRules: [], dependencies: [] } },
    XCConfigurationList: { [id(5)]: { isa: 'XCConfigurationList', buildConfigurations: [{ value: id(6), comment: 'Debug' }, { value: id(7), comment: 'Release' }], defaultConfigurationName: 'Release', defaultConfigurationIsVisible: 0 } },
    XCBuildConfiguration: { [id(6)]: config('Debug', '0.7.0', 42), [id(7)]: config('Release', '0.7.0', 43) },
    PBXFileReference: { [id(8)]: { isa: 'PBXFileReference', path: 'Form.app', explicitFileType: 'wrapper.application', sourceTree: 'BUILT_PRODUCTS_DIR' } },
    PBXBuildFile: {}, PBXSourcesBuildPhase: { [id(9)]: { isa: 'PBXSourcesBuildPhase', buildActionMask: 2147483647, files: [], runOnlyForDeploymentPostprocessing: 0 } },
  } } };
  return project;
}

function assertEmbedded(project, phoneName = 'Form') {
  assert(!project.writeSync().includes('= undefined;'), `The native project must not serialize absent JS properties: ${project.writeSync().split('\n').filter(line => line.includes('= undefined;')).join(' ')}`);
  const objects = project.hash.project.objects;
  const [, phone] = target(project, phoneName);
  const [watchId, watch] = target(project, 'FormeWatch');
  assert.equal(uq(watch.productType), 'com.apple.product-type.application');
  assert.equal(entries(objects.PBXNativeTarget).length, 2, 'No fictitious appex target');
  assert.equal(phone.dependencies.filter(ref => objects.PBXTargetDependency[ref.value]?.target === watchId).length, 1);
  const embedded = phase(project, phone, 'PBXCopyFilesBuildPhase').filter(item => uq(item.name) === 'Embed Watch Content');
  assert.equal(embedded.length, 1);
  assert.equal(uq(embedded[0].dstPath), '$(CONTENTS_FOLDER_PATH)/Watch');
  assert.equal(Number(embedded[0].dstSubfolderSpec), 16);
  assert.equal(embedded[0].files.length, 1);
  const file = objects.PBXBuildFile[embedded[0].files[0].value];
  assert.equal(file.fileRef, watch.productReference);
  assert.equal(uq(objects.PBXFileReference[file.fileRef].path), 'FormeWatch.app');
  assert.deepEqual(file.settings.ATTRIBUTES, ['RemoveHeadersOnCopy']);
}

test('new native generation embeds one watch app without changing phone configuration or existing phases', () => {
  const project = freshPhone();
  const [, phone] = target(project, 'Form');
  const oldConfigurations = structuredClone(configurations(project, phone));
  const oldSourcePhase = structuredClone(phase(project, phone, 'PBXSourcesBuildPhase'));
  applyWatchTarget(project, { projectRoot, bundleIdentifier: 'com.eddie.form' });
  assertEmbedded(project);
  assert.deepEqual(configurations(project, phone), oldConfigurations);
  assert.deepEqual(phase(project, phone, 'PBXSourcesBuildPhase'), oldSourcePhase);
  const [, watch] = target(project, 'FormeWatch');
  for (const config of configurations(project, watch)) {
    const parent = oldConfigurations.find(item => item.name === config.name);
    assert.equal(config.buildSettings.MARKETING_VERSION, parent.buildSettings.MARKETING_VERSION);
    assert.equal(config.buildSettings.CURRENT_PROJECT_VERSION, parent.buildSettings.CURRENT_PROJECT_VERSION);
    assert.equal(config.buildSettings.SDKROOT, 'watchos');
    assert.equal(config.buildSettings.WATCHOS_DEPLOYMENT_TARGET, '10.0');
    assert.equal(config.buildSettings.TARGETED_DEVICE_FAMILY, '4');
    assert.equal(config.buildSettings.SKIP_INSTALL, 'YES');
    assert.equal(config.buildSettings.DEVELOPMENT_TEAM, undefined);
  }
});

test('repeated plugin application is byte stable and preserves externally supplied signing settings', () => {
  const project = freshPhone();
  applyWatchTarget(project, { projectRoot, bundleIdentifier: 'com.eddie.form' });
  const [, watch] = target(project, 'FormeWatch');
  for (const config of configurations(project, watch)) Object.assign(config.buildSettings, {
    CODE_SIGN_STYLE: 'Manual', DEVELOPMENT_TEAM: 'SYNTHETIC', PROVISIONING_PROFILE_SPECIFIER: 'Synthetic test profile',
  });
  const before = project.writeSync();
  applyWatchTarget(project, { projectRoot, bundleIdentifier: 'com.eddie.form' });
  assert.equal(project.writeSync(), before);
});

test('registered Expo mod recreates the target and retains other extension declarations', async () => {
  const other = { targetName: 'SyntheticOther', bundleIdentifier: 'com.eddie.form.other' };
  const config = plugin({ name: 'Forme', slug: 'vibe5', ios: { bundleIdentifier: 'com.eddie.form' },
    extra: { preserved: true, eas: { projectId: 'synthetic', build: { experimental: { ios: { appExtensions: [other] } } } } } });
  assert.equal(config.extra.preserved, true);
  assert.equal(config.extra.eas.projectId, 'synthetic');
  const declarations = config.extra.eas.build.experimental.ios.appExtensions;
  assert.deepEqual(declarations[0], other);
  assert.deepEqual(declarations[1], { targetName: 'FormeWatch', bundleIdentifier: 'com.eddie.form.watchkitapp', parentBundleIdentifier: 'com.eddie.form', entitlements: { 'com.apple.developer.healthkit': true } });
  const result = await config.mods.ios.xcodeproj({ ...config, modResults: freshPhone(),
    modRequest: { projectRoot, platformProjectRoot: iosRoot, platform: 'ios', modName: 'xcodeproj' } });
  assertEmbedded(result.modResults);
  assert(expo.plugins.includes('./plugins/with-forme-watch'));
  assert.equal(eas.build['ios-testflight'].ios.scheme, 'Form');
});

test('committed project resolves all Swift sources and assets outside the phone without copying them', async () => {
  const project = parse();
  assertEmbedded(project);
  const objects = project.hash.project.objects;
  const [, watch] = target(project, 'FormeWatch');
  const refs = type => phase(project, watch, type)[0].files.map(item => objects.PBXFileReference[objects.PBXBuildFile[item.value].fileRef]);
  const sources = refs('PBXSourcesBuildPhase');
  const diskSources = (await fs.readdir(path.join(watchRoot, 'Sources'), { recursive: true })).filter(file => file.endsWith('.swift')).map(file => file.replaceAll('\\', '/')).sort();
  assert.deepEqual(sources.map(file => uq(file.path).replace('../../wearables/watchos/Sources/', '')).sort(), diskSources);
  for (const file of [...sources, ...refs('PBXResourcesBuildPhase')]) {
    assert.equal(file.sourceTree, 'SOURCE_ROOT');
    assert(uq(file.path).startsWith('../../wearables/watchos/'));
    await fs.access(path.resolve(iosRoot, uq(file.path)));
  }
  const catalog = JSON.parse(await fs.readFile(path.join(watchRoot, 'Assets.xcassets/AppIcon.appiconset/Contents.json'), 'utf8'));
  for (const image of catalog.images) await fs.access(path.join(watchRoot, 'Assets.xcassets/AppIcon.appiconset', image.filename));
  const unchanged = project.writeSync();
  applyWatchTarget(project, { projectRoot, bundleIdentifier: 'com.eddie.form' });
  assert.equal(project.writeSync(), unchanged);
});

test('watch metadata is stable tracked input with matching companion, HealthKit and resolvable version settings', async () => {
  const project = parse();
  const [, phone] = target(project, 'Form');
  const [, watch] = target(project, 'FormeWatch');
  for (const config of configurations(project, watch)) {
    const settings = config.buildSettings;
    const parent = configurations(project, phone).find(item => item.name === config.name).buildSettings;
    assert.equal(settings.MARKETING_VERSION, parent.MARKETING_VERSION);
    assert.equal(settings.CURRENT_PROJECT_VERSION, parent.CURRENT_PROJECT_VERSION);
    const info = plist.parse(await fs.readFile(path.resolve(iosRoot, uq(settings.INFOPLIST_FILE)), 'utf8'));
    const entitlement = plist.parse(await fs.readFile(path.resolve(iosRoot, uq(settings.CODE_SIGN_ENTITLEMENTS)), 'utf8'));
    assert.equal(info.WKApplication, true);
    assert.equal(info.WKCompanionAppBundleIdentifier, uq(parent.PRODUCT_BUNDLE_IDENTIFIER));
    assert.equal(info.CFBundleShortVersionString, '$(MARKETING_VERSION)');
    assert.equal(info.CFBundleVersion, '$(CURRENT_PROJECT_VERSION)');
    assert.deepEqual(info.WKBackgroundModes, ['workout-processing']);
    assert(info.NSHealthShareUsageDescription && info.NSHealthUpdateUsageDescription && info.NSMotionUsageDescription);
    assert.deepEqual({ ...entitlement }, { 'com.apple.developer.healthkit': true });
  }
});

test('Expo target discovery used by EAS follows the shared Form scheme to the signable watch dependency', async () => {
  const resolved = await IOSConfig.Target.findApplicationTargetWithDependenciesAsync(projectRoot, 'Form');
  assert.equal(resolved.name, 'Form');
  assert.deepEqual(resolved.dependencies.map(item => ({ name: item.name, signable: item.signable })), [{ name: 'FormeWatch', signable: true }]);
  assert.equal(await IOSConfig.BuildScheme.getArchiveBuildConfigurationForSchemeAsync(projectRoot, 'Form'), 'Release');
});

test('missing source inputs and mismatched companion identities fail before mutating the project', () => {
  const project = freshPhone();
  const before = project.writeSync();
  assert.throws(() => applyWatchTarget(project, { projectRoot, bundleIdentifier: 'com.synthetic.other' }), /identifiers must match/);
  assert.equal(project.writeSync(), before);
  assert.throws(() => applyWatchTarget(project, { projectRoot: path.join(projectRoot, 'does-not-exist'), bundleIdentifier: 'com.eddie.form' }), /ENOENT/);
  assert.equal(project.writeSync(), before);
});

test('regeneration picks up added Swift files and stops compiling removed files', async () => {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'forme-watch-packaging-'));
  try {
    const mobile = path.join(temporary, 'mobile');
    const watch = path.join(temporary, 'wearables/watchos');
    await fs.mkdir(path.join(watch, 'Sources'), { recursive: true });
    await fs.mkdir(path.join(watch, 'Assets.xcassets'), { recursive: true });
    for (const file of ['Info.plist', 'FormeWatch.entitlements']) await fs.copyFile(path.join(watchRoot, file), path.join(watch, file));
    await fs.writeFile(path.join(watch, 'Sources/First.swift'), '// Synthetic build input\n');
    const project = freshPhone();
    const apply = () => applyWatchTarget(project, { projectRoot: mobile, bundleIdentifier: 'com.eddie.form' });
    apply();
    await fs.writeFile(path.join(watch, 'Sources/Second.swift'), '// Synthetic replacement\n');
    await fs.unlink(path.join(watch, 'Sources/First.swift'));
    apply();
    const [, watchTarget] = target(project, 'FormeWatch');
    const sources = phase(project, watchTarget, 'PBXSourcesBuildPhase')[0].files;
    assert.equal(sources.length, 1);
    assert.equal(sources[0].comment, 'Second.swift in Sources');
  } finally {
    assert.equal(path.dirname(path.resolve(temporary)), path.resolve(os.tmpdir()));
    assert(path.basename(temporary).startsWith('forme-watch-packaging-'));
    await fs.rm(temporary, { recursive: true, force: true });
  }
});

test('a clean Forme-named phone project receives a working Form release scheme alias', async () => {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'forme-watch-packaging-'));
  try {
    const mobile = path.join(temporary, 'mobile');
    const watch = path.join(temporary, 'wearables/watchos');
    const schemeDirectory = path.join(mobile, 'ios/Forme.xcodeproj/xcshareddata/xcschemes');
    await fs.mkdir(schemeDirectory, { recursive: true });
    await fs.mkdir(path.join(watch, 'Sources'), { recursive: true });
    await fs.mkdir(path.join(watch, 'Assets.xcassets'), { recursive: true });
    for (const file of ['Info.plist', 'FormeWatch.entitlements']) await fs.copyFile(path.join(watchRoot, file), path.join(watch, file));
    await fs.writeFile(path.join(watch, 'Sources/Synthetic.swift'), '// Synthetic build input\n');
    const original = (await fs.readFile(path.join(iosRoot, 'Form.xcodeproj/xcshareddata/xcschemes/Form.xcscheme'), 'utf8'))
      .replaceAll('Form', 'Forme').replaceAll(target(parse(), 'Form')[0], String(4).padStart(24, '0'));
    await fs.writeFile(path.join(schemeDirectory, 'Forme.xcscheme'), original);
    const config = plugin({ name: 'Forme', slug: 'vibe5', ios: { bundleIdentifier: 'com.eddie.form' } });
    const request = { projectRoot: mobile, platformProjectRoot: path.join(mobile, 'ios'), projectName: 'Forme', platform: 'ios', modName: 'xcodeproj' };
    const result = await config.mods.ios.xcodeproj({ ...config, modResults: freshPhone('Forme'), modRequest: request });
    assertEmbedded(result.modResults, 'Forme');
    assert.equal(await IOSConfig.BuildScheme.getApplicationTargetNameForSchemeAsync(mobile, 'Form'), 'Forme');
    const alias = await fs.readFile(path.join(schemeDirectory, 'Form.xcscheme'), 'utf8');
    await config.mods.ios.xcodeproj({ ...config, modResults: result.modResults, modRequest: request });
    assert.equal(await fs.readFile(path.join(schemeDirectory, 'Form.xcscheme'), 'utf8'), alias);
    assert.equal(await fs.readFile(path.join(schemeDirectory, 'Forme.xcscheme'), 'utf8'), original);
  } finally {
    assert.equal(path.dirname(path.resolve(temporary)), path.resolve(os.tmpdir()));
    assert(path.basename(temporary).startsWith('forme-watch-packaging-'));
    await fs.rm(temporary, { recursive: true, force: true });
  }
});
