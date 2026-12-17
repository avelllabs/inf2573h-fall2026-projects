import { expect, test, type Page } from "@playwright/test";

const openDemo = async (page: Page) => {
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Try the demo garden" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
};
const sidebar = (page: Page, name: string) => page.locator(".sidebar").getByRole("link", { name, exact: true });

test("AI breakdowns count down, and stop calling the AI once the allowance runs out", async ({ page }) => {
  let breakdowns = 0;
  let suggests = 0;
  await page.route("**/api/breakdown", (route) => {
    breakdowns++;
    return route.fulfill({ json: { steps: ["AI step one", "AI step two"], source: "gemini" } });
  });
  await page.route("**/api/suggest", (route) => {
    suggests++;
    return route.fulfill({ json: { step: "AI first step", reminder: "tonight", reason: "", source: "gemini" } });
  });
  await openDemo(page);
  await sidebar(page, "Plant an idea").click();
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Start a podcast with my best friend");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();

  const breakItDown = page.getByRole("button", { name: "Break it into small steps" });
  await expect(page.getByText("14 of 14 AI breakdowns left this month")).toBeVisible();
  for (let i = 0; i < 20; i++) {
    await breakItDown.click();
    await expect(page.getByText("AI step one")).toBeVisible();
    await page.getByRole("button", { name: "None of these" }).click();
  }
  expect(breakdowns).toBe(20);
  await expect(page.getByText(/You've used this month's AI breakdowns\. You'll get basic suggestions until/)).toBeVisible();

  // The 21st still works, from the built-in rules and without calling the AI
  await breakItDown.click();
  await expect(page.getByText(/so these are basic suggestions/)).toBeVisible();
  await expect(page.getByText("AI step one")).toHaveCount(0);
  await expect(page.locator(".plan-list label").first()).toBeVisible();
  expect(breakdowns).toBe(20);

  // Next-step suggestions fall back to the rules as well
  const before = suggests;
  await page.getByRole("button", { name: "None of these" }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Start a podcast with my brother instead");
  await page.waitForTimeout(1200);
  expect(suggests).toBe(before);

});

test("a step with a reminder can go to Google or Apple Calendar", async ({ page }) => {
  await page.route("**/api/suggest", (route) => route.fulfill({ json: { step: "AI first step", reminder: "tomorrow", reason: "", source: "gemini" } }));
  await openDemo(page);
  await sidebar(page, "Plant an idea").click();
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Start a podcast with my best friend");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();
  await page.getByRole("textbox", { name: "Next step", exact: true }).fill("List ten show names");
  await page.getByRole("button", { name: /Tomorrow/ }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const calendar = page.getByRole("button", { name: "Add to calendar: List ten show names" });
  await expect(calendar).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Google Calendar" })).toHaveCount(0);
  await calendar.click();
  const google = page.getByRole("menuitem", { name: "Google Calendar" });
  const url = new URL((await google.getAttribute("href"))!);
  expect(url.host).toBe("calendar.google.com");
  expect(url.searchParams.get("text")).toBe("List ten show names");
  expect(url.searchParams.get("dates")).toMatch(/^\d{8}T\d{6}Z\/\d{8}T\d{6}Z$/);

  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Apple Calendar" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("bloom-step.ics");
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  const ics = Buffer.concat(chunks).toString("utf8");
  expect(ics).toContain("SUMMARY:List ten show names");
  expect(ics).toContain("BEGIN:VALARM");

  // The menu closes itself after saving, and Escape or a click elsewhere closes it too
  await expect(page.getByRole("menuitem", { name: "Apple Calendar" })).toHaveCount(0);
  await calendar.click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem", { name: "Google Calendar" })).toHaveCount(0);
  await expect(calendar).toBeFocused();
  await calendar.click();
  await page.locator("h1, h2").first().click();
  await expect(page.getByRole("menuitem", { name: "Google Calendar" })).toHaveCount(0);
});

test("a team garden is clearly a preview, and friends and projects can be added and removed", async ({ page }) => {
  await openDemo(page);
  await sidebar(page, "Community").click();
  await expect(page).toHaveURL(/\/community$/);
  await page.getByRole("textbox", { name: "Name your garden" }).fill("Tuesday night club");
  await page.getByRole("button", { name: "Create garden" }).click();

  await expect(page.getByRole("heading", { name: "Tuesday night club" })).toBeVisible();
  await expect(page.getByText(/Team gardens are a preview\. The teammates here are samples, and no invites are sent yet/)).toBeVisible();
  await expect(page.locator(".community-sample")).toHaveCount(3);
  await expect(page.locator(".team-flower")).toHaveCount(3);

  await page.getByRole("textbox", { name: "Friend's name" }).fill("Sijun");
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(page.locator(".team-members")).toContainText("Sijun");
  await expect(page.locator(".team-members")).toContainText("Invited");
  // You, three sample teammates and the friend each get a picture, and each flower shows whose it is
  await expect(page.locator(".team-members .avatar")).toHaveCount(5);
  await expect(page.locator(".team-chip .avatar")).toHaveCount(3);

  // Nothing of mine is in the garden until I add it
  await page.getByText("Add your projects to this garden").click();
  await page.getByRole("button", { name: 'Add "Run my first 5K" to Tuesday night club' }).click();
  await expect(page.locator(".team-flower")).toHaveCount(4);
  await expect(page.getByText("4 flowers together")).toBeVisible();
  await page.getByRole("button", { name: 'Remove "Run my first 5K" from Tuesday night club' }).click();
  await expect(page.locator(".team-flower")).toHaveCount(3);

  await page.getByRole("button", { name: "Cheer 4" }).click();
  await expect(page.getByRole("button", { name: "Cheered 5" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Leave garden" }).click();
  await expect(page.getByRole("button", { name: "Create garden" })).toBeVisible();
});

test("sharing a garden draws a picture saying how old it is", async ({ page }) => {
  await openDemo(page);
  await sidebar(page, "Community").click();
  await page.getByPlaceholder("Name your garden").fill("Tuesday night club");
  await page.getByRole("button", { name: "Create garden" }).click();
  await page.getByPlaceholder("Friend's name").fill("Mia");
  await page.getByRole("button", { name: "Invite", exact: true }).click();

  await page.getByRole("button", { name: "Share garden" }).click();
  const picture = page.getByRole("img", { name: /You, Mia, Noor & 2 friends' garden is 1 day old!/ });
  await expect(picture).toBeVisible();
  const size = await picture.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);
  expect(size).toEqual([1080, 1350]);

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Save image" }).click()]);
  expect(download.suggestedFilename()).toBe("bloom-garden.png");

  await page.getByRole("button", { name: "Close" }).click();
  await expect(picture).toHaveCount(0);
});

test("the weekly review counts real steps, moves between weeks, and stays gentle", async ({ page }) => {
  await openDemo(page);
  await sidebar(page, "Community").click();
  const stepsDone = page.locator(".week-stats > div").first().locator("dd").first();
  await expect(page.getByRole("heading", { name: "Your week" })).toBeVisible();
  const before = Number(await stepsDone.textContent());

  await sidebar(page, "Growing").click();
  await page.locator(".step:not(.done) .check").first().click();
  await sidebar(page, "Community").click();
  await expect(stepsDone).toHaveText(String(before + 1));

  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(page.getByRole("heading", { name: "Last week" })).toBeVisible();
  await page.getByRole("button", { name: "Next week" }).click();
  await expect(page.getByRole("heading", { name: "Your week" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next week" })).toHaveCount(0);

  // A week long past is empty, and the review doesn't scold
  for (let i = 0; i < 30; i++) await page.getByRole("button", { name: "Previous week" }).click();
  await expect(page.getByText(/A quiet week\. Ideas rest when you do/)).toBeVisible();
});

test("planting takes three screens, with the reminder on the same screen as the next step", async ({ page }) => {
  await openDemo(page);
  await sidebar(page, "Plant an idea").click();
  await expect(page.getByRole("list", { name: "Planting steps" }).getByRole("listitem")).toHaveText(["1Idea", "2Next step", "3Bud"]);
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Learn to bind a book");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();

  // The reminder only appears once there's a step to remind about
  await expect(page.getByRole("group", { name: "Reminder" })).toHaveCount(0);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "What's the smallest next step?" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Next step", exact: true })).toBeFocused();

  await page.getByRole("textbox", { name: "Next step", exact: true }).fill("Fold ten sheets");
  await expect(page.getByRole("heading", { name: "When should Bloom remind you?" })).toBeVisible();
  await page.getByRole("button", { name: "Tomorrow, 9 am", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your idea buds" })).toBeVisible();
  await expect(page.locator(".bud-summary")).toContainText("Tomorrow");

  // Enter saves straight away, with no reminder unless one was chosen
  await page.getByRole("button", { name: "Plant another", exact: true }).click();
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Sew a tote bag");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();
  await page.getByRole("textbox", { name: "Next step", exact: true }).fill("Pick the fabric");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Your idea buds" })).toBeVisible();
  await expect(page.locator(".bud-summary")).toContainText("None");
});

test("the first reminder asks about notifications once, and never by surprise", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __permission: string; __asked: number };
    w.__permission = "default";
    w.__asked = 0;
    Object.defineProperty(Notification, "permission", { configurable: true, get: () => w.__permission });
    Notification.requestPermission = async () => { w.__asked++; w.__permission = "granted"; return "granted"; };
  });
  await openDemo(page);
  await sidebar(page, "Plant an idea").click();
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Learn to bind a book");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();
  await page.getByRole("textbox", { name: "Next step", exact: true }).fill("Fold ten sheets");
  const allow = page.getByRole("button", { name: "Allow notifications", exact: true });
  await expect(allow).toHaveCount(0);

  // Choosing "No reminder" never asks, and the browser's own prompt waits for a yes
  await page.getByRole("button", { name: "No reminder", exact: true }).click();
  await expect(allow).toHaveCount(0);
  await page.getByRole("button", { name: "Tomorrow, 9 am", exact: true }).click();
  await expect(allow).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __asked: number }).__asked)).toBe(0);

  await allow.click();
  await expect(page.getByText("Notifications are on")).toBeVisible();
  await expect(allow).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __asked: number }).__asked)).toBe(1);
});

test("saying not now to notifications is remembered", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { configurable: true, get: () => "default" });
  });
  await openDemo(page);
  await sidebar(page, "Plant an idea").click();
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Learn to bind a book");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();
  await page.getByRole("textbox", { name: "Next step", exact: true }).fill("Fold ten sheets");
  await page.getByRole("button", { name: "Tomorrow, 9 am", exact: true }).click();
  await page.getByRole("button", { name: "Not now", exact: true }).click();
  await expect(page.getByRole("button", { name: "Allow notifications", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await page.getByRole("button", { name: "Plant another", exact: true }).click();
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Sew a tote bag");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();
  await page.getByRole("textbox", { name: "Next step", exact: true }).fill("Pick the fabric");
  await page.getByRole("button", { name: "Tomorrow, 9 am", exact: true }).click();
  await expect(page.getByRole("button", { name: "Allow notifications", exact: true })).toHaveCount(0);
});

test("blooming opens a popup moment, with a way back to the idea or on to the garden", async ({ page }) => {
  await openDemo(page);
  await sidebar(page, "Plant an idea").click();
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Learn to bind a book");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  await page.getByRole("link", { name: "See it in your garden", exact: true }).click();

  const bloom = async (note = "") => {
    await page.getByRole("button", { name: "Mark as bloomed", exact: true }).click();
    if (note) await page.getByLabel("You decide what finished means", { exact: false }).fill(note);
    await page.getByRole("button", { name: "Bloom it", exact: true }).click();
    return page.getByRole("dialog", { name: "It bloomed!" });
  };

  const moment = await bloom("Bound my first zine");
  await expect(moment).toBeVisible();
  await expect(moment).toContainText("Learn to bind a book");
  await expect(moment).toContainText("Bound my first zine");
  await expect(moment.locator(".bloom-petal")).toHaveCount(28);
  await expect(moment.locator(".water-head")).toHaveCount(1);
  await expect(moment.getByRole("heading", { name: "It bloomed!" })).toBeVisible();

  // A popup rather than the whole page, and neither button looks chosen before anyone has chosen
  const box = (await moment.boundingBox())!;
  const screen = page.viewportSize()!;
  expect(box.width).toBeLessThan(screen.width - 100);
  expect(box.height).toBeLessThan(screen.height);
  await expect(moment.locator(".bloom-card")).toBeFocused();

  // Escape goes back to the idea, which is now in bloom
  await page.keyboard.press("Escape");
  await expect(moment).toHaveCount(0);
  const keepGrowing = page.getByRole("button", { name: "Keep growing it", exact: true });
  await expect(keepGrowing).toBeVisible();

  // Clicking inside the popup leaves it open, and clicking outside closes it
  await keepGrowing.click();
  await bloom();
  await expect(moment).toBeVisible();
  await moment.getByRole("heading", { name: "It bloomed!" }).click();
  await expect(moment).toBeVisible();
  await page.mouse.click(4, 4);
  await expect(moment).toHaveCount(0);

  // Blooming again plays it again, and the garden is one click away
  await keepGrowing.click();
  await bloom();
  await expect(moment).toBeVisible();
  await moment.getByRole("link", { name: "See it in your garden", exact: true }).click();
  await expect(page).toHaveURL(/\/garden$/);
  await expect(moment).toHaveCount(0);
});

test("garden sounds start only from their button and can be stopped", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __wind: number; __stopped: number };
    w.__wind = 0;
    w.__stopped = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) { w.__wind++; return start.apply(this, args); };
    const stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.stop = function (...args) { w.__stopped++; return stop.apply(this, args); };
  });
  await openDemo(page);
  const counts = () => page.evaluate(() => { const w = window as unknown as { __wind: number; __stopped: number }; return [w.__wind, w.__stopped]; });
  const button = page.getByRole("button", { name: "Garden sounds", exact: true });
  await expect(button).toHaveAttribute("aria-pressed", "false");
  expect(await counts()).toEqual([0, 0]);

  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  expect(await counts()).toEqual([1, 0]);

  // Keeps playing from page to page
  await sidebar(page, "Garden").click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  expect(await counts()).toEqual([1, 0]);

  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  expect(await counts()).toEqual([1, 1]);
});

