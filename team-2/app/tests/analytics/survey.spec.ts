import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { captureEvents, openDemo } from "./helpers";
import { STUDY_SURVEY } from "../../src/lib/study-survey-config";
import { participationKey, surveyDoneKey } from "../../src/lib/study-survey";
import type { GardenDocument } from "../../src/lib/cloud";

const userId = "44444444-4444-4444-8444-444444444444";
const ideaId = "55555555-5555-4555-8555-555555555555";
test.use({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" });
async function setup(page: Page, participant: boolean, live = true, closeMoment = true) {
  const events = await captureEvents(page);
  await page.addInitScript(({ userId, key, participant }) => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
    const expires = Math.floor(Date.now() / 1000) + 3600;
    const token = [btoa(JSON.stringify({ alg: "HS256", typ: "JWT" })), btoa(JSON.stringify({ sub: userId, exp: expires })), "signature"].join(".");
    localStorage.setItem(`bloom:v1:tutorial:${userId}`, "seen");
    localStorage.setItem(key, JSON.stringify(participant));
    localStorage.setItem("sb-bloom-test-auth-token", JSON.stringify({ access_token: token, refresh_token: "secret", expires_at: expires, token_type: "bearer",
      user: { id: userId, email: "survey@example.test", aud: "authenticated", created_at: "2026-10-15", app_metadata: {}, user_metadata: { name: "Survey Tester" } } }));
  }, { userId, key: participationKey(userId), participant });
  let document: GardenDocument = { name: "Survey Tester", data: { ideas: [{ id: ideaId, title: "Private bookshelf", note: "Private text", color: "cobalt", status: "growing", createdAt: new Date().toISOString(), lastWateredAt: new Date().toISOString() }], steps: [], materials: [], settings: { morningEnabled: false, morningTime: "08:00" } } };
  let release: (() => void) | undefined;
  const waitForWrite = new Promise<void>((resolve) => { release = resolve; });
  await page.route("https://bloom-test.supabase.co/rest/v1/**", async (route) => {
    if (route.request().method() === "POST") {
      await waitForWrite;
      document = route.request().postDataJSON().garden_document;
      await route.fulfill({ json: 2 });
    } else await route.fulfill({ json: [{ document, revision: 1 }] });
  });
  await page.route("https://posthog-test.invalid/api/surveys/**", (route) => route.fulfill({ json: { surveys: live ? [{ ...STUDY_SURVEY, type: "api", start_date: "2026-01-01T00:00:00Z", end_date: null }] : [] } }));
  await page.goto(`/garden/${ideaId}`);
  await page.getByRole("button", { name: "Mark as bloomed", exact: true }).click();
  await page.getByRole("button", { name: "Bloom it", exact: true }).click();
  if (closeMoment) await page.getByRole("button", { name: "Stay here", exact: true }).click();
  return { events, release: () => release!() };
}

test("ratings open after Bloom it is cloud-confirmed without visiting Garden, submit once, and stay private on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { events, release } = await setup(page, true);
  expect(events.filter((event) => event.event === "survey shown")).toHaveLength(0);
  await expect(page.getByRole("dialog", { name: "How was Bloom?" })).not.toBeVisible();
  release();
  const dialog = page.getByRole("dialog", { name: "How was Bloom?" });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/garden/${ideaId}$`));
  await page.screenshot({ path: test.info().outputPath("study-survey-mobile.png"), fullPage: true });
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await expect(dialog.getByRole("button", { name: "Send feedback" })).toBeDisabled();
  for (const [index, rating] of [5, 6, 7].entries()) await dialog.locator('fieldset').nth(index).getByRole("radio", { name: String(rating), exact: true }).check();
  await dialog.getByRole("button", { name: "Send feedback" }).click();
  await expect(dialog).not.toBeVisible();
  await expect.poll(() => events.filter((event) => event.event === "survey sent").length).toBe(1);
  const sent = events.find((event) => event.event === "survey sent")!;
  expect(sent.properties).toMatchObject({ distinct_id: userId, session_mode: "account", $survey_id: STUDY_SURVEY.id, $survey_completed: true, $survey_response: 5, $survey_response_1: 6, $survey_response_2: 7 });
  expect(events.filter((event) => event.event === "survey shown")).toHaveLength(1);
  expect(JSON.stringify(sent)).not.toMatch(/Private|secret|survey@example/);
  expect(await page.evaluate((key) => localStorage.getItem(key), surveyDoneKey(userId))).toBe("sent");
  await page.reload();
  await expect(page.getByRole("button", { name: "Mark as bloomed", exact: true })).toHaveCount(0);
  await expect(dialog).not.toBeVisible();
  expect(events.filter((event) => event.event === "survey sent")).toHaveLength(1);
});

test("ratings wait until the bloom moment has been closed", async ({ page }) => {
  const { release } = await setup(page, true, true, false);
  const moment = page.getByRole("dialog", { name: "It bloomed!" });
  await expect(moment).toBeVisible();
  release();
  await expect(page.getByText("Garden saved", { exact: true })).toBeAttached();
  const ratings = page.getByRole("dialog", { name: "How was Bloom?" });
  await expect(ratings).not.toBeVisible();
  await page.getByRole("button", { name: "Stay here", exact: true }).click();
  await expect(moment).toHaveCount(0);
  await expect(ratings).toBeVisible();
});

for (const mode of ["non-participant", "paused", "unavailable", "opted-out", "required", "account-switch"] as const) {
  test(`survey safely handles ${mode} visitors`, async ({ page }) => {
    if (mode === "required") await page.setViewportSize({ width: 375, height: 812 });
    if (mode === "opted-out") await page.addInitScript(() => localStorage.setItem("__ph_opt_in_out_phc_connection_test", "0"));
    const { events, release } = await setup(page, mode !== "non-participant", mode !== "paused");
    if (mode === "unavailable") await page.route("https://posthog-test.invalid/api/surveys/**", (route) => route.abort());
    release();
    await expect(page.getByText("Garden saved", { exact: true })).toBeVisible();
    const dialog = page.getByRole("dialog", { name: "How was Bloom?" });
    if (mode === "account-switch") {
      await expect(dialog).toBeVisible();
      await page.evaluate(() => {
        const storageKey = "sb-bloom-test-auth-token";
        const value = JSON.parse(localStorage.getItem(storageKey)!);
        value.user.id = "66666666-6666-4666-8666-666666666666";
        value.user.email = "other@example.test";
        localStorage.setItem(storageKey, JSON.stringify(value));
        const channel = new BroadcastChannel(storageKey);
        channel.postMessage({ event: "SIGNED_IN", session: value });
        channel.close();
      });
      await expect(dialog).not.toBeVisible();
      expect(events.filter((event) => event.event === "survey sent")).toHaveLength(0);
    } else if (mode === "required") {
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Skip survey" })).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeVisible();
      await page.goto("/privacy");
      await expect(page.getByRole("heading", { name: "Privacy Policy", exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await expect(dialog).not.toBeVisible();
      await page.goto(`/garden/${ideaId}`);
      await expect(dialog).toBeVisible();
      await page.reload();
      await expect(dialog).toBeVisible();
      expect(events.filter((event) => event.event === "survey sent" || event.event === "survey dismissed")).toHaveLength(0);
    } else {
      await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Materials", exact: true }).click();
      await expect(page).toHaveURL(/\/materials$/);
      await expect(dialog).not.toBeVisible();
      expect(events.filter((event) => event.event.startsWith("survey "))).toHaveLength(0);
    }
  });
}

test("study replay preserves readable styled content, excludes credentials, and stops for demo", async ({ page }) => {
  const { events, release } = await setup(page, true);
  release();
  const dialog = page.getByRole("dialog", { name: "How was Bloom?" });
  await expect(dialog).toBeVisible();
  for (const fieldset of await dialog.locator("fieldset").all()) await fieldset.getByRole("radio", { name: "4", exact: true }).check();
  await dialog.getByRole("button", { name: "Send feedback" }).click();
  await page.evaluate(() => {
    const element = document.createElement("div");
    element.textContent = "Private replay text";
    element.setAttribute("data-access-token", "AuthenticationAttributeSecret");
    const input = document.createElement("input");
    input.value = "Private input secret";
    element.append(input);
    const password = document.createElement("input");
    password.type = "password";
    password.value = "Authentication password secret";
    element.append(password);
    const hidden = document.createElement("input");
    hidden.type = "hidden";
    hidden.value = "Authentication hidden secret";
    element.append(hidden);
    const link = document.createElement("a");
    link.href = "/new?access_token=AuthenticationQuerySecret#refresh_token=AuthenticationFragmentSecret";
    element.append(link);
    const excluded = document.createElement("p");
    excluded.dataset.replayPrivate = "true";
    excluded.textContent = "ExcludedRegionSecret";
    element.append(excluded);
    document.body.append(element);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    console.log("Private console secret");
  });
  const replayAt = Date.now();
  await page.getByRole("link", { name: "Growing", exact: true }).click();
  await expect.poll(() => events.filter((event) => event.event === "$snapshot").length, { timeout: 20000 }).toBeGreaterThan(0);
  const snapshots = events.filter((event) => event.event === "$snapshot");
  const { gunzipSync } = await import("node:zlib");
  function unpack(value: unknown): unknown {
    if (typeof value === "string" && value.charCodeAt(0) === 31 && value.charCodeAt(1) === 139) return unpack(JSON.parse(gunzipSync(Buffer.from(value, "latin1")).toString()));
    if (Array.isArray(value)) return value.map(unpack);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, unpack(item)]));
    return value;
  }
  const decoded = unpack(snapshots);
  expect(JSON.stringify(decoded)).toContain("Private bookshelf");
  expect(JSON.stringify(decoded)).toContain("Private input secret");
  expect(JSON.stringify(decoded)).toContain("Bloom it");
  expect(JSON.stringify(decoded)).not.toMatch(/Authentication(?: password secret| hidden secret|AttributeSecret|QuerySecret|FragmentSecret)|ExcludedRegionSecret|Private console secret/);
  expect(JSON.stringify(decoded)).toContain('"type":2');
  expect(snapshots.every((event) => event.properties.distinct_id === userId && event.properties.session_mode === "account")).toBe(true);
  // Reconstruct the real decompressed recording with rrweb, so missing CSS is a failing test.
  const recording = (decoded as { properties: { $snapshot_data: { type: number; timestamp: number }[] } }[])
    .flatMap((event) => event.properties.$snapshot_data).sort((a, b) => a.timestamp - b.timestamp);
  const source = readFileSync("node_modules/posthog-js/dist/rrweb.js", "utf8");
  const exported = source.match(/(\w+) as Replayer[,}]/)![1];
  const script = source.replace(/export\{[^}]+\};/, `window.BloomReplayer=${exported};`);
  const replayContext = await page.context().browser()!.newContext();
  try {
    const replay = await replayContext.newPage();
    await replay.setContent('<style>body{margin:0}.replayer-wrapper{position:relative}.replayer-wrapper>iframe,.replayer-mouse-tail{position:absolute;top:0;left:0}</style><main id="replay"></main>');
    await replay.addScriptTag({ content: script });
    await replay.evaluate(({ recording, replayAt }) => {
      const Constructor = (window as unknown as { BloomReplayer: new (events: unknown[], config: object) => { pause: (time: number) => void } }).BloomReplayer;
      const player = new Constructor(recording, { root: document.getElementById("replay"), showWarning: false });
      player.pause(replayAt - recording[0].timestamp);
    }, { recording, replayAt });
    const frame = replay.frameLocator("iframe");
    await expect(frame.locator(".sidebar")).toBeVisible();
    await expect.poll(() => frame.locator(".app").evaluate((element) => getComputedStyle(element).display)).toBe("grid");
    await expect(frame.getByRole("link", { name: "Home", exact: true })).toBeVisible();
    await expect(frame.locator(".idea-title")).toContainText("Private bookshelf");
    await frame.locator("body").evaluate(() => document.fonts.ready.then(() => undefined));
    await replay.screenshot({ path: test.info().outputPath("readable-replay.png"), fullPage: true });
  } finally { await replayContext.close(); }

  await page.getByRole("button", { name: /Account menu/ }).click();
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  const afterLogout = events.filter((event) => event.event === "$snapshot").length;
  await openDemo(page);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Materials", exact: true }).click();
  await expect(page).toHaveURL(/\/materials$/);
  expect(events.filter((event) => event.event === "$snapshot")).toHaveLength(afterLogout);
});

test("switching study accounts rotates replay sessions before recording the next user", async ({ page }) => {
  const { events, release } = await setup(page, true);
  release();
  await expect(page.getByRole("dialog", { name: "How was Bloom?" })).toBeVisible();
  await expect.poll(() => events.filter((event) => event.event === "$snapshot").length, { timeout: 20000 }).toBeGreaterThan(0);
  const previous = events.filter((event) => event.event === "$snapshot");
  const nextId = "66666666-6666-4666-8666-666666666666";
  await page.evaluate(({ nextId, key }) => {
    localStorage.setItem(key, "true");
    localStorage.setItem(`bloom:v1:tutorial:${nextId}`, "seen");
    const storageKey = "sb-bloom-test-auth-token";
    const value = JSON.parse(localStorage.getItem(storageKey)!);
    value.user.id = nextId;
    value.user.email = "other@example.test";
    localStorage.setItem(storageKey, JSON.stringify(value));
    const channel = new BroadcastChannel(storageKey);
    channel.postMessage({ event: "SIGNED_IN", session: value });
    channel.close();
  }, { nextId, key: participationKey(nextId) });
  await expect(page.getByRole("dialog", { name: "How was Bloom?" })).not.toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Materials", exact: true }).click();
  await expect.poll(() => events.filter((event) => event.event === "$snapshot" && event.properties.distinct_id === nextId).length, { timeout: 20000 }).toBeGreaterThan(0);
  const previousSessions = new Set(previous.map((event) => event.properties.$session_id));
  for (const event of events.filter((event) => event.event === "$snapshot" && event.properties.distinct_id === nextId)) {
    expect(previousSessions.has(event.properties.$session_id)).toBe(false);
  }
});
