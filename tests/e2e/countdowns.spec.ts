import { test, expect } from '@playwright/test';

test('private countdown management, Calendar units, Home opt-in, and Malaysia midnight', async ({ page, request }) => {
  test.setTimeout(90000);
  await request.post('http://127.0.0.1:54329/__reset');
  await page.clock.install({ time: new Date('2026-12-07T15:59:00Z') });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill('owner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Upcoming countdowns', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('region', { name: 'Countdowns', exact: true });
  const dialog = page.getByRole('dialog');
  async function add(title: string, target: string, home = false) {
    await settings.getByRole('button', { name: 'Add countdown', exact: true }).click();
    await expect(dialog.getByLabel('Show on Home', { exact: true })).not.toBeChecked();
    await dialog.getByLabel('Title', { exact: true }).fill(title);
    await dialog.getByLabel('Target date', { exact: true }).fill(target);
    if (home) await dialog.getByLabel('Show on Home', { exact: true }).check();
    await dialog.getByRole('button', { name: 'Save countdown', exact: true }).click();
    await expect(dialog).not.toBeVisible();
  }
  await add('Submission', '2027-01-16');
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Upcoming countdowns', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await settings.getByRole('button', { name: 'Edit countdown: Submission', exact: true }).click();
  await dialog.getByLabel('Target date', { exact: true }).fill('2027-01-15');
  await dialog.getByRole('button', { name: 'Save countdown', exact: true }).click();
  await expect(settings.locator('.countdown-row').filter({ hasText: 'Submission' })).toContainText('15 Jan 2027');
  await add('Holiday', '2027-02-01', true);
  await add('Due today', '2026-12-07', true);
  await add('Old deadline', '2026-12-06', true);
  await page.reload();
  await expect(settings.getByRole('heading', { name: 'Upcoming (3)', exact: true })).toBeVisible();
  await expect(settings.getByRole('heading', { name: 'Ended (1)', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  const home = page.getByRole('region', { name: 'Upcoming countdowns', exact: true });
  await expect(home.locator('.countdown-chip-title')).toHaveText(['Due today', 'Holiday']);
  await page.getByRole('link', { name: 'Calendar', exact: true }).click();
  const toolbar = page.locator('.countdowns-calendar');
  await expect(toolbar.locator('.countdown-card').first()).toContainText('Due todayToday');
  await expect(toolbar.locator('.countdown-card-title')).toHaveText(['Due today', 'Submission', 'Holiday']);
  await expect(toolbar.locator('.countdown-card')).toHaveCount(3);
  await toolbar.locator('.countdown-card').first().click();
  await expect(dialog).toContainText('Monday, 7 December 2026');
  await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
  await dialog.getByLabel('Title', { exact: true }).fill('Due today renamed');
  await dialog.getByRole('button', { name: 'Save countdown', exact: true }).click();
  await expect(toolbar.locator('.countdown-card').first()).toContainText('Due today renamed');

  // Advance from 23:59 Malaysia through midnight while the page stays open.
  await page.clock.runFor(60000);
  await expect(toolbar.locator('.countdown-card').first()).toContainText('Submission1 month 1 week left');
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(toolbar.locator('.countdown-card').first()).toContainText('Submission5 weeks 3 days left');
  await page.getByRole('button', { name: 'Day', exact: true }).click();
  await expect(toolbar.locator('.countdown-card').first()).toContainText('Submission38 days left');
  await page.getByRole('button', { name: 'Previous day', exact: true }).click();
  await page.getByRole('button', { name: 'Previous day', exact: true }).click();
  await expect(toolbar.locator('.countdown-card').first()).toContainText('Submission38 days left');

  await toolbar.getByLabel('Calendar menu', { exact: true }).click();
  await toolbar.getByRole('button', { name: 'Add countdown', exact: true }).click();
  await expect(dialog.getByLabel('Target date', { exact: true })).toHaveValue('2026-12-05');
  await dialog.getByLabel('Title', { exact: true }).fill('Short wait');
  await dialog.getByLabel('Target date', { exact: true }).fill('2026-12-10');
  await request.post('http://127.0.0.1:54329/__fail');
  await dialog.getByRole('button', { name: 'Save countdown', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Temporary test save failure');
  await expect(dialog.getByLabel('Title', { exact: true })).toHaveValue('Short wait');
  await dialog.getByRole('button', { name: 'Save countdown', exact: true }).click();
  await expect(toolbar.locator('.countdown-card').first()).toContainText('Short wait2 days left');
  for (const mode of ['Month', 'Week', 'Day']) {
    await page.getByRole('button', { name: mode, exact: true }).click();
    await expect(toolbar.locator('.countdown-card').first()).toContainText('Short wait2 days left');
  }
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/countdown-calendar-${width}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(settings.getByRole('heading', { name: 'Ended (2)', exact: true })).toBeVisible();
  const ended = settings.locator('.countdown-row').filter({ hasText: 'Due today renamed' });
  await expect(ended).toContainText('Ended');
  await settings.getByRole('button', { name: 'Edit countdown: Holiday', exact: true }).click();
  await dialog.getByLabel('Show on Home', { exact: true }).uncheck();
  await dialog.getByRole('button', { name: 'Save countdown', exact: true }).click();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(home).toHaveCount(0);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await settings.getByRole('button', { name: 'Remove countdown: Short wait', exact: true }).click();
  await dialog.getByRole('button', { name: 'Keep countdown', exact: true }).click();
  await expect(settings.getByText('Short wait', { exact: true })).toBeVisible();
  for (const title of ['Short wait', 'Submission', 'Holiday']) {
    await settings.getByRole('button', { name: `Remove countdown: ${title}`, exact: true }).click();
    await dialog.getByRole('button', { name: 'Remove countdown', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect(settings.getByText(title, { exact: true })).toHaveCount(0);
  }
  await page.reload();
  await expect(settings.getByRole('heading', { name: 'Upcoming (0)', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Calendar', exact: true }).click();
  await expect(toolbar.locator('.countdown-card').first()).toHaveCount(0);
  await expect(toolbar.locator('.calendar-countdown-grid')).toHaveCount(0);
  const records = await (await request.get('http://127.0.0.1:54329/__records')).json();
  expect(records.countdowns).toHaveLength(2);
  expect(records.countdowns.every((row: { target_date: string }) => row.target_date < '2026-12-08')).toBe(true);
  expect(errors).toEqual([]);
});

test('pending countdown migration leaves existing pages usable', async ({ page, request }) => {
  await request.post('http://127.0.0.1:54329/__reset');
  await page.route('**/rest/v1/countdowns?**', route => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST205', message: 'Could not find the table public.countdowns in the schema cache' }) }));
  await page.goto('/');
  await page.getByLabel('Email', { exact: true }).fill('owner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Recent worksheets', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByText(/Countdowns are not connected yet/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Registered projects', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Calendar', exact: true }).click();
  await expect(page.locator('.calendar-countdown-grid .countdown-card')).toHaveCount(0);
  await page.getByLabel('Calendar menu', { exact: true }).click();
  await page.getByRole('button', { name: 'Add countdown', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('202612070004_countdowns.sql');
  await expect(page.getByRole('button', { name: 'Save countdown', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Search logs', exact: true }).click();
  await expect(page.getByLabel('Keyword', { exact: true })).toBeVisible();
});
