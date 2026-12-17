// The iPhone app and the website live in different Expo projects. `npm run web:deploy` sets FRIDGEPAL_WEB
// so only the website build switches project; app.json stays the iPhone app's settings.
const WEB = {
  slug: 'fridgepal',
  owner: 'junaidahmedrana',
  extra: { router: {}, eas: { projectId: '9718cb25-e7ed-41d4-93c5-50f0fe7d6be8' } },
};

module.exports = ({ config }) => ({
  ...config,
  ...(process.env.FRIDGEPAL_WEB === '1' ? WEB : {}),
  web: { ...config.web, output: 'single', bundler: 'metro' },
});
