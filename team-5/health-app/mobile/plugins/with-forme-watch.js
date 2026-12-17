const fs = require('node:fs');
const path = require('node:path');
const plist = require('@expo/plist').default;
const { IOSConfig, withXcodeProject } = require('expo/config-plugins');

const TARGET = 'FormeWatch';
const WATCH_PATH = '../../wearables/watchos';
const quote = value => JSON.stringify(String(value));
const unquote = value => String(value ?? '').replace(/^"|"$/g, '');
const entries = section => Object.entries(section ?? {}).filter(([key]) => !key.endsWith('_comment'));

function watchInputs(projectRoot) {
  const root = path.resolve(projectRoot, '../wearables/watchos');
  const collect = (folder) => fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    if (entry.isSymbolicLink()) throw new Error('Watch build inputs must not be symbolic links.');
    const file = path.join(folder, entry.name);
    return entry.isDirectory() ? collect(file) : entry.name.endsWith('.swift') ? [file] : [];
  });
  const sources = collect(path.join(root, 'Sources')).sort();
  if (!sources.length) throw new Error('FormeWatch needs its committed Swift sources.');
  const info = plist.parse(fs.readFileSync(path.join(root, 'Info.plist'), 'utf8'));
  const entitlements = plist.parse(fs.readFileSync(path.join(root, 'FormeWatch.entitlements'), 'utf8'));
  if (info.WKApplication !== true || entitlements['com.apple.developer.healthkit'] !== true) {
    throw new Error('Review the single-target watch application and HealthKit metadata.');
  }
  if (!fs.statSync(path.join(root, 'Assets.xcassets')).isDirectory()) {
    throw new Error('FormeWatch requires its committed asset catalog.');
  }
  return { info, entitlements, sources: sources.map(file => `${WATCH_PATH}/${path.relative(root, file).replaceAll('\\', '/')}`) };
}

function configurations(project, target) {
  const objects = project.hash.project.objects;
  return objects.XCConfigurationList[target.buildConfigurationList].buildConfigurations.map(ref => objects.XCBuildConfiguration[ref.value]);
}

