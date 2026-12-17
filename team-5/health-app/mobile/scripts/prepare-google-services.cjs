const fs = require('node:fs');
const path = require('node:path');

/** Committed native projects skip prebuild, so prepare the ignored Gradle input explicitly. */
function prepareGoogleServices(projectRoot = path.resolve(__dirname, '..'), env = process.env) {
  if (env.EAS_BUILD_PLATFORM && env.EAS_BUILD_PLATFORM !== 'android') return false;
  const app = JSON.parse(fs.readFileSync(path.join(projectRoot, 'app.json'), 'utf8')).expo;
  const source = path.resolve(projectRoot, env.GOOGLE_SERVICES_JSON || app.android.googleServicesFile);
  let raw, config;
  try {
    if (fs.statSync(source).size > 512 * 1024) throw new Error('oversize');
    raw = fs.readFileSync(source);
    config = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new Error('Firebase client config is missing or invalid. Supply GOOGLE_SERVICES_JSON or the ignored google-services.json.');
  }
  if (!config || config.type === 'service_account' || config.private_key || config.private_key_id) {
    throw new Error('Expected Firebase Android client configuration, never a private service-account key.');
  }
  const clients = Array.isArray(config.client) ? config.client : [];
  const matches = clients.filter(client => client?.client_info?.android_client_info?.package_name === app.android.package);
  if (matches.length !== 1 || !matches[0].client_info.mobilesdk_app_id ||
      !/^\d+$/.test(config.project_info?.project_number ?? '') ||
      !matches[0].api_key?.some(key => typeof key.current_key === 'string' && key.current_key.length > 0)) {
    throw new Error('Firebase client configuration must contain exactly one complete client matching the Android package in app.json.');
  }
  const destination = path.join(projectRoot, 'android', 'app', 'google-services.json');
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, raw);
  return true;
}

module.exports = { prepareGoogleServices };
if (require.main === module) {
  try {
    if (prepareGoogleServices()) console.info('Android Firebase client configuration prepared.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
