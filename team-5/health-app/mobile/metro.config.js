const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// These sibling directories contain the shared runtime catalogue, outside the standalone Expo package.
// Do not watch all data imports, archives or backend sources.
config.watchFolders = [...config.watchFolders,
  path.resolve(__dirname, '../shared'),
  path.resolve(__dirname, '../data/exercises'),
  path.resolve(__dirname, '../data/meals'),
];
module.exports = config;
