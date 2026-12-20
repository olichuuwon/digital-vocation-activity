// TEMPORARY (review only, never merged): screenshots of every screen for a UI review.
// Fails on purpose at the end so CI uploads test-results/ as an artifact.
import { expect, test, type Page } from '@playwright/test';
import { seedRun } from './replay';
import { boardRow, mockSupabase } from './supabaseMock';

test.use({ serviceWorkers: 'block' });

const names = ['Swift Kingfisher', 'Bold Merlion', 'Sleepy Otter Squad', 'Zippy', 'Captain Pangolin The Great', 'Kopi Peng', 'Hornbill', 'Laksa Lover', 'Durian Duo', 'Ah Boy'];
const rows = names.map((n, i) => boardRow(i + 1, 100 + i, n, 1180 - i * 97, { duration_sec: 600 + i * 41 }));

async function shot(page: Page, name: string) {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}/${name}.png`, fullPage: true });
}

const GO = /^(Start|Start sorting|Start labelling|Start building|Launch the app|Got it|Next|Continue)$/;

const LEVELS: Record<number, number> = { 1: 3, 2: 4, 3: 4, 4: 3 };

test('review screenshots', async ({ page }) => {
  test.setTimeout(240_000);
  await mockSupabase(page, {
    leaderboard_today: () => ({ body: rows }),
    leaderboard_all: () => ({ body: rows }),
    run_rank: () => ({ body: [] }),
  });
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await shot(page, '00-home');
  await page.getByRole('button', { name: 'Leaderboard' }).click();
  await shot(page, '01-board-today');
  await page.getByRole('tab', { name: 'View all' }).click();
  await shot(page, '02-board-all');
  await page.goto('/host');
  await shot(page, '03-host');
  await page.setViewportSize({ width: 1366, height: 768 });
  await shot(page, '04-host-wide');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await shot(page, '05-nickname');

  for (const stage of [1, 2, 3, 4]) {
    for (let lv = 0; lv < LEVELS[stage]!; lv++) {
      try {
        await seedRun(page, { stage, levelIndex: lv });
        await shot(page, `s${stage}-l${lv}-a`);
        for (let k = 0; k < 2; k++) {
          const b = page.getByRole('button', { name: GO }).first();
          if (await b.isVisible().catch(() => false)) {
            await b.click();
            await shot(page, `s${stage}-l${lv}-${String.fromCharCode(98 + k)}`);
          }
        }
        await page.waitForTimeout(2500);
        await shot(page, `s${stage}-l${lv}-z`);
      } catch {
        // keep going
      }
    }
  }
  try {
    await seedRun(page, { stage: 5 });
    await shot(page, 's5-a');
    await page.waitForTimeout(3000);
    await shot(page, 's5-b');
  } catch {
    // keep going
  }
  expect('review run', 'fails on purpose so CI uploads the screenshots').toBe('done');
});
