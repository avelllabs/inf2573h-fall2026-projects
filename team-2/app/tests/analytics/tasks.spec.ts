import { expect, test } from "@playwright/test";
import { captureEvents, openDemo } from "./helpers";
import type { GardenDocument } from "../../src/lib/cloud";

const userId = "33333333-3333-4333-8333-333333333333";
test.use({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
});

test("cloud task successes wait for a confirmed save, survive retry once, and do not replay on reload", async ({ page }) => {
  const events = await captureEvents(page);
  await page.addInitScript(({ userId }) => {
    const expires = Math.floor(Date.now() / 1000) + 3600;
    const token = [btoa(JSON.stringify({ alg: "HS256", typ: "JWT" })), btoa(JSON.stringify({ sub: userId, exp: expires })), "signature"].join(".");
    localStorage.setItem(`bloom:v1:tutorial:${userId}`, "seen");
    localStorage.setItem("sb-bloom-test-auth-token", JSON.stringify({
      access_token: token, refresh_token: "secret-refresh", expires_at: expires, token_type: "bearer",
      user: { id: userId, email: "test@example.test", created_at: "2026-10-15", aud: "authenticated", app_metadata: {}, user_metadata: { name: "Tester" } },
    }));
  }, { userId });
  let document: GardenDocument = { name: "Tester", data: { ideas: [], steps: [], materials: [], settings: { morningEnabled: false, morningTime: "08:00" } } };
  let revision = 1;
  let offline = true;
  await page.route("https://bloom-test.supabase.co/rest/v1/**", async (route) => {
    if (route.request().method() === "POST") {
      if (offline) { await route.fulfill({ status: 503, json: { message: "offline" } }); return; }
      document = route.request().postDataJSON().garden_document;
      await route.fulfill({ json: ++revision });
    } else await route.fulfill({ json: [{ document, revision }] });
  });
  await page.goto("/new");
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Private bookshelf idea");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();
  await page.getByRole("textbox", { name: "Next step", exact: true }).fill("Private first step");
  await page.getByRole("button", { name: "Tomorrow, 9 am", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Your changes have not reached the cloud.", { exact: false })).toBeVisible();
  expect(events.filter((event) => ["idea_created", "step_created", "reminder_saved"].includes(event.event))).toHaveLength(0);
  offline = false;
  await page.getByRole("button", { name: "Retry save" }).click();
  await expect.poll(() => events.filter((event) => event.event === "reminder_saved").length).toBe(1);
  const ideaId = document.data.ideas[0].id;
  expect(events.find((event) => event.event === "idea_created")!.properties).toMatchObject({
    distinct_id: userId, session_mode: "account", idea_id: ideaId, input_method: "text", has_first_step: true, has_reminder: true,
  });
  expect(events.filter((event) => event.event === "step_created")).toHaveLength(1);
  await page.getByRole("link", { name: "See it in your garden" }).click();
  await expect.poll(() => events.filter((event) => event.event === "idea_opened").length).toBe(1);
  await page.getByRole("button", { name: 'Mark "Private first step" as done', exact: true }).click();
  await expect.poll(() => events.filter((event) => event.event === "step_completed").length).toBe(1);
  await page.getByRole("textbox", { name: "Add a step", exact: true }).fill("Private next step");
  await page.getByRole("button", { name: "Add step", exact: true }).click();
  await expect.poll(() => events.filter((event) => event.event === "step_created").length).toBe(2);
  await page.getByRole("button", { name: "Edit", exact: true }).first().click();
  await page.getByRole("button", { name: "Tomorrow, 9 am", exact: true }).first().click();
  await expect.poll(() => events.filter((event) => event.event === "reminder_saved").length).toBe(2);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Mark as bloomed", exact: true }).click();
  await page.getByRole("button", { name: "Bloom it", exact: true }).click();
  await expect.poll(() => events.filter((event) => event.event === "idea_completed").length).toBe(1);
  await page.getByRole("button", { name: "Stay here", exact: true }).click();
  await page.getByRole("link", { name: "Garden", exact: true }).first().click();
  await expect.poll(() => events.filter((event) => event.event === "garden_viewed").length).toBe(1);
  await page.reload();
  await expect.poll(() => events.filter((event) => event.event === "$pageview" && event.properties.page_path === "/garden").length).toBe(2);
  expect(events.filter((event) => event.event === "idea_created")).toHaveLength(1);
  expect(events.filter((event) => event.event === "idea_completed")).toHaveLength(1);
  expect(JSON.stringify(events)).not.toMatch(/Private|secret-refresh/);
});

test("voice capture reports one final result per attempt, safe failures, and a voice-created demo idea", async ({ page }) => {
  const events = await captureEvents(page);
  await page.addInitScript(() => {
    let attempt = 0;
    class Recognition {
      onstart?: () => void;
      onresult?: (event: unknown) => void;
      onerror?: (event: { error: string }) => void;
      onend?: () => void;
      start() {
        const run = ++attempt;
        setTimeout(() => {
          this.onstart?.();
          if (run === 1) this.onerror?.({ error: "not-allowed" });
          else {
            this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "Private spoken recipe" }], { isFinal: true })] });
            this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "Private extra phrase" }], { isFinal: true })] });
          }
          this.onend?.();
        }, 0);
      }
      stop() { this.onend?.(); }
      abort() { this.onend?.(); }
    }
    Object.assign(window, { SpeechRecognition: Recognition });
  });
  await page.goto("/");
  await openDemo(page);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await page.getByRole("link", { name: "Plant an idea", exact: true }).first().click();
  await page.getByRole("button", { name: "Start voice typing for your idea", exact: true }).click();
  await expect.poll(() => events.filter((event) => event.event === "voice_failed").length).toBe(1);
  expect(events.find((event) => event.event === "voice_failed")!.properties).toMatchObject({ error_type: "not-allowed", voice_context: "idea" });
  await page.getByRole("button", { name: "Start voice typing for your idea", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Your idea", exact: true })).toHaveValue("Private spoken recipe Private extra phrase");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  await expect.poll(() => events.filter((event) => event.event === "idea_created").length).toBe(1);
  expect(events.filter((event) => event.event === "voice_started")).toHaveLength(2);
  expect(events.filter((event) => event.event === "voice_transcription_completed")).toHaveLength(1);
  expect(events.find((event) => event.event === "idea_created")!.properties).toMatchObject({ session_mode: "demo", input_method: "voice", has_first_step: false, has_reminder: false });
  expect(JSON.stringify(events)).not.toMatch(/Private|recipe/);
});
