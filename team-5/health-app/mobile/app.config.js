// EAS file variables resolve to a private build-runner path; local development uses
// the ignored fallback declared in app.json. Never place the file's contents in extra.
module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON || config.android.googleServicesFile,
  },
});
