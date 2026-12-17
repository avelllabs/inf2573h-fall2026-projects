import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function scan(page: Page) {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
  );
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(
    result.violations.map((v) => ({ id: v.id, help: v.help, nodes: v.nodes.map((n) => n.target) })),
  ).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
}

test('key screens meet automated WCAG AA checks and fit the viewport', async ({ page }) => {
  // The app honours prefers-reduced-motion; disabling fades lets axe sample final colours.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const route of ['/', '/login', '/pricing', '/guides/how-to-prepare-for-a-coffee-chat']) {
    await page.goto(route);
    await scan(page);
  }
  await page.goto('/login');
  await page.getByLabel('Email address').fill('alex@example.com');
  await page.getByLabel('Password', { exact: true }).fill('any-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.screenshot({
    path: `test-results/dashboard-${test.info().project.name}.png`,
    fullPage: true,
  });
  for (const route of [
    '/app',
    '/app/connect',
    '/app/connect?view=map',
    '/app/connect?view=drifting',
    '/app/engage',
    '/app/people/00000000-0000-4000-8000-000000000001',
    '/app/connect?tab=discover',
    '/app/chats/new',
    '/app/chats/00000000-0000-4000-9000-000000000001?tab=reflect',
    '/app/learn',
    '/app/settings',
  ]) {
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await scan(page);
  }
});
