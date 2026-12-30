// Default Expo Metro config, plus `.tflite` as a bundled asset (on-device food model).
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('tflite');

module.exports = config;
