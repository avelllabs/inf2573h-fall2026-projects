import { expect, test } from "@playwright/test";
import { looksLikeABrowser, openDemo } from "./helpers";

type Event = { event: string; properties: Record<string, unknown> };

test.use({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" });
test.beforeEach(async ({ page }) => {
  // Exercise a human-browser session; the SDK intentionally suppresses automation by default.
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  await looksLikeABrowser(page);
});

test("anonymous pageviews connect without capturing participant content or persisting identifiers", async ({ page }) => {
  const events: Event[] = [];
  await page.route("https://posthog-test.invalid/**", async (route) => {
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
  await page.goto("/?participant=private-person&access_token=oauth-secret#private-fragment");
  await expect.poll(() => events.length).toBe(1);
  expect(events[0].properties.$current_url).toBe("http://127.0.0.1:3100/");
  expect(events[0].properties.session_mode).toBe("signed_out");
  const visitor = events[0].properties.distinct_id;
  await openDemo(page);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect.poll(() => events.some((e) => e.properties.page_path === "/demo" && e.properties.session_mode === "demo")).toBe(true);
  const demoView = events.find((e) => e.properties.session_mode === "demo")!;
  expect(demoView.properties.$current_url).toBe("http://127.0.0.1:3100/demo");
  expect(demoView.properties.$pathname).toBe("/demo");
  const demo = events.find((e) => e.properties.session_mode === "demo")!.properties.distinct_id;
  expect(demo).not.toBe(visitor);
  await page.getByRole("link", { name: "Plant an idea", exact: true }).first().click();
  await expect.poll(() => events.some((e) => e.properties.$current_url === "http://127.0.0.1:3100/demo/new")).toBe(true);
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Private participant idea");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  await page.locator('a[href^="/garden/"]').first().click();
  await expect.poll(() => events.some((e) => e.properties.page_path === "/demo/garden/:idea")).toBe(true);
  await page.getByRole("button", { name: "Demo Account menu", exact: true }).click();
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  await openDemo(page);
  await expect.poll(() => events.filter((e) => e.properties.session_mode === "demo" && e.properties.page_path === "/demo").length).toBe(2);
  expect(events.at(-1)!.properties.distinct_id).not.toBe(demo);
  expect(events.every((e) => ["$pageview", "idea_created", "idea_opened"].includes(e.event))).toBe(true);
  expect(events.filter((e) => e.event === "idea_created")).toHaveLength(1);
  expect(JSON.stringify(events)).not.toMatch(/private-person|oauth-secret|private-fragment|Private participant idea/);
  const identifiers = await page.evaluate(() => ({
    local: Object.keys(localStorage).filter((key) => key.startsWith("ph_")),
    session: Object.keys(sessionStorage).filter((key) => key.startsWith("ph_")),
    cookies: document.cookie,
  }));
  expect(identifiers.local).toEqual([]);
  expect(identifiers.session).toEqual([]);
  expect(identifiers.cookies).not.toContain("ph_");
});

test("the demo remains usable when the analytics service cannot be reached", async ({ page }) => {
  await page.route("https://posthog-test.invalid/**", (route) => route.abort());
  await page.goto("/");
  await openDemo(page);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Demo/ }).first()).toBeVisible();
});
