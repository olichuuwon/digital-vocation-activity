import { expect, test, type Page } from '@playwright/test';
import { startRun } from './play';
import { mockSupabase } from './supabaseMock';

async function playLiveOps(page: Page, correct: boolean) {
  for (let guard = 0; guard < 20; guard++) {
    const card = page.getByTestId('incident');
    if (!(await card.count())) return;
    const team = await card.getAttribute('data-team');
    const text = await card.textContent();
    const pick = correct ? team : team === 'data' ? 'ai' : 'data';
    await page.locator(`button[data-team="${pick}"]`).click();
    // Next incident (or the debrief) replaces this one after the feedback gap.
    await expect(page.getByTestId('incident').filter({ hasText: text ?? '' })).toHaveCount(0, { timeout: 10_000 });
  }
}

test('Finale: reveal, route every incident, debrief card fits one screen, then a replay with bonus levels', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/?debug=1&stage=5');
  await expect(page.getByRole('heading', { name: 'Mission live' })).toBeVisible();
  await expect(page.getByTestId('pipeline')).toContainText('Model accuracy');
  await page.getByRole('button', { name: 'Start shift' }).click();
  const before = await page.getByTestId('live-families').textContent();
  await playLiveOps(page, true);

  await expect(page.getByRole('heading', { name: 'Mission complete' })).toBeVisible();
  await expect(page.getByTestId('families')).toContainText('of 1,200');
  // The screenshot card fits 360×740.
  const box = (await page.getByTestId('end-card').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(740);
  expect(box.width).toBeLessThanOrEqual(360);
  // Live Ops added families (8 right × reward).
  const n = (s: string | null) => Number(/[\d,]+/.exec(s ?? '')?.[0]?.replace(/,/g, '') ?? NaN);
  expect(n(await page.getByTestId('families').textContent())).toBeGreaterThan(n(before));
  // Jumped here with ?debug=1 and no nickname: not on the board, and it says why.
  await expect(page.getByTestId('run-rank')).toContainText('not added to the board');

  // Reload keeps the same result (no replaying Live Ops for a better score).
  const families = await page.getByTestId('families').textContent();
  await page.reload();
  await expect(page.getByTestId('families')).toHaveText(families ?? '');

  // There's more: replays unlock bonus levels, and the picker says how many per stage.
  await expect(page.getByTestId('more-teaser')).toContainText("There's more");
  await page.getByRole('button', { name: 'Replay with bonus levels' }).click();
  await expect(page.getByRole('heading', { name: 'Pick a stage' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Build the Logic/ })).toContainText('+2 bonus levels');
  await expect(page.getByRole('button', { name: /Keep It Alive/ })).not.toContainText('bonus');

  // Home offers the same picker while the run is finished.
  await page.goto('/');
  await page.getByTestId('home-replay').click();
  await page.getByRole('button', { name: /Teach the Machine to See/ }).click();
  await expect(page.getByRole('heading', { name: 'Teach the machine to see' })).toBeVisible();
});

test('Finale: wrong routes cost families; New run goes Home with no Resume', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?debug=1&stage=5');
  await page.getByRole('button', { name: 'Start shift' }).click();
  const before = await page.getByTestId('live-families').textContent();
  await playLiveOps(page, false);
  const n = (s: string | null) => Number(/[\d,]+/.exec(s ?? '')?.[0]?.replace(/,/g, '') ?? NaN);
  expect(n(await page.getByTestId('families').textContent())).toBeLessThan(n(before));
  await page.getByRole('button', { name: 'New run' }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume run' })).toHaveCount(0);
});

test('Finale: a reload right after the last incident still reaches the debrief (no dead end)', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?debug=1&stage=5');
  await page.getByRole('button', { name: 'Start shift' }).click();
  for (let i = 0; i < 8; i++) {
    const card = page.getByTestId('incident');
    const team = await card.getAttribute('data-team');
    await page.locator(`button[data-team="${team}"]`).click();
    if (i < 7) await expect(page.getByTestId('feedback')).toHaveCount(0, { timeout: 10_000 });
  }
  // Reload inside the final feedback gap.
  await page.goto('/');
  await page.getByRole('button', { name: 'Resume run' }).click();
  await expect(page.getByRole('heading', { name: 'Mission complete' })).toBeVisible();
  // Home now offers free play with bonus levels (§8.3).
  await page.getByRole('button', { name: 'New run' }).click();
  await expect(page.getByRole('button', { name: 'Replay with bonus levels' })).toBeVisible();
});

test('Finale: the debrief puts the run on the board under its nickname and shows the run time, not a rank', async ({ page }) => {
  test.setTimeout(150_000);
  const calls = await mockSupabase(page, {
    submit_run: () => ({ body: { id: 77, rank_today: 3 } }),
    leaderboard_today: () => ({ body: [] }),
  });
  await page.goto('/');
  await startRun(page, 'Swift Kingfisher');
  // e2e builds rank ?debug=1 runs (VITE_ALLOW_DEBUG_SUBMIT), so jump to the finale.
  await page.goto('/?debug=1&stage=5');
  await page.getByRole('button', { name: 'Start shift' }).click();
  await playLiveOps(page, true);
  const rank = page.getByTestId('run-rank');
  await expect(rank).toContainText('Swift Kingfisher');
  // No rank on the phone (the board is revealed at the end): the score is saved and the run time shown.
  await expect(rank).toContainText('Score saved');
  await expect(rank).not.toContainText('#3');
  await expect(page.getByTestId('run-time')).toHaveText(/^Run time: \d+ min \d+ s$/);
  const sent = calls.filter((c) => c.name === 'submit_run');
  expect(sent.length).toBeGreaterThanOrEqual(1);
  // Nickname and score only: no device data, and always a one-player row.
  expect(Object.keys(sent[0]!.args).sort()).toEqual(
    ['p_duration_sec', 'p_families', 'p_group_name', 'p_group_size', 'p_group_token', 'p_mode'].sort(),
  );
  expect(sent[0]!.args).toMatchObject({ p_group_name: 'Swift Kingfisher', p_group_size: 1 });
  // A reload asks again with the same token (the server returns the same row): still one row.
  const token = sent[0]!.args.p_group_token;
  await page.reload();
  await expect(page.getByTestId('run-rank')).toContainText('Score saved');
  expect(calls.filter((c) => c.name === 'submit_run').every((c) => c.args.p_group_token === token)).toBe(true);
});