function applyWatchTarget(project, { projectRoot, bundleIdentifier }) {
  const inputs = watchInputs(projectRoot);
  const objects = project.hash.project.objects;
  const phoneId = project.getFirstTarget().uuid;
  const phone = objects.PBXNativeTarget[phoneId];
  if (unquote(phone.productType) !== 'com.apple.product-type.application' || unquote(phone.name) === TARGET) {
    throw new Error('Forme watch packaging requires a primary iPhone application target.');
  }
  const phoneConfigs = configurations(project, phone);
  if (!bundleIdentifier || inputs.info.WKCompanionAppBundleIdentifier !== bundleIdentifier ||
      phoneConfigs.some(config => unquote(config.buildSettings.PRODUCT_BUNDLE_IDENTIFIER) !== bundleIdentifier)) {
    throw new Error('The phone and watch companion bundle identifiers must match.');
  }
  // xcode.addTarget only creates dependency edges when these sections exist.
  objects.PBXTargetDependency ??= {};
  objects.PBXContainerItemProxy ??= {};
  let watchEntry = entries(objects.PBXNativeTarget).find(([, target]) => unquote(target.name) === TARGET);
  if (!watchEntry) {
    const added = project.addTarget(TARGET, 'application', TARGET, `${bundleIdentifier}.watchkitapp`);
    watchEntry = [added.uuid, added.pbxNativeTarget];
  }
  const [watchId, watch] = watchEntry;
  if (unquote(watch.productType) !== 'com.apple.product-type.application') {
    throw new Error('FormeWatch must be a modern single application target, not an extension.');
  }
  // The xcode helper leaves optional JS properties undefined; its writer emits
  // them literally instead of omitting them from the native project.
  delete objects.PBXFileReference[watch.productReference].fileEncoding;
  delete objects.PBXFileReference[watch.productReference].lastKnownFileType;
  for (const configuration of configurations(project, watch)) {
    const parent = phoneConfigs.find(item => unquote(item.name) === unquote(configuration.name));
    if (!parent?.buildSettings.MARKETING_VERSION || !parent.buildSettings.CURRENT_PROJECT_VERSION) {
      throw new Error('Each watch build configuration needs explicit matching phone version settings.');
    }
    Object.assign(configuration.buildSettings, {
      PRODUCT_NAME: quote(TARGET),
      PRODUCT_BUNDLE_IDENTIFIER: quote(`${bundleIdentifier}.watchkitapp`),
      SDKROOT: 'watchos',
      SUPPORTED_PLATFORMS: quote('watchos watchsimulator'),
      TARGETED_DEVICE_FAMILY: '4',
      WATCHOS_DEPLOYMENT_TARGET: '10.0',
      SWIFT_VERSION: '5.0',
      SWIFT_EMIT_LOC_STRINGS: 'YES',
      SWIFT_OPTIMIZATION_LEVEL: quote(unquote(configuration.name) === 'Debug' ? '-Onone' : '-O'),
      GENERATE_INFOPLIST_FILE: 'NO',
      INFOPLIST_FILE: quote(`${WATCH_PATH}/Info.plist`),
      CODE_SIGN_ENTITLEMENTS: quote(`${WATCH_PATH}/FormeWatch.entitlements`),
      CODE_SIGN_STYLE: configuration.buildSettings.CODE_SIGN_STYLE ?? 'Automatic',
      ASSETCATALOG_COMPILER_APPICON_NAME: 'AppIcon',
      MARKETING_VERSION: parent.buildSettings.MARKETING_VERSION,
      CURRENT_PROJECT_VERSION: parent.buildSettings.CURRENT_PROJECT_VERSION,
      LD_RUNPATH_SEARCH_PATHS: quote('$(inherited) @executable_path/Frameworks'),
      SKIP_INSTALL: 'YES',
    });
  }
  if (!phone.dependencies.some(ref => objects.PBXTargetDependency[ref.value]?.target === watchId)) {
    project.addTargetDependency(phoneId, [watchId]);
  }

  const phase = (targetId, type, name) => {
    const target = objects.PBXNativeTarget[targetId];
    const matches = target.buildPhases.map(ref => [ref.value, objects[type]?.[ref.value]])
      .filter(([, value]) => value && (type !== 'PBXCopyFilesBuildPhase' || unquote(value.name) === name));
    if (matches.length > 1) throw new Error(`Duplicate ${name} phases require review.`);
    if (matches.length) return matches[0][1];
    return project.addBuildPhase([], type, name, targetId, type === 'PBXCopyFilesBuildPhase' ? 'watch2_app' : undefined).buildPhase;
  };
  const sourcePhase = phase(watchId, 'PBXSourcesBuildPhase', 'Sources');
  const resourcePhase = phase(watchId, 'PBXResourcesBuildPhase', 'Resources');
  phase(watchId, 'PBXFrameworksBuildPhase', 'Frameworks');
  let groupEntry = entries(objects.PBXGroup).find(([, group]) => unquote(group.name) === TARGET);
  if (!groupEntry) {
    const group = project.addPbxGroup([], TARGET);
    groupEntry = [group.uuid, group.pbxGroup];
    const mainGroup = objects.PBXProject[project.hash.project.rootObject].mainGroup;
    objects.PBXGroup[mainGroup].children.push({ value: group.uuid, comment: TARGET });
  }
  const group = groupEntry[1];
  delete group.path;
  const fileReference = (filePath, fileType) => {
    let existing = entries(objects.PBXFileReference).find(([, file]) => unquote(file.path) === filePath && unquote(file.sourceTree) === 'SOURCE_ROOT');
    if (!existing) {
      const id = project.generateUuid();
      const file = { isa: 'PBXFileReference', lastKnownFileType: fileType, name: quote(path.posix.basename(filePath)), path: quote(filePath), sourceTree: 'SOURCE_ROOT' };
      objects.PBXFileReference[id] = file;
      objects.PBXFileReference[`${id}_comment`] = path.posix.basename(filePath);
      existing = [id, file];
    }
    const [id] = existing;
    if (!group.children.some(child => child.value === id)) group.children.push({ value: id, comment: path.posix.basename(filePath) });
    return id;
  };
  const buildFile = (fileRef, name, settings) => {
    let existing = entries(objects.PBXBuildFile).find(([, file]) => file.fileRef === fileRef);
    if (!existing) {
      const id = project.generateUuid();
      const file = { isa: 'PBXBuildFile', fileRef, fileRef_comment: name };
      objects.PBXBuildFile[id] = file;
      objects.PBXBuildFile[`${id}_comment`] = name;
      existing = [id, file];
    }
    existing[1].fileRef_comment = objects.PBXFileReference[`${fileRef}_comment`] ?? name;
    objects.PBXBuildFile[`${existing[0]}_comment`] = name;
    if (settings) existing[1].settings = settings;
    return { value: existing[0], comment: name };
  };
  // The watch target owns these phases; removed Swift files must stop compiling.
  sourcePhase.files = inputs.sources.map(file => buildFile(fileReference(file, 'sourcecode.swift'), `${path.posix.basename(file)} in Sources`));
  resourcePhase.files = [buildFile(fileReference(`${WATCH_PATH}/Assets.xcassets`, 'folder.assetcatalog'), 'Assets.xcassets in Resources')];
  fileReference(`${WATCH_PATH}/Info.plist`, 'text.plist.xml');
  fileReference(`${WATCH_PATH}/FormeWatch.entitlements`, 'text.plist.entitlements');
  const embedPhase = phase(phoneId, 'PBXCopyFilesBuildPhase', 'Embed Watch Content');
  embedPhase.dstPath = quote('$(CONTENTS_FOLDER_PATH)/Watch');
  embedPhase.dstSubfolderSpec = 16;
  embedPhase.files = [buildFile(watch.productReference, `${TARGET}.app in Embed Watch Content`, { ATTRIBUTES: ['RemoveHeadersOnCopy'] })];
  return project;
}

