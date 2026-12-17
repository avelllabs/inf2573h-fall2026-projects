const { withAppBuildGradle } = require('expo/config-plugins');

// Keep signing material out of source control. The Android Gradle plugin creates
// its standard local debug key; EAS supplies release credentials at build time.
module.exports = function withLocalAndroidSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error('Form Android signing expects the Expo Groovy template.');
    }
    const contents = mod.modResults.contents;
    const templateDebugSigning = /    signingConfigs \{\r?\n        debug \{\r?\n            storeFile file\('debug\.keystore'\)\r?\n            storePassword 'android'\r?\n            keyAlias 'androiddebugkey'\r?\n            keyPassword 'android'\r?\n        \}\r?\n    \}\r?\n/;
    const templateReleaseSigning = /            \/\/ Caution! In production, you need to generate your own keystore file\.\r?\n            \/\/ see https:\/\/reactnative\.dev\/docs\/signed-apk-android\.\r?\n            signingConfig signingConfigs\.debug\r?\n/;
    let next = contents.replace(templateDebugSigning, '');
    next = next.replace(templateReleaseSigning,
      '            // Release signing is supplied by EAS, never by a committed debug key.\n');
    if (next.includes("storeFile file('debug.keystore')") ||
        /release\s*\{[^}]*signingConfig signingConfigs\.debug/s.test(next)) {
      throw new Error('Expo Android signing template changed; review the signing plugin.');
    }
    mod.modResults.contents = next;
    return mod;
  });
};
