import { expect, type Page } from '@playwright/test';

/** Home → Play (or New run) → nickname → Start: the run's prologue. */
export async function startRun(page: Page, nickname = 'Swift Kingfisher', button: 'Play' | 'New run' = 'Play') {
  await page.getByRole('button', { name: button, exact: true }).click();
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByTestId('prologue-heading')).toBeVisible();
}

/** The four team buttons in the finale control room (alert rows carry data-team too, under ?debug=1). */
export const teamButton = (page: Page, team: string) =>
  page.getByRole('group', { name: 'Which team fixes this?' }).locator(`button[data-team="${team}"]`);

/**
 * Finale Live Ops (the control room), played with ?debug=1, where each alert row carries its
 * team. Routes the selected alert (the most urgent is picked automatically) right, or wrong;
 * pulls the next alert in with Next while nothing is open; stops on the results card.
 * `beforeLast` runs instead of answering when one alert is left (e.g. to reload mid-gap).
 */
export async function playLiveOps(page: Page, correct = true, beforeLast?: (team: string) => Promise<void>) {
  const done = page.getByRole('heading', { name: 'Mission complete' });
  const selected = page.locator('[data-testid="alert"][aria-pressed="true"]');
  for (let guard = 0; guard < 300; guard++) {
    if (await done.isVisible()) return;
    if (await selected.count()) {
      // An alert can time out between reads: on any miss, look again.
      const team = await selected.first().getAttribute('data-team', { timeout: 1_000 }).catch(() => null);
      const id = await selected.first().getAttribute('data-alert', { timeout: 1_000 }).catch(() => null);
      if (!team || id === null) continue;
      if (beforeLast && (await page.getByTestId('alerts-left').textContent()) === 'Alerts left: 1') {
        await beforeLast(team);
        return;
      }
      const pick = correct ? team : team === 'data' ? 'ai' : 'data';
      await teamButton(page, pick).click();
      await expect(page.locator(`[data-testid="alert"][data-alert="${id}"]`)).toHaveCount(0, { timeout: 5_000 });
      continue;
    }
    const next = page.getByTestId('next-incident');
    if (await next.isVisible()) await next.click({ timeout: 1_000 }).catch(() => {});
    else await page.waitForTimeout(150);
  }
  await expect(done).toBeVisible();
}
