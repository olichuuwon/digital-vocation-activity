import { expect, type Page } from '@playwright/test';

/** Home → Play (or New run) → nickname → Start: the run's prologue. */
export async function startRun(page: Page, nickname = 'Swift Kingfisher', button: 'Play' | 'New run' = 'Play') {
  await page.getByRole('button', { name: button, exact: true }).click();
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByTestId('prologue-heading')).toBeVisible();
}
