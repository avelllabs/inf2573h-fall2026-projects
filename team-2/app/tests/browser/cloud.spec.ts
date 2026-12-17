import { expect, test, type Page } from "@playwright/test";
import type { GardenDocument } from "../../src/lib/cloud";
import { readFileSync } from "node:fs";

const userId = "11111111-1111-4111-8111-111111111111";
const fresh = (): GardenDocument => ({
  name: "Test Gardener",
  data: { ideas: [], steps: [], materials: [], settings: { morningEnabled: false, morningTime: "08:00" } },
});

async function authenticate(page: Page) {
  await page.addInitScript(({ userId }) => {
    const expires = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem(`bloom:v1:tutorial:${userId}`, "seen");
    const token = [btoa(JSON.stringify({ alg: "HS256", typ: "JWT" })), btoa(JSON.stringify({ sub: userId, exp: expires, role: "authenticated" })), "test-signature"].join(".");
    localStorage.setItem("sb-bloom-test-auth-token", JSON.stringify({
      access_token: token, refresh_token: "test-refresh", expires_at: expires, expires_in: 3600, token_type: "bearer",
      user: { id: userId, email: "test@example.test", created_at: "2026-10-15T00:00:00Z", user_metadata: { full_name: "Test Gardener" }, app_metadata: {}, aud: "authenticated" },
    }));
  }, { userId });
}

test("the existing Google button hands off to Supabase OAuth", async ({ page }) => {
  await page.route("https://bloom-test.supabase.co/auth/v1/authorize**", (route) => route.fulfill({ contentType: "text/html", body: "OAuth handoff" }));
  await page.goto("/login");
  await expect(page).toHaveURL("http://127.0.0.1:3100/");
  await expect(page.locator("#entry-notice")).toHaveText("By signing in, you agree to our Privacy Policy.");
  await page.getByRole("link", { name: "Privacy Policy", exact: true }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page).toHaveTitle("Privacy Policy | Bloom");
  await expect(page.getByRole("heading", { name: "Privacy Policy", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "← Back to Bloom", exact: true }).first().click();
  await expect(page).toHaveURL("http://127.0.0.1:3100/");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(/bloom-test\.supabase\.co\/auth\/v1\/authorize/);
  const url = new URL(page.url());
  expect(url.searchParams.get("provider")).toBe("google");
  expect(url.searchParams.get("redirect_to")).toBe("http://127.0.0.1:3100/");
  expect(url.searchParams.get("code_challenge")).toBeTruthy();
});

test("cloud edits save, survive reload, and expose failed saves with retry", async ({ page }) => {
  await authenticate(page);
  let document = fresh();
  let revision = 1;
  let offline = false;
  await page.route("https://bloom-test.supabase.co/rest/v1/**", async (route) => {
    if (route.request().url().includes("/rpc/save_bloom_garden")) {
      if (offline) { await route.fulfill({ status: 503, json: { message: "offline" } }); return; }
      const body = route.request().postDataJSON();
      expect(body.garden_user_id).toBe(userId);
      expect(body.expected_revision).toBe(revision);
      document = body.garden_document;
      await route.fulfill({ json: ++revision });
    } else {
      await route.fulfill({ json: [{ document, revision }] });
    }
  });
  await page.goto("/today");
  await page.goto("/new");
  await page.locator("textarea").first().fill("A scarf for winter");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  await expect.poll(() => document.data.ideas.length).toBe(1);
  await expect(page.getByText("Garden saved", { exact: true })).toBeVisible();
  await page.reload();
  await page.goto("/garden");
  await expect(page.getByRole("button", { name: "A scarf for winter: Seed", exact: true })).toBeVisible();

  offline = true;
  await page.goto("/profile");
  await page.getByLabel("Name", { exact: true }).fill("Renamed Gardener");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Your changes have not reached the cloud.", { exact: false })).toBeVisible();
  expect(document.name).toBe("Test Gardener");
  offline = false;
  await page.getByRole("button", { name: "Retry save" }).click();
  await expect.poll(() => document.name).toBe("Renamed Gardener");
  await expect(page.getByText("Garden saved", { exact: true })).toBeVisible();
});

test("a cloud read failure never initializes an empty replacement garden", async ({ page }) => {
  await authenticate(page);
  let writes = 0;
  await page.route("https://bloom-test.supabase.co/rest/v1/**", async (route) => {
    if (route.request().method() === "POST") writes++;
    await route.fulfill({ status: 503, json: { message: "unavailable" } });
  });
  await page.goto("/today");
  await expect(page.getByText("Your cloud garden could not be opened.", { exact: false })).toBeVisible({ timeout: 20000 });
  expect(writes).toBe(0);
});

test("legacy name-based sessions cannot bypass Google login", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("bloom:v1:session", JSON.stringify({ id: "sylvia", name: "Sylvia" }));
    localStorage.setItem("bloom:v1:data:sylvia", JSON.stringify({ ideas: [{ title: "Private local idea" }] }));
  });
  let requests = 0;
  await page.route("https://bloom-test.supabase.co/rest/v1/**", async (route) => {
    requests++;
    await route.abort();
  });
  await page.goto("/today");
  await expect(page).toHaveURL("http://127.0.0.1:3100/");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
  await expect(page.getByRole("textbox", { name: "Your name" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open my garden" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "New to Bloom? Get to know it" })).toBeVisible();
  await expect(page.getByText("or try it locally", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Private local idea")).toHaveCount(0);
  expect(requests).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem("bloom:v1:data:sylvia"))).not.toBeNull();
});

test("every demo entry and refresh starts fresh without persisting participant data", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("bloom:v1:data:demo", JSON.stringify({ ideas: [{ title: "Old persisted demo content" }] }));
  });
  let requests = 0;
  await page.route("https://bloom-test.supabase.co/rest/v1/**", async (route) => {
    requests++;
    await route.abort();
  });
  const plant = async () => {
    await page.getByRole("link", { name: "Plant an idea", exact: true }).first().click();
    await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Demo participant private idea");
    await page.getByRole("button", { name: "Plant it", exact: true }).click();
    await page.getByRole("button", { name: "Skip for now", exact: true }).click();
    await page.getByRole("link", { name: "Garden", exact: true }).click();
    await expect(page.getByRole("button", { name: "Demo participant private idea: Seed", exact: true })).toBeVisible();
  };
  const expectFresh = async () => {
    await expect(page.getByRole("button", { name: /Demo participant private idea/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Old persisted demo content/ })).toHaveCount(0);
  };
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Try the demo garden" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await plant();
  await page.getByRole("button", { name: "Demo Account menu", exact: true }).click();
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  await page.getByRole("link", { name: "New to Bloom? Get to know it" }).click();
  await page.getByRole("button", { name: "Try the demo garden" }).click();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await page.getByRole("link", { name: "Garden", exact: true }).click();
  await expectFresh();
  await plant();
  await page.reload();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expectFresh();
  expect(requests).toBe(0);
  const stored = await page.evaluate(() => ({
    data: localStorage.getItem("bloom:v1:data:demo"),
    legacySession: localStorage.getItem("bloom:v1:session"),
  }));
  expect(stored.data).not.toContain("Demo participant private idea");
  expect(stored.legacySession).toBeNull();
  expect(await page.evaluate(async () => (await indexedDB.databases()).map((db) => db.name))).not.toContain("bloom-files");
});

