import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
test('signup → prep → debrief → edited memory → second prep → export → deletion', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Walk in ready');
  await page.screenshot({
    path: `test-results/landing-${test.info().project.name}.png`,
    fullPage: true,
  });
  await page.getByRole('link', { name: 'Start free' }).first().click();
  await page.getByRole('tab', { name: 'Create account' }).click();
  await page.getByLabel('Email address').fill('new-' + Date.now() + '@example.com');
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-battery');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByLabel('What should we call you?').fill('Alex');
  await page.getByRole('button', { name: 'Switching fields' }).click();
  await page.getByRole('button', { name: /Find mentors/ }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('all set, Alex');
  await page.getByRole('button', { name: /Open my network/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Alex');
  await page.getByRole('link', { name: 'Plan a chat', exact: true }).last().click();
  await page.getByLabel('Their name', { exact: true }).fill('Sam Kim');
  await page.getByLabel('Role', { exact: true }).fill('Product designer');
  await page.getByLabel('Company', { exact: true }).fill('Fable Studio');
  await page
    .getByLabel('Your goal for this conversation')
    .fill('Understand what to show in my first portfolio');
  await page.getByRole('button', { name: 'Create my prep brief' }).click();
  await expect(page.getByRole('heading', { name: 'Chat with Sam' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pick up the thread' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Notes', exact: true }).click();
  const notes =
    'Sam suggested focusing on the decisions behind a design project. I will send my portfolio draft next week. We discussed a one-page case study and agreed to reconnect after feedback.';
  await page.getByLabel('Your rough notes').fill(notes);
  await page.getByRole('button', { name: 'Find what matters' }).click();
  await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
  await page.getByRole('tab', { name: 'Follow up', exact: true }).click();
  await expect(page.getByLabel('Your message draft')).toContainText('Sam');
  const editedFollowup =
    'Thanks, Sam. Your portfolio advice helped me focus. I will share a draft next week.';
  await page.getByLabel('Your message draft').fill(editedFollowup);
  await page.getByRole('button', { name: 'Save my version', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Version saved' })).toBeVisible();
  await page.getByRole('link', { name: 'Sam’s page' }).first().click();
  await expect(page.locator('.memory-text')).toContainText('portfolio');
  await page.getByRole('button', { name: 'Edit memory', exact: true }).click();
  await page
    .getByLabel('Relationship memory summary')
    .fill('Sam wants to review the one-page case study. Preserve my exact wording.');
  await page.getByRole('button', { name: 'Save my version' }).click();
  await expect(page.locator('.memory-text')).toContainText('Preserve my exact wording.');
  await page.getByRole('link', { name: 'Prep a chat', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/chats\/new/);
  // Page transition briefly overlaps exiting/entering views; wait for it to settle.
  await expect(page.getByLabel('Your goal for this conversation')).toHaveCount(1);
  await page
    .getByLabel('Your goal for this conversation')
    .fill('Review feedback on my portfolio case study');
  await page.getByRole('button', { name: 'Create my prep brief' }).click();
  await expect(page.getByRole('heading', { name: 'Pick up the thread' })).toBeVisible();
  await expect(page.getByRole('tabpanel')).toContainText('Preserve my exact wording.');
  await page.screenshot({
    path: `test-results/prep-${test.info().project.name}.png`,
    fullPage: true,
  });
  await expect(page.locator('body')).toHaveJSProperty(
    'scrollWidth',
    await page.locator('body').evaluate((el) => el.clientWidth),
  );
  await page.goto('/app/learn');
  await expect(
    page.getByRole('heading', { name: 'Complete 3 conversations to unlock skill insights' }),
  ).toBeVisible();
  await expect(page.getByText('You have completed 1 of 3.')).toBeVisible();
  await page.goto('/app/settings');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('grid-export.json');
  const exported = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(
    exported.chats.some(
      (c: { follow_up_draft_edit?: string }) => c.follow_up_draft_edit === editedFollowup,
    ),
  ).toBe(true);
  expect(exported.chats.some((c: { notes_raw: string }) => c.notes_raw === notes)).toBe(true);
  await page.getByRole('button', { name: 'Delete my account', exact: true }).click();
  await page.getByLabel('Type DELETE to confirm permanent deletion').fill('DELETE');
  await page.getByRole('button', { name: 'Delete account permanently' }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(
    await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('grid:'))),
  ).toEqual([]);
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login/);
});
test('short notes preserve input and public routes work', async ({ page }) => {
  for (const path of [
    '/pricing',
    '/privacy',
    '/terms',
    '/guides/how-to-prepare-for-a-coffee-chat',
    '/guides/coffee-chat-follow-up-email',
    '/guides/questions-to-ask-in-an-informational-interview',
  ]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  }
  await page.goto('/login');
  await page.getByLabel('Email address').fill('alex@example.com');
  await page.getByLabel('Password', { exact: true }).fill('any-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.goto('/app/chats/new?mode=debrief');
  await page.getByLabel('Your person').selectOption({ label: 'Sam Kim · Fable Studio' });
  await page.getByLabel('Your rough notes').fill('A'.repeat(60));
  await page.getByRole('button', { name: 'Reflect on this chat' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Add a little more detail' }),
  ).toBeVisible();
  await expect(page.getByLabel('Your rough notes')).toHaveValue('A'.repeat(60));
});
