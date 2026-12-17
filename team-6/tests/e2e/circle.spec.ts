import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const axe = async (page: import('@playwright/test').Page) => {
  // Entrance animations start from opacity 0; let them finish so contrast is measured on the final colours.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
  );
  return (
    await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  ).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }));
};
test('onboarding is accessible and personalizes the hub', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('tab', { name: 'Create account' }).click();
  await page.getByLabel('Email address').fill('new-' + Date.now() + '@example.com');
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-battery');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Set up your network' })).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.getByLabel('What should we call you?').fill('Riley');
  await page.getByRole('button', { name: /Build community/ }).click();
  await expect(page.getByRole('button', { name: /Build community/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await axe(page)).toEqual([]);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.getByRole('button', { name: /Open my network/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Riley');
  // "Build community" ranks community challenges first.
  await expect(page.getByRole('heading', { name: 'Grid Insights' })).toBeVisible();
});
test('moments, reflection loop, intros, discover and palette', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('alex@example.com');
  await page.getByLabel('Password', { exact: true }).fill('any-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
  // Reflect on a chat; the "try next" comes back on the next prep.
  await page.getByRole('tab', { name: 'Notes', exact: true }).click();
  await page.getByRole('link', { name: 'Note how it went', exact: true }).click();
  await page.getByRole('button', { name: 'Great' }).click();
  await page.getByRole('button', { name: 'Kept it to time' }).click();
  await page.getByRole('button', { name: 'Prepare a clearer ask' }).click();
  await page.getByRole('button', { name: 'Save reflection' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'prepare a clearer ask' })).toBeVisible();
  await page.goto('/app/chats/new');
  await expect(page.getByText('Your focus from last time')).toBeVisible();
  await expect(page.getByText('Prepare a clearer ask')).toBeVisible();
  // Add a win, then undo it.
  await page.goto('/app');
  await page.getByRole('button', { name: 'Add a moment' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add a moment' });
  await sheet.getByRole('button', { name: /Nina Okafor/ }).click();
  await sheet.getByLabel(/Headline/).fill('Nina launched her dashboard');
  expect(await axe(page)).toEqual([]);
  await sheet.getByRole('button', { name: 'Save moment' }).click();
  await expect(page.getByRole('heading', { name: 'Nina launched her dashboard' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('heading', { name: 'Nina launched her dashboard' })).toHaveCount(0);
  // Introduction: double opt-in drafts, then save. Opened the same way an Insight would open it.
  await page.goto('/app?compose=intro');
  await sheet.getByRole('button', { name: 'Leo Martins' }).click();
  await sheet.getByRole('button', { name: 'Hana Sato' }).click();
  await expect(sheet.getByText('Ask the first person')).toBeVisible();
  await sheet.getByRole('button', { name: 'Save moment' }).click();
  await page.getByRole('button', { name: 'Intros', exact: true }).click();
  await page.getByRole('button', { name: 'They connected' }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Connected!' })).toBeVisible();
  // Discover: request to connect moves someone to Requests; an accepted request can be added to the circle.
  await page.goto('/app/connect?tab=discover');
  await page.getByRole('button', { name: 'Request to connect' }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Request sent' })).toBeVisible();
  await page.getByRole('tab', { name: /Requests/ }).click();
  await expect(page.getByText('Pending').first()).toBeVisible();
  await page.getByRole('button', { name: 'Add to network' }).first().click();
  await expect(page.getByRole('button', { name: 'In your network' }).first()).toBeVisible();
  await page.waitForTimeout(700);
  expect(await axe(page)).toEqual([]);
  // Command palette.
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Search people and actions' }).fill('priya');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Priya Shah' })).toBeVisible();
  // Circle: the network web opens a details panel for a selected person.
  await page.goto('/app/connect?view=map');
  await page
    .getByRole('button', { name: /^Priya Shah/ })
    .last()
    .click();
  await expect(page.getByRole('heading', { name: 'Priya Shah' })).toBeVisible();
  await expect(page.getByText('How you met')).toBeVisible();
  await page.waitForTimeout(700);
  expect(await axe(page)).toEqual([]);
});
