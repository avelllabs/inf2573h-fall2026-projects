import { expect, test, type Page } from "@playwright/test";

const GARDEN = "Tuesday club & friends + 🌷";
const joinUrl = `/join?garden=${encodeURIComponent(GARDEN)}`;

// The demo stands in for signing in; its first-run tutorial is skipped
const openDemo = async (page: Page) => {
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Try the demo garden" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
};

test("a garden invite opens the app, or keeps the garden through sign-in on the web", async ({ page }) => {
  await page.goto(joinUrl);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Join ${GARDEN}`);
  await expect(page.getByText(/Team gardens are a preview/)).toBeVisible();

  // The app button carries the exact name to bloom://join
  const href = await page.getByRole("link", { name: "Open in the Bloom app" }).getAttribute("href");
  expect(href).toBe(`bloom://join?garden=${encodeURIComponent(GARDEN)}`);

  // Signed out, "Use Bloom on the web" goes to sign in; the demo stands in for signing in here
  await page.getByRole("button", { name: "Use Bloom on the web" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => sessionStorage.getItem("bloom:v1:join"))).toBe(GARDEN);
  await openDemo(page);

  await page.locator(".sidebar").getByRole("link", { name: "Community", exact: true }).click();
  await expect(page.getByRole("heading", { name: `Join ${GARDEN}?` })).toBeVisible();
  await page.getByRole("button", { name: "Join garden", exact: true }).click();
  await expect(page.getByRole("heading", { name: GARDEN, exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: `Join ${GARDEN}?` })).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("bloom:v1:join"))).toBeNull();
});

test("signed in, an invite goes straight to Community to join", async ({ page }) => {
  await openDemo(page);
  await page.goto(joinUrl);
  await page.getByRole("button", { name: "Use Bloom on the web" }).click();
  await expect(page).toHaveURL(/\/community$/);
  // Opening /join reloaded the page, which starts the demo afresh, tutorial and all
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByRole("heading", { name: `Join ${GARDEN}?` })).toBeVisible();
  await page.getByRole("button", { name: "Not now", exact: true }).click();
  await expect(page.getByRole("heading", { name: `Join ${GARDEN}?` })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Grow a garden together" })).toBeVisible();
});

test("an invite without a garden says so", async ({ page }) => {
  await page.goto("/join");
  await expect(page.getByRole("heading", { name: "This invite is missing its garden" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open in the Bloom app" })).toHaveCount(0);
});
