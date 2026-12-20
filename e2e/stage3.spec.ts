import { expect, test, type Page } from '@playwright/test';
import { seedRun, startReplay } from './replay';

const block = (page: Page, name: string) => page.getByRole('group', { name: 'Blocks' }).getByRole('button', { name, exact: false });

async function runAndWait(page: Page) {
  await page.getByRole('button', { name: /^Run$/ }).click();
  // The truck animates one step at a time; wait until the run ends (Run is clickable again or solved).
  await expect(page.getByRole('button', { name: /Running/ })).toHaveCount(0, { timeout: 15_000 });
}

/** No dead ends: 3 failed runs bring "Show me", which loads a working program (reduced score). */
async function solveWithAnswer(page: Page) {
  if (!(await page.getByTestId('program').getByRole('button').filter({ hasText: /Go |Drop|Repeat|If|Ask/ }).count()))
    await block(page, 'Go left').click();
  // Debug It doesn't count a stop at a new block as a fail, so allow a couple more runs.
  for (let i = 0; i < 6; i++) {
    if (await page.getByRole('button', { name: 'Show me' }).count()) break;
    await runAndWait(page);
    if (await page.getByRole('button', { name: 'Show me' }).count()) break;
    await page.getByRole('button', { name: 'Reset' }).click();
  }
  await page.getByRole('button', { name: 'Show me' }).click();
  await runAndWait(page);
  await page.getByRole('button', { name: 'Continue' }).click();
}

test('Stage 3 booth: build the tutorial by taps, finish the rest, reach Stage 4', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?debug=1&stage=3');
  await page.getByRole('button', { name: 'Start building' }).click();
  // Guided tutorial: each step names the arrow block to tap and highlights it in the palette.
  for (const [n, b] of [['1', 'Go right'], ['2', 'Go down'], ['3', 'Drop supplies']] as const) {
    await expect(page.getByTestId('coach')).toContainText(`Step ${n} of 3`);
    await expect(block(page, b)).toHaveAttribute('data-guide', 'true');
    await block(page, b).click();
  }
  await expect(page.getByTestId('block-count')).toContainText('3');
  await expect(page.getByTestId('coach')).toContainText('Tap Run');
  // The dotted route preview ends on the house; it's hidden once the run is on screen.
  await expect(page.getByTestId('route-preview')).toHaveAttribute('data-end', '2,3');
  await runAndWait(page);
  await expect(page.getByTestId('truck')).toHaveAttribute('data-pos', '2,3,S');
  await expect(page.getByTestId('route-preview')).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue' }).click();

  // L1: built by taps.
  await expect(page.getByRole('heading', { name: 'Order the Steps', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  for (const b of ['Go left', 'Drop supplies', 'Go left', 'Go down', 'Go down', 'Drop supplies']) await block(page, b).click();
  await expect(page.getByTestId('block-count')).toContainText('6 of 7');
  await runAndWait(page);
  await page.getByRole('button', { name: 'Continue' }).click();

  // L2: Repeat ×3 { right, down, drop } down the staircase — new Repeat puts the next blocks inside it.
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await block(page, 'Repeat').click();
  for (const b of ['Go right', 'Go down', 'Drop supplies']) await block(page, b).click();
  await expect(page.getByTestId('block-count')).toContainText('4 of 5');
  // Repeat starts at ×2; the route needs ×3.
  await page.getByTestId('program').locator('[data-op="repeat"]').click();
  await page.getByRole('button', { name: 'More times' }).click();
  await expect(page.getByTestId('program')).toContainText('Repeat ×3');
  await runAndWait(page);
  await page.getByRole('button', { name: 'Continue' }).click();

  // L3 via the answer path (no dead ends).
  await expect(page.getByRole('heading', { name: 'Choose the Road', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await solveWithAnswer(page);

  await expect(page.getByRole('heading', { name: 'That was programming' })).toBeVisible();
  await expect(page.getByTestId('python')).toContainText('if road_ahead_is_flooded():');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(/of 3 stars/).first()).toBeAttached();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Keep it alive' })).toBeVisible();
  await page.getByText('Debug').click();
  await expect(page.locator('.debug-panel')).toContainText('"puzzlesSolved": 3');
});

test('Stage 3: blocks can be selected, moved and removed; the limit blocks extra adds', async ({ page }) => {
  await page.goto('/?debug=1&stage=3');
  await page.getByRole('button', { name: 'Start building' }).click();
  await block(page, 'Go left').click();
  // Going left from the depot leaves the road: the preview marks that square with a cross.
  await expect(page.getByTestId('route-preview')).toHaveAttribute('data-fail', '0,2');
  await block(page, 'Go up').click();
  const program = page.getByTestId('program');
  await program.locator('[data-op="goUp"]').click();
  await page.getByRole('button', { name: 'Move earlier' }).click();
  await expect(program.locator('[data-op]').first()).toHaveAttribute('data-op', 'goUp');
  await program.locator('[data-op="goLeft"]').click();
  await page.getByTestId('remove-block').click();
  await expect(page.getByTestId('block-count')).toContainText('1');
});

test('Stage 3 replay: Bonus: Debug It swaps a block, and Bonus: Ask the AI runs', async ({ page }) => {
  test.setTimeout(150_000); // six levels of animated truck runs
  await startReplay(page, 3);
  await page.getByRole('button', { name: 'Start building' }).click();
  await solveWithAnswer(page);
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await solveWithAnswer(page);
  }
  await expect(page.getByRole('heading', { name: 'Bonus: Debug It', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByTestId('block-count')).toContainText('8');
  const program = page.getByTestId('program');
  // Block 3 (after Repeat and its Go down) drives down off the road: swap it for Go right.
  await program.locator('[data-op]').nth(2).click();
  await block(page, 'Go right').click();
  await expect(page.getByText('Swaps left: 1')).toBeVisible();
  await solveWithAnswer(page);
  await expect(page.getByRole('heading', { name: 'Bonus: Ask the AI', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await solveWithAnswer(page);
  await expect(page.getByRole('heading', { name: 'That was programming' })).toBeVisible();
});

test('Stage 3 levels: no ghost step; a text hint after 2 failed runs, Show me after 3', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?debug=1&stage=3');
  await page.getByRole('button', { name: 'Start building' }).click();
  for (const b of ['Go right', 'Go down', 'Drop supplies']) await block(page, b).click();
  await runAndWait(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await block(page, 'Go left').click();
  const hint = page.getByTestId('hint');
  await runAndWait(page);
  // 1 failed run: nothing yet (owner: no spoon-feeding).
  await expect(page.getByTestId('ghost')).toHaveCount(0);
  await expect(hint).toBeEmpty();
  await page.getByRole('button', { name: 'Reset' }).click();
  await runAndWait(page);
  // 2 failed runs: a text hint, still no ghost and no answer.
  await expect(hint).toContainText('Hint');
  await expect(page.getByTestId('ghost')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Show me' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset' }).click();
  await runAndWait(page);
  // 3 failed runs: Show me loads a working program.
  await page.getByRole('button', { name: 'Show me' }).click();
  await runAndWait(page);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('Stage 3: Choose the Road starts with the If block in place, with 120 s', async ({ page }) => {
  await seedRun(page, { stage: 3, levelIndex: 3 });
  await expect(page.getByRole('heading', { name: 'Choose the Road', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByTestId('program').locator('[data-op="ifFlooded"]')).toHaveCount(1);
  await expect(page.getByRole('timer')).toContainText('2:00');
});
