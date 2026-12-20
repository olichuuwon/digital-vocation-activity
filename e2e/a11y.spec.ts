import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { playLiveOps, teamButton } from './play';
import { boardRow, mockSupabase } from './supabaseMock';

// Acceptance: axe clean (WCAG 2.2 AA) on every screen type, in light and dark themes.
test.use({ serviceWorkers: 'block' });

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function axe(page: Page, screen: string) {
  // Let entrance animations settle so colours are measured at rest.
  await page.waitForTimeout(700);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    // Let the theme switch finish painting before measuring contrast (flaky on fast local machines).
    await page.waitForTimeout(300);
    const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    const found = r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`);
    expect(found, `${screen} (${scheme})`).toEqual([]);
  }
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(120_000);
  // Before any page loads: entrance animations would otherwise be mid-fade during the scan.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockSupabase(page, { leaderboard_today: () => ({ body: [boardRow(1, 1, 'Swift Kingfisher', 1100)] }), run_rank: () => ({ body: [] }) });
});

test('Home, Settings, Leaderboard, Host', async ({ page }) => {
  await page.goto('/');
  await axe(page, 'Home');
  await page.getByRole('button', { name: 'Settings' }).click();
  await axe(page, 'Settings');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Leaderboard' }).click();
  await expect(page.getByTestId('board-row').first()).toBeVisible();
  await axe(page, 'Leaderboard');
  await page.goto('/host');
  await expect(page.getByTestId('board-row').first()).toBeVisible();
  await axe(page, 'Host');
});

test('Stage 1 and Stage 2 play screens', async ({ page }) => {
  await page.goto('/?debug=1&stage=1');
  await axe(page, 'Stage 1 briefing');
  await page.getByRole('button', { name: 'Start sorting' }).click();
  await expect(page.getByTestId('record-card')).toBeVisible();
  await axe(page, 'Stage 1 card');
  await page.goto('/?debug=1&stage=2');
  await page.getByRole('button', { name: 'Start labelling' }).click();
  const gotIt = page.getByRole('button', { name: 'Got it' });
  if (await gotIt.count()) await gotIt.click();
  await axe(page, 'Stage 2 label');
});

test('Stage 3 and Stage 4 play screens', async ({ page }) => {
  await page.goto('/?debug=1&stage=3');
  await page.getByRole('button', { name: 'Start building' }).click();
  const gotIt = page.getByRole('button', { name: 'Got it' });
  if (await gotIt.count()) await gotIt.click();
  await axe(page, 'Stage 3 editor');
  await page.goto('/?debug=1&stage=4');
  await page.getByRole('button', { name: 'Launch the app' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await axe(page, 'Stage 4 storm (paused)');
});

test('Finale: city reveal, Live Ops control room, result card', async ({ page }) => {
  await page.goto('/?debug=1&stage=5');
  await axe(page, 'Finale reveal');
  await page.getByRole('button', { name: 'Start shift' }).click();
  await expect(page.locator('[data-testid="alert"][aria-pressed="true"]')).toHaveCount(1);
  await axe(page, 'Live Ops');
  // A wrong pick, so the feedback (consequence + why) is on screen for the scan.
  const team = (await page.locator('[data-testid="alert"][aria-pressed="true"]').getAttribute('data-team'))!;
  await teamButton(page, team === 'data' ? 'ai' : 'data').click();
  await expect(page.getByTestId('feedback')).toBeVisible();
  await axe(page, 'Live Ops feedback');
  await playLiveOps(page, true);
  await expect(page.getByRole('heading', { name: 'Mission complete' })).toBeVisible();
  await axe(page, 'Debrief');
  await page.getByText('Read more about your run').click();
  await axe(page, 'Debrief, read more');
});

test('Nickname screen, including its error state', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await axe(page, 'Nickname');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await axe(page, 'Nickname error');
});
