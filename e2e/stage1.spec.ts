import { expect, test, type Page } from '@playwright/test';
import { startReplay } from './replay';

/** Plays every card correctly using the debug-only data attributes. */
async function playCards(page: Page) {
  for (let guard = 0; guard < 20; guard++) {
    const card = page.getByTestId('record-card');
    if (!(await card.count())) return;
    const gotIt = page.getByRole('button', { name: 'Got it' });
    if (await gotIt.count()) await gotIt.click();
    const status = await card.getAttribute('data-status');
    const id = await card.getAttribute('data-id');
    if (status === 'fixable') {
      const fix = Number(await card.getAttribute('data-fix'));
      await page.getByRole('button', { name: 'Fix', exact: true }).click();
      await page.locator('section[aria-labelledby="fix-heading"] button').nth(fix).click();
    } else {
      await page.getByRole('button', { name: status === 'valid' ? 'Keep' : 'Trash', exact: true }).click();
    }
    await expect(page.locator(`[data-testid="record-card"][data-id="${id}"]`)).toHaveCount(0);
  }
}

test('Stage 1: perfect play earns 3 stars and hands off to Stage 2', async ({ page }) => {
  await page.goto('/?debug=1&stage=1');
  await page.getByRole('button', { name: 'Start sorting' }).click();
  // The tutorial starts straight from the briefing, opening on a clean card.
  await expect(page.getByTestId('record-card')).toHaveAttribute('data-status', 'valid');
  // Practice is marked as practice (Dec 2026 feedback).
  await expect(page.getByTestId('round-tag')).toHaveAttribute('data-round', 'practice');
  await playCards(page);
  for (const level of ['Keep or Trash', 'Keep, Fix or Trash']) {
    await expect(page.getByRole('heading', { name: level, level: 1 })).toBeVisible();
    // Scored levels say so before they start; the first one also says practice is over.
    await expect(page.getByTestId('round-tag')).toHaveAttribute('data-round', 'scored');
    await expect(page.getByText(/Practice done/)).toHaveCount(level === 'Keep or Trash' ? 1 : 0);
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await playCards(page);
  }
  // Reality Check → automate → stars → hand-off.
  await expect(page.getByRole('heading', { name: 'Clean once, apply everywhere' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: /blank field/i }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('3 of 3 stars').first()).toBeAttached();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Teach the machine to see' })).toBeVisible();
  await page.getByText('Debug').click();
  await expect(page.locator('.debug-panel')).toContainText('"data": 3');
});

test('Stage 1: every card can be decided with buttons only, and wrong answers lead to a hint', async ({ page }) => {
  await page.goto('/?debug=1&stage=1');
  await page.getByRole('button', { name: 'Start sorting' }).click();
  await playCards(page); // tutorial
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  // Answer the first two cards wrongly on purpose.
  for (let i = 0; i < 2; i++) {
    const status = await page.getByTestId('record-card').getAttribute('data-status');
    await page.getByRole('button', { name: status === 'valid' ? 'Trash' : 'Keep', exact: true }).click();
  }
  await expect(page.getByTestId('hint')).toContainText(/Hint/);
});

test('Stage 1: reloading after the last level resumes at the same step, not a replay', async ({ page }) => {
  await page.goto('/?debug=1&stage=1');
  await page.getByRole('button', { name: 'Start sorting' }).click();
  await playCards(page); // tutorial
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await playCards(page);
  }
  await page.getByRole('button', { name: 'Continue' }).click(); // Reality Check → automate
  await expect(page.getByRole('heading', { name: /turn into code/i })).toBeVisible();
  // Reload without debug params, as a player would, then Resume from Home.
  await page.goto('/');
  await page.getByRole('button', { name: 'Resume run' }).click();
  await expect(page.getByRole('heading', { name: /turn into code/i })).toBeVisible();
});

test('Stage 1 replay unlocks the Bonus: Spot the Outlier level', async ({ page }) => {
  await startReplay(page, 1);
  await page.getByRole('button', { name: 'Start sorting' }).click();
  await playCards(page); // tutorial
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await playCards(page);
  }
  await expect(page.getByRole('heading', { name: 'Bonus: Spot the Outlier', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'Clean once, apply everywhere' })).toBeVisible();
});