async function ensureCompanionScheme(project, request) {
  const phone = project.hash.project.objects.PBXNativeTarget[project.getFirstTarget().uuid];
  const name = unquote(phone.name);
  if (name === 'Form') return;
  // Clean prebuild uses the display name (Forme); retain its generated scheme and
  // add the stable release alias without renaming the iPhone target or sources.
  const directory = path.join(request.platformProjectRoot, `${request.projectName}.xcodeproj`, 'xcshareddata', 'xcschemes');
  const alias = path.join(directory, 'Form.xcscheme');
  const marker = '<!-- Form release alias generated by with-forme-watch. -->';
  if (fs.existsSync(alias) && !fs.readFileSync(alias, 'utf8').includes(marker)) {
    const current = await IOSConfig.BuildScheme.getApplicationTargetNameForSchemeAsync(request.projectRoot, 'Form');
    if (current !== name) throw new Error('The existing Form scheme points to a different application.');
    return;
  }
  const source = fs.readFileSync(path.join(directory, `${name}.xcscheme`), 'utf8');
  if (!source.includes('<Scheme')) throw new Error('The generated companion scheme is invalid.');
  fs.writeFileSync(alias, source.replace('<Scheme', `${marker}\n<Scheme`));
}

function withFormeWatch(config) {
  const bundleIdentifier = config.ios?.bundleIdentifier;
  if (!bundleIdentifier) throw new Error('Forme watch packaging requires an iOS bundle identifier.');
  const eas = config.extra?.eas ?? {};
  const experimental = eas.build?.experimental ?? {};
  const ios = experimental.ios ?? {};
  const extensions = ios.appExtensions ?? [];
  const declaration = { targetName: TARGET, bundleIdentifier: `${bundleIdentifier}.watchkitapp`, parentBundleIdentifier: bundleIdentifier, entitlements: { 'com.apple.developer.healthkit': true } };
  config.extra = { ...config.extra, eas: { ...eas, build: { ...eas.build, experimental: { ...experimental, ios: { ...ios, appExtensions: [...extensions.filter(item => item.targetName !== TARGET), declaration] } } } } };
  return withXcodeProject(config, async mod => {
    mod.modResults = applyWatchTarget(mod.modResults, { projectRoot: mod.modRequest.projectRoot, bundleIdentifier });
    await ensureCompanionScheme(mod.modResults, mod.modRequest);
    return mod;
  });
}

module.exports = withFormeWatch;
module.exports.applyWatchTarget = applyWatchTarget;
