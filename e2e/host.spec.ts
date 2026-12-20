import { expect, test } from '@playwright/test';
import { boardRow, mockSupabase } from './supabaseMock';

test.use({ serviceWorkers: 'block' });

const PIN = 'kingfisher booth 2026';
const hostRow = (id: number, name: string, hidden: boolean) => ({
  id,
  group_name: name,
  group_size: 1,
  mode: 'booth',
  families: 800,
  finished_at: '2026-10-07T06:05:00+00:00',
  hidden,
});

test('shows a QR to the game and the live board, and no team panel', async ({ page }) => {
  await mockSupabase(page, { leaderboard_today: () => ({ body: [boardRow(1, 1, 'Swift Kingfisher', 1100)] }) });
  await page.goto('/host?relaxed=1');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Booth screen');
  const qr = page.getByRole('img', { name: /QR code that opens the game at http:\/\/localhost:4173\/\?relaxed=1/ });
  await expect(qr).toBeVisible();
  expect(await qr.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
  await expect(page.getByText('http://localhost:4173/?relaxed=1')).toBeVisible();
  await expect(page.getByTestId('board-row')).toContainText('Swift Kingfisher');
  await expect(page.getByText(/Updated \d\d:\d\d SGT/)).toBeVisible();
  await expect(page.getByTestId('host-playing')).toHaveCount(0);
  // The game's settings gear and home buttons are not part of the booth screen.
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toHaveCount(0);
});

test('polls the board every 10s while visible', async ({ page }) => {
  await page.clock.install();
  let n = 0;
  await mockSupabase(page, {
    leaderboard_today: () => ({ body: [boardRow(1, 1, n++ === 0 ? 'First Look' : 'Second Look', 900)] }),
  });
  await page.goto('/host');
  await expect(page.getByTestId('board-row')).toContainText('First Look');
  await page.clock.runFor(10_500);
  await expect(page.getByTestId('board-row')).toContainText('Second Look');
});

test('facilitator: wrong passphrase, then unlock, hide and unhide', async ({ page }) => {
  let hidden = false;
  const calls = await mockSupabase(page, {
    leaderboard_today: () => ({ body: hidden ? [] : [boardRow(1, 7, 'Rude Name', 900)] }),
    host_list_recent: (a) =>
      a.p_pin === PIN ? { body: { status: 'ok', rows: [hostRow(7, 'Rude Name', hidden)] } } : { body: { status: 'wrong_pin', rows: [] } },
    set_run_hidden: (a) => {
      if (a.p_pin !== PIN) return { body: { status: 'wrong_pin' } };
      hidden = a.p_hidden as boolean;
      return { body: { status: 'ok' } };
    },
  });
  await page.goto('/host');
  const pin = page.getByLabel('Facilitator passphrase');
  await expect(pin).toHaveAttribute('type', 'password');

  await pin.fill('wrong guess here');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByText('Wrong passphrase.')).toBeVisible();

  await pin.fill(PIN);
  await page.getByRole('button', { name: 'Unlock' }).click();
  await page.getByRole('button', { name: 'Hide Rude Name' }).click();
  await expect(page.getByTestId('host-row')).toContainText('Hidden');
  await expect(page.getByText('No players yet today. Be the first.')).toBeVisible();
  expect(calls.find((c) => c.name === 'set_run_hidden')?.args).toEqual({ p_id: 7, p_hidden: true, p_pin: PIN });

  await page.getByRole('button', { name: 'Unhide Rude Name' }).click();
  await expect(page.getByTestId('board-row')).toContainText('Rude Name');

  // The passphrase is never persisted.
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toContain(PIN);

  await page.getByRole('button', { name: 'Lock' }).click();
  await expect(page.getByLabel('Facilitator passphrase')).toHaveValue('');
});

test('facilitator: lockout message after too many wrong tries', async ({ page }) => {
  await mockSupabase(page, {
    leaderboard_today: () => ({ body: [] }),
    host_list_recent: () => ({ body: { status: 'locked', rows: [] } }),
  });
  await page.goto('/host');
  await page.getByLabel('Facilitator passphrase').fill('123456');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByText('Too many wrong tries. Try again in 10 minutes.')).toBeVisible();
});

test('starting a session ranks only runs since then, and survives a reload', async ({ page }) => {
  const calls = await mockSupabase(page, {
    leaderboard_today: () => ({ body: [boardRow(1, 1, 'Morning Round', 1100)] }),
    leaderboard_since: () => ({ body: [boardRow(1, 2, 'This Round', 900)] }),
  });
  await page.goto('/host');
  await expect(page.getByTestId('board-row')).toContainText('Morning Round');
  await page.getByRole('button', { name: 'Start a new session now' }).click();
  await expect(page.getByRole('heading', { name: 'Session leaderboard' })).toBeVisible();
  await expect(page.getByTestId('board-row')).toContainText('This Round');
  await expect(page.getByTestId('host-session')).toContainText(/Top 50 since \d+ \w{3}, \d\d:\d\d/);
  const sent = calls.find((c) => c.name === 'leaderboard_since')!.args.p_since as string;
  expect(sent).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\+08:00$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Session leaderboard' })).toBeVisible();
  await page.getByRole('button', { name: 'Show all of today' }).click();
  await expect(page.getByRole('heading', { name: "Today's leaderboard" })).toBeVisible();
  await expect(page.getByTestId('board-row')).toContainText('Morning Round');
});

test('session board says so plainly when the database update is not applied yet', async ({ page }) => {
  await mockSupabase(page, { leaderboard_today: () => ({ body: [] }) }); // leaderboard_since → 404 PGRST202
  await page.goto('/host');
  await page.getByRole('button', { name: 'Start a new session now' }).click();
  await expect(page.getByTestId('board-error')).toContainText("The session view isn't switched on yet");
});
