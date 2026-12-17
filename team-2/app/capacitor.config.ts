import type { CapacitorConfig } from "@capacitor/cli";

// The iPhone app is a native shell around the live Bloom site, so the AI routes, Supabase and PostHog
// keep working and web fixes reach phones without reinstalling. See docs/ios-xcode-install.md.
const config: CapacitorConfig = {
  // Each group member signs with their own free Apple ID, so each changes this to a unique id in Xcode.
  appId: "ca.inf2573.bloom",
  appName: "Bloom",
  // Shown only if the live site can't load.
  webDir: "ios-shell",
  server: {
    // BLOOM_APP_URL is only for local testing, e.g. BLOOM_APP_URL=http://localhost:3000 npx cap sync ios
    // for the simulator. Run a plain `npx cap sync ios` again before building for a phone.
    url: process.env.BLOOM_APP_URL || "https://inf2573-group-two.vercel.app",
    ...(process.env.BLOOM_APP_URL?.startsWith("http://") ? { cleartext: true } : {}),
  },
  ios: {
    contentInset: "never",
    backgroundColor: "#F7F1E6",
  },
  plugins: {
    // While Bloom is open its own toast shows the reminder, so iOS only files it in Notification Center
    // instead of showing a second banner. With Bloom closed, iOS shows the full notification as usual.
    LocalNotifications: { iconColor: "#1E2A5A", presentationOptions: ["list"] },
  },
};

export default config;
