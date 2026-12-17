import type { Page } from "@playwright/test";

export type AnalyticsEvent = { event: string; properties: Record<string, unknown>; $set?: Record<string, unknown> };

/** Newer headless Chromium reports a "HeadlessChrome" brand, which PostHog drops as a bot. Show it as plain Chrome. */
export async function looksLikeABrowser(page: Page) {
  await page.addInitScript(() => {
    type Brand = { brand: string; version: string };
    type Data = { brands: Brand[]; mobile: boolean; platform: string; getHighEntropyValues: (hints: string[]) => Promise<object>; toJSON: () => object };
    const data = (navigator as Navigator & { userAgentData?: Data }).userAgentData;
    if (!data?.brands) return;
    const brands = data.brands.map((item) => ({ ...item, brand: item.brand.replace("HeadlessChrome", "Google Chrome") }));
    const plain = { brands, mobile: data.mobile, platform: data.platform, getHighEntropyValues: data.getHighEntropyValues.bind(data), toJSON: () => ({ brands, mobile: data.mobile, platform: data.platform }) };
    Object.defineProperty(navigator, "userAgentData", { get: () => plain });
  });
}

export async function captureEvents(page: Page) {
  const events: AnalyticsEvent[] = [];
  await looksLikeABrowser(page);
  await page.route("https://posthog-test.invalid/**", async (route) => {
    if (route.request().method() === "GET" && route.request().url().includes("/array/")) {
      await route.fulfill({ json: { hasFeatureFlags: false, sessionRecording: { endpoint: "/s/", sampleRate: null, minimumDurationMilliseconds: null, consoleLogRecordingEnabled: false, recordCanvas: false, masking: { maskAllInputs: false, maskTextSelector: "[data-replay-private]" }, networkPayloadCapture: { recordHeaders: false, recordBody: false } } } });
      return;
    }
    if (route.request().method() === "POST") {
      const raw = route.request().postData() || "";
      let data;
      try { data = JSON.parse(raw); } catch {
        const encoded = new URLSearchParams(raw).get("data") || "";
        try { data = JSON.parse(encoded); } catch { data = JSON.parse(Buffer.from(encoded, "base64").toString("utf8")); }
      }
      events.push(...(Array.isArray(data) ? data : data.batch || [data]));
    }
    await route.fulfill({ json: { status: 1 } });
  });
  return events;
}

/** The demo lives on the "New to Bloom?" introduction, one tap from the sign-in page. */
export async function openDemo(page: Page) {
  await page.getByRole("link", { name: "New to Bloom? Get to know it" }).click();
  await page.getByRole("button", { name: "Try the demo garden" }).click();
}