test("cloud demo files use private Storage and are deleted after a garden reset saves", async ({ page }) => {
  await authenticate(page);
  let document = fresh();
  let revision = 1;
  let uploaded = false;
  let downloaded = false;
  let deleted = false;
  await page.route("https://bloom-test.supabase.co/rest/v1/**", async (route) => {
    if (route.request().url().includes("/rpc/")) {
      document = route.request().postDataJSON().garden_document;
      await route.fulfill({ json: ++revision });
    } else await route.fulfill({ json: [{ document, revision }] });
  });
  await page.route("https://bloom-test.supabase.co/storage/v1/**", async (route) => {
    const request = route.request();
    if (request.method() === "DELETE") {
      expect(document.data.materials).toHaveLength(0);
      expect(request.postDataJSON().prefixes[0]).toMatch(new RegExp(`^${userId}/`));
      deleted = true;
      await route.fulfill({ json: [] });
    } else if (request.method() === "GET") {
      expect(request.url()).toContain(`/object/bloom-materials/${userId}/`);
      expect(request.headers().authorization).toMatch(/^Bearer /);
      expect(request.url()).not.toContain("/public/");
      downloaded = true;
      await route.fulfill({ contentType: "image/jpeg", body: readFileSync("public/demo/cat.jpg") });
    } else {
      expect(request.url()).toContain(`/bloom-materials/${userId}/`);
      uploaded = true;
      await route.fulfill({ json: { Key: "demo-photo", Id: "demo-photo" } });
    }
  });
  await page.goto("/settings");
  await page.getByRole("button", { name: "Add the demo garden", exact: true }).click();
  await expect.poll(() => uploaded && document.data.materials.length > 0).toBe(true);
  await expect(page.getByText("Garden saved", { exact: true })).toBeVisible();
  await page.goto("/materials");
  await expect.poll(() => downloaded).toBe(true);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Start over", exact: true }).click();
  await page.getByRole("button", { name: "Delete everything", exact: true }).click();
  await expect.poll(() => deleted).toBe(true);
  expect(document.data.ideas).toHaveLength(0);
});
