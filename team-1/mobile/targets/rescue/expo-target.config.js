// Tonight's rescue Live Activity (Dynamic Island and Lock Screen). Sprites in Assets.xcassets
// (pixel sprites, Paper and Play prints) come from scripts/live-activity-sprites.mjs.
/** @type {import('@bacons/apple-targets/app.plugin').Config} */
module.exports = {
  type: 'widget',
  name: 'Rescue',
  displayName: "Tonight's rescue",
  bundleIdentifier: '.rescue',
  deploymentTarget: '17.0',
  frameworks: ['SwiftUI', 'WidgetKit', 'ActivityKit', 'AppIntents'],
};
