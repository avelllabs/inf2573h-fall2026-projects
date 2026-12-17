import { expect, test, type Page } from "@playwright/test";
import { captureEvents, type AnalyticsEvent, openDemo } from "./helpers";

const storageKey = "sb-bloom-test-auth-token";
const alice = "11111111-1111-4111-8111-111111111111";
const bob = "22222222-2222-4222-8222-222222222222";

function session(id: string) {
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const token = [Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ sub: id, exp: expires, role: "authenticated" })).toString("base64url"), "test-signature"].join(".");
  return {
    access_token: token, refresh_token: "sensitive-refresh-token", token_type: "bearer", expires_at: expires, expires_in: 3600,
    user: {
      id, email: id === alice ? "alice@example.test" : "bob@example.test", aud: "authenticated", created_at: "2026-10-15T00:00:00Z",
      app_metadata: { provider: "google", providers: ["google"] },
      user_metadata: { ...(id === alice ? { full_name: "Alice Google" } : {}), name: id === alice ? "Unused fallback" : "Bob Fallback", access_token: "sensitive-metadata-token" },
    },
  };
}

test.use({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ alice, bob }) => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
    for (const id of [alice, bob]) localStorage.setItem(`bloom:v1:tutorial:${id}`, "seen");
  }, { alice, bob });
});

async function mockCloud(page: Page, beforeRead?: (id: string) => Promise<void>) {
  await page.route("https://bloom-test.supabase.co/auth/v1/authorize**", async (route) => {
    const redirect = new URL(new URL(route.request().url()).searchParams.get("redirect_to")!);
    redirect.searchParams.set("code", "sensitive-google-oauth-code");
    await route.fulfill({ status: 302, headers: { location: redirect.toString() } });
  });
  await page.route("https://bloom-test.supabase.co/auth/v1/token**", (route) => route.fulfill({ json: session(alice) }));
  await page.route("https://bloom-test.supabase.co/auth/v1/logout**", (route) => route.fulfill({ status: 204 }));
  await page.route("https://bloom-test.supabase.co/rest/v1/**", async (route) => {
    if (route.request().method() === "POST") { await route.fulfill({ json: 2 }); return; }
    const id = new URL(route.request().url()).searchParams.get("user_id")?.replace("eq.", "") || alice;
    await beforeRead?.(id);
    await route.fulfill({ json: [{ revision: 1, document: { name: "Editable garden label", data: {
      ideas: [], steps: [], materials: [], settings: { morningEnabled: false, morningTime: "08:00" },
    } } }] });
  });
}

const identifies = (events: AnalyticsEvent[], id: string) => events.filter((event) => event.event === "$identify" && event.properties.distinct_id === id);
const accountViews = (events: AnalyticsEvent[], id: string) => events.filter((event) => event.event === "$pageview" && event.properties.distinct_id === id);

async function broadcast(page: Page, value: ReturnType<typeof session>, event = "SIGNED_IN") {
  await page.evaluate(({ value, event, storageKey }) => {
    localStorage.setItem(storageKey, JSON.stringify(value));
    const channel = new BroadcastChannel(storageKey);
    channel.postMessage({ event, session: value });
    channel.close();
  }, { value, event, storageKey });
}

test("Google callback, refresh, client navigation, logout, and re-login use the Supabase id", async ({ page }) => {
  const events = await captureEvents(page);
  await mockCloud(page);
  await page.goto("/login");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect.poll(() => identifies(events, alice).length).toBe(1);
  expect(identifies(events, alice)[0].$set).toEqual({ email: "alice@example.test", name: "Alice Google" });
  expect(identifies(events, alice)[0].properties.$process_person_profile).toBe(true);
  expect(identifies(events, alice)[0].properties.$anon_distinct_id).toBeUndefined();
  await expect.poll(() => accountViews(events, alice).length).toBe(1);
  expect(events.indexOf(identifies(events, alice)[0])).toBeLessThan(events.indexOf(accountViews(events, alice)[0]));
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Materials", exact: true }).click();
  await expect.poll(() => accountViews(events, alice).length).toBe(2);
  expect(identifies(events, alice)).toHaveLength(1);
  await page.reload();
  await expect.poll(() => identifies(events, alice).length).toBe(2);
  expect(identifies(events, alice)[1].properties.$anon_distinct_id).toBeUndefined();
  await expect.poll(() => accountViews(events, alice).length).toBe(3);
  const logoutIndex = events.length;
  await page.getByRole("button", { name: /Account menu/ }).first().click();
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL("http://127.0.0.1:3100/");
  await expect.poll(() => events.slice(logoutIndex).some((e) => e.event === "$pageview" && e.properties.session_mode === "signed_out")).toBe(true);
  expect(events.at(-1)!.properties.distinct_id).not.toBe(alice);
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect.poll(() => identifies(events, alice).length).toBe(3);
  await expect.poll(() => accountViews(events, alice).length).toBe(4);
  expect(JSON.stringify(events)).not.toMatch(/sensitive-|Unused fallback|Editable garden label|test-signature/);
  expect(events.some((e) => e.event === "$snapshot")).toBe(false);
});