test("adding a step, choosing a reminder and letting an idea go each make a sound", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __sounds: number };
    w.__sounds = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) { w.__sounds++; return start.apply(this, args); };
  });
  await openDemo(page);
  const count = () => page.evaluate(() => (window as unknown as { __sounds: number }).__sounds);
  await sidebar(page, "Plant an idea").click();
  await page.getByRole("textbox", { name: "Your idea", exact: true }).fill("Learn to bind a book");
  await page.getByRole("button", { name: "Plant it", exact: true }).click();
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  await page.getByRole("link", { name: "See it in your garden", exact: true }).click();

  let before = await count();
  await page.getByRole("textbox", { name: "Add a step", exact: true }).fill("Fold ten sheets");
  await page.getByRole("button", { name: "Tomorrow, 9 am", exact: true }).click();
  await expect.poll(count).toBeGreaterThan(before);

  before = await count();
  await page.getByRole("button", { name: "Add step", exact: true }).click();
  await expect.poll(count).toBeGreaterThan(before);

  before = await count();
  await page.getByRole("button", { name: "Let this idea go", exact: true }).click();
  await page.getByRole("button", { name: "Let it go", exact: true }).click();
  await expect.poll(count).toBeGreaterThan(before);
});

test("sound effects can be turned off in Settings and playing them never breaks a step", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __sounds: number; AudioContext: typeof AudioContext };
    w.__sounds = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) { w.__sounds++; return start.apply(this, args); };
  });
  await openDemo(page);
  await sidebar(page, "Growing").click();
  const tick = () => page.locator(".step:not(.done) .check").first().click();
  const count = () => page.evaluate(() => (window as unknown as { __sounds: number }).__sounds);

  await tick();
  await expect.poll(count).toBeGreaterThan(0);
  const afterFirst = await count();

  await page.getByRole("button", { name: /Account menu/ }).first().click();
  await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
  const sound = page.getByRole("switch", { name: "Sound effects" });
  await expect(sound).toHaveAttribute("aria-checked", "true");
  await sound.click();
  await expect(sound).toHaveAttribute("aria-checked", "false");
  await sidebar(page, "Growing").click();
  await tick();
  await page.waitForTimeout(200);
  expect(await count()).toBe(afterFirst);
});
