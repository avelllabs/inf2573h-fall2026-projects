const fs = require('node:fs/promises');
const path = require('node:path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

// Android 12+ can permit device transfer even when allowBackup is false.
// Exclude every app-data domain from both transports, including legacy
// AsyncStorage files and device-protected storage, not just SecureStore.
// https://developer.android.com/identity/data/autobackup
const domains = [
  'root', 'file', 'database', 'sharedpref', 'external',
  'device_root', 'device_file', 'device_database', 'device_sharedpref',
];
const excludes = indent => domains.map(domain => `${indent}<exclude domain="${domain}" path="."/>`).join('\n');
const backupRules = `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
${excludes('  ')}
</full-backup-content>
`;
const extractionRules = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>
${excludes('    ')}
  </cloud-backup>
  <device-transfer>
${excludes('    ')}
  </device-transfer>
</data-extraction-rules>
`;

module.exports = function withPrivateAndroidBackups(config) {
  config.android = { ...config.android, allowBackup: false };
  config = withAndroidManifest(config, mod => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    application.$['android:allowBackup'] = 'false';
    application.$['android:fullBackupContent'] = '@xml/forme_backup_rules';
    application.$['android:dataExtractionRules'] = '@xml/forme_data_extraction_rules';
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const resources = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
    await fs.mkdir(resources, { recursive: true });
    await fs.writeFile(path.join(resources, 'forme_backup_rules.xml'), backupRules);
    await fs.writeFile(path.join(resources, 'forme_data_extraction_rules.xml'), extractionRules);
    return mod;
  }]);
};