test("an account's first tutorial must be finished and records only whether they are a study participant", async ({ page }) => {
  const events = await captureEvents(page);
  // A first sign-in arrives through the OAuth callback; a later reload checks that the tutorial stays finished.
  await page.addInitScript((alice) => {
    if (new URLSearchParams(location.search).has("code")) localStorage.removeItem(`bloom:v1:tutorial:${alice}`);
  }, alice);
  await mockCloud(page);
  await page.goto("/login");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  const tutorial = page.locator("dialog[data-tutorial]");
  await expect(tutorial).toBeVisible();
  await expect(tutorial.getByRole("button", { name: "Skip", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(tutorial).toBeVisible();
  for (let i = 0; i < 3; i++) await tutorial.getByRole("button", { name: "Next", exact: true }).click();
  const start = tutorial.getByRole("button", { name: "Start planting", exact: true });
  await expect(start).toBeDisabled();
  await tutorial.getByRole("radio", { name: "No", exact: true }).check();
  await page.keyboard.press("ArrowLeft");
  await expect(tutorial.getByRole("radio", { name: "Yes, I'm a participant" })).toBeChecked();
  await expect(tutorial.getByText("Thanks for taking part in the test.", { exact: false })).toBeVisible();
  await tutorial.getByRole("radio", { name: "No", exact: true }).check();
  await expect(tutorial.getByText("Got it, you're not in the test.", { exact: false })).toBeVisible();
  await tutorial.getByRole("radio", { name: "Yes, I'm a participant" }).check();
  await start.click();
  await expect(tutorial).toBeHidden();
  const sets = () => events.filter((e) => e.event === "$set" && e.properties.distinct_id === alice);
  await expect.poll(() => sets().length).toBe(1);
  expect(sets()[0].$set).toEqual({ study_participant: true });
  await page.reload();
  await expect.poll(() => identifies(events, alice).length).toBe(2);
  await expect(tutorial).toBeHidden();
  await page.getByRole("button", { name: /Account menu/ }).first().click();
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  await openDemo(page);
  await expect(tutorial.getByRole("radio")).toHaveCount(0);
  await tutorial.getByRole("button", { name: "Skip", exact: true }).click();
  expect(events.filter((e) => JSON.stringify(e).includes("study_participant"))).toHaveLength(1);
});

test("account switching ignores stale garden reads, updates auth metadata once, and never merges users", async ({ page }) => {
  const events = await captureEvents(page);
  let releaseAlice!: () => void;
  const aliceRead = new Promise<void>((resolve) => { releaseAlice = resolve; });
  await page.addInitScript(({ value, storageKey }) => localStorage.setItem(storageKey, JSON.stringify(value)), { value: session(alice), storageKey });
  await mockCloud(page, async (id) => { if (id === alice) await aliceRead; });
  await page.goto("/today");
  // Identification must not wait for garden loading, and must use Auth rather than its editable profile.
  await expect.poll(() => identifies(events, alice).length).toBe(1);
  expect(accountViews(events, alice)).toHaveLength(0);
  await broadcast(page, session(bob));
  await expect.poll(() => identifies(events, bob).length).toBe(1);
  expect(identifies(events, bob)[0].$set).toEqual({ email: "bob@example.test", name: "Bob Fallback" });
  expect(identifies(events, bob)[0].properties.$anon_distinct_id).toBeUndefined();
  await expect.poll(() => accountViews(events, bob).length).toBe(1);
  releaseAlice();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Materials", exact: true }).click();
  await expect.poll(() => accountViews(events, bob).length).toBe(2);
  expect(accountViews(events, alice)).toHaveLength(0);
  await broadcast(page, session(bob), "TOKEN_REFRESHED");
  const updated = session(bob);
  updated.user.user_metadata.name = "Bob Updated Google Name";
  await broadcast(page, updated, "USER_UPDATED");
  await expect.poll(() => events.filter((e) => e.event === "$set" && e.$set?.name === "Bob Updated Google Name").length).toBe(1);
  await broadcast(page, updated, "TOKEN_REFRESHED");
  await page.getByRole("link", { name: "Growing", exact: true }).click();
  await expect.poll(() => accountViews(events, bob).length).toBe(3);
  expect(identifies(events, bob)).toHaveLength(1);
  expect(events.filter((e) => e.event === "$set")).toHaveLength(1);
  expect(JSON.stringify(events)).not.toMatch(/sensitive-|test-signature/);
});

test("an existing analytics opt-out survives account switching and logout", async ({ page }) => {
  const events = await captureEvents(page);
  await page.addInitScript(({ value, storageKey }) => {
    localStorage.setItem(storageKey, JSON.stringify(value));
    localStorage.setItem("__ph_opt_in_out_phc_connection_test", "0");
  }, { value: session(alice), storageKey });
  await mockCloud(page);
  await page.goto("/today");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Materials", exact: true }).click();
  await expect(page).toHaveURL(/\/materials$/);
  await broadcast(page, session(bob));
  await page.getByRole("link", { name: "Growing", exact: true }).click();
  await expect(page).toHaveURL(/\/growing$/);
  await page.getByRole("button", { name: /Account menu/ }).first().click();
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL("http://127.0.0.1:3100/");
  expect(await page.evaluate(() => localStorage.getItem("__ph_opt_in_out_phc_connection_test"))).toBe("0");
  await openDemo(page);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await page.getByRole("link", { name: "Plant an idea", exact: true }).first().click();
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Opted-out private idea");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your idea buds" })).toBeVisible();
  expect(events).toHaveLength(0);
});
