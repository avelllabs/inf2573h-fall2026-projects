import PostHog from 'posthog-react-native';

const apiKey = process.env.EXPO_PUBLIC_POSTHOG_KEY;

// Without a key (e.g. a fresh clone) analytics stays off instead of crashing the app.
export const posthog = apiKey
  ? new PostHog(apiKey, { host: process.env.EXPO_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com' })
  : null;
