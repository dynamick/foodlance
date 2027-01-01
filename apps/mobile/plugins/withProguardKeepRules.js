// Local Expo config plugin: extra R8/ProGuard keep rules for release builds.
//
// Why: release builds are minified by R8. The Google Mobile Ads SDK brings in
// AndroidX WorkManager, which creates its Room database through reflection
// (WorkDatabase_Impl). R8 removed that class, so the first preview build
// crashed at launch with "Failed to create an instance of
// androidx.work.impl.WorkDatabase". Development builds are not minified,
// which is why they worked.
const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const MARKER = '# foodlance: keep rules (plugins/withProguardKeepRules.js)';
const RULES = `
${MARKER}
# Room databases are instantiated by name at runtime (WorkManager's included).
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
`;

module.exports = function withProguardKeepRules(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const file = path.join(cfg.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (!current.includes(MARKER)) fs.writeFileSync(file, current + RULES);
      return cfg;
    },
  ]);
};
