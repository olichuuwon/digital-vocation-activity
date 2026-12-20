import { expect, test } from '@playwright/test';
import { startRun } from './play';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('home shows Play as a primary action within reach, and no team options', async ({ page }) => {
  await expect(page.getByRole('heading', { name: "Let's Ship It" })).toBeVisible();
  await expect(page.getByRole('button', { name: /team/i })).toHaveCount(0);
  const play = page.getByRole('button', { name: 'Play', exact: true });
  await expect(play).toBeVisible();
  const box = (await play.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(48);
});

test('a run starts Stage 1, resumes after reload, and later stages reach the finale', async ({ page }) => {
  await startRun(page);
  await expect(page.getByTestId('prologue-heading')).toContainText('Mission: flood relief');
  await page.getByRole('button', { name: 'Start the mission' }).click(); // → Stage 1 briefing
  await page.getByRole('button', { name: 'Start sorting' }).click();
  // The tutorial starts straight away: first card and the people counter.
  await expect(page.getByTestId('people-reached')).toContainText('0 people reached');
  // The run-wide families counter starts at 0 and grows as stages end.
  await expect(page.getByTestId('families-so-far')).toContainText('0 families reached so far');

  await page.reload();
  await page.getByRole('button', { name: 'Resume run' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'in progress' })).toContainText('Data');

  // Every stage is playable now; the finale placeholder is reachable via debug.
  await page.goto('/?debug=1&stage=5');
  await expect(page.getByRole('heading', { name: 'Mission live' })).toBeVisible();
  // The finale reveals the total itself: no top-bar counter there.
  await expect(page.getByTestId('families-so-far')).toHaveCount(0);
});

test('debug params jump straight to a stage', async ({ page }) => {
  await page.goto('/?debug=1&stage=4');
  await expect(page.getByRole('heading', { name: 'Keep it alive' })).toBeVisible();
  await page.getByText('Debug').click();
  await page.getByRole('button', { name: '3', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Build the logic' })).toBeVisible();
});

test('settings: dark theme toggles and persists', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Dark').check();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('no horizontal scroll at 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test('the families counter fits beside the strip at 360px: four stops in one row', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/?debug=1&stage=2');
  const counter = page.getByTestId('families-so-far');
  await expect(counter).toBeVisible();
  // A debug jump counts Stage 1 as done with zero scores: just its even share of the floor (75).
  await expect(counter).toContainText('75 families reached so far');
  const stops = page.getByRole('list', { name: 'Mission progress' }).getByRole('listitem');
  await expect(stops).toHaveCount(4);
  const ys = await Promise.all([0, 1, 2, 3].map(async (i) => Math.round((await stops.nth(i).boundingBox())!.y)));
  expect(new Set(ys).size).toBe(1);
  const box = (await counter.boundingBox())!;
  const gear = (await page.getByRole('button', { name: 'Settings' }).boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(gear.x);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test('at 200% text the strip and settings button stay on screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/?debug=1&stage=2');
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const gear = (await page.getByRole('button', { name: 'Settings' }).boundingBox())!;
  expect(gear.x + gear.width).toBeLessThanOrEqual(360);
  await expect(page.getByTestId('families-so-far')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test('focus moves to the new heading after finishing a level', async ({ page }) => {
  await startRun(page);
  await page.getByRole('button', { name: 'Start the mission' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page).toHaveTitle(/· Let's Ship It$/);
});

test('a nickname comes first: filtered, warned off real names, and remembered', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Replay a stage' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Pick a nickname' })).toBeFocused();
  await expect(page.getByText(/Don't use your real name/)).toBeVisible();
  const field = page.getByLabel('Nickname');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Type a nickname.');
  await field.fill('Sh1t Happens');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Letters only, please: no numbers.');
  await field.fill('fk off');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Please pick a different nickname.');
  await expect(page.getByRole('heading', { name: 'Pick a nickname' })).toBeVisible(); // still here
  await page.getByRole('button', { name: 'Suggest a name' }).click();
  await expect(field).not.toHaveValue('fk off');
  await field.fill('  Bold   Merlion ');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByTestId('prologue-heading')).toBeVisible();
  // A new run offers the last nickname again.
  await page.reload();
  await page.getByRole('button', { name: 'New run' }).click();
  await expect(page.getByLabel('Nickname')).toHaveValue('Bold Merlion');
});
