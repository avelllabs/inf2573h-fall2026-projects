const { withPodfile, withXcodeProject } = require('expo/config-plugins');

// Expo 57 generates two shell commands that split project paths containing spaces.
// Keep the fix in prebuild configuration, without changing generated/vendor files.
// https://docs.expo.dev/config-plugins/mods/
const marker = '# FridgePal: quote Expo 57 Constants script paths';
const constantsHook = `
    ${marker}
    installer.pods_project.targets.each do |target|
      next unless target.name == 'EXConstants'
      target.shell_script_build_phases.each do |phase|
        next unless phase.name == '[CP-User] Generate app.config for prebuilt Constants.manifest'
        # The helper uses PROJECT_DIR only for its basename == Pods guard.
        # Preserve the actual PROJECT_ROOT before that subprocess-only override.
        phase.shell_script = 'PROJECT_ROOT="${'$'}{PROJECT_ROOT:-"$PROJECT_DIR/../.."}" PROJECT_DIR=Pods /bin/bash -l "$PODS_TARGET_SRCROOT/../scripts/get-app-config-ios.sh"'
      end
    end
`;

module.exports = function withQuotedIosScripts(config) {
  config = withXcodeProject(config, (mod) => {
    const resolveScript = `"$NODE_BINARY" --print "require('path').dirname(require.resolve('react-native/package.json')) + '/scripts/react-native-xcode.sh'"`;
    for (const phase of Object.values(mod.modResults.hash.project.objects.PBXShellScriptBuildPhase)) {
      if (!phase || typeof phase !== 'object' || !phase.shellScript) continue;
      if (phase.shellScript.includes('react-native-xcode.sh')) {
        const script = JSON.parse(phase.shellScript);
        phase.shellScript = JSON.stringify(script.replace('`' + resolveScript + '`', '"$(' + resolveScript + ')"'));
      }
    }
    return mod;
  });
  return withPodfile(config, (mod) => {
    const contents = mod.modResults.contents;
    if (!contents.includes(marker)) {
      const anchor = 'post_install do |installer|';
      if (!contents.includes(anchor)) throw new Error('Expo 57 Podfile post_install hook was not found.');
      mod.modResults.contents = contents.replace(anchor, anchor + constantsHook);
    }
    return mod;
  });
};
