// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    files: ["tests/**/*.mjs"],
    // These fixtures execute with Node's test runner, which provides Buffer.
    languageOptions: { globals: { Buffer: "readonly" } },
  },
  {
    ignores: ["dist/*"],
  }
]);
