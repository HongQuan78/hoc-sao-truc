/**
 * Playback smoke test (story 7): a starter song plays from the real Tone
 * sampler on the engine's AudioContext (no mic), the bamboo cursor advances
 * note by note, and an A–B loop on the current bar wraps the cursor back.
 */
import { expect, test, type Page } from '@playwright/test';

const cursorKey = (page: Page) => page.getByTestId('sheet-cursor').getAttribute('data-key');

/** Samples the cursor's NoteKey every 50 ms for `ms`. */
async function watchKeys(page: Page, ms: number): Promise<string[]> {
  const keys: string[] = [];
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const k = await cursorKey(page);
    if (k && keys.at(-1) !== k) keys.push(k);
    await page.waitForTimeout(50);
  }
  return keys;
}

const beatOf = (key: string) => Number(key.split(':')[1]);
const measureOf = (key: string) => Number(key.split(':')[0]);

test('playback: play a starter song, the cursor advances, an A–B loop wraps', async ({ page }) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => requests.push(r.url()));

  await page.goto('/#/song/starter:trong-com');
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  const cursor = page.getByTestId('sheet-cursor');
  await expect(cursor).toHaveAttribute('data-key', '0:0:0');
  await expect(cursor).toBeVisible();

  // Faster playback keeps the test short: ] five times → 125%.
  for (let i = 0; i < 5; i++) await page.keyboard.press(']');
  await expect(page.getByTestId('transport-tempo')).toHaveText('125%');

  await page.getByTestId('transport-play').click();
  await expect(page.getByRole('button', { name: 'Tạm dừng' })).toBeVisible({ timeout: 20_000 });
  await expect(cursor).not.toHaveAttribute('data-key', '0:0:0', { timeout: 10_000 });
  const advancing = await watchKeys(page, 1500);
  expect(advancing.length).toBeGreaterThan(1);

  // L: loop the current bar; the cursor stays in that bar and wraps to its start.
  await page.keyboard.press('l');
  await expect(page.getByTestId('transport-loop')).toHaveText(/^Lặp ô /);
  await page.waitForTimeout(2500); // let the loop take hold at the bar end
  const looped = await watchKeys(page, 6000);
  const measures = new Set(looped.map(measureOf));
  expect(measures.size).toBe(1);
  const wraps = looped.filter((k, i) => i > 0 && beatOf(k) < beatOf(looped[i - 1]));
  expect(wraps.length).toBeGreaterThan(0);
  await expect(page.getByTestId('sheet-wash')).toHaveAttribute('data-measure', String([...measures][0]));

  // Esc stops and returns to A.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Phát' })).toBeVisible();

  expect(requests.filter((u) => /\/samples\/flute\/[A-G]s?\d\.wav$/.test(u)).length).toBeGreaterThan(0);
  expect(requests.every((u) => u.startsWith('http://127.0.0.1') || u.startsWith('data:') || u.startsWith('blob:'))).toBe(true);
  expect(errors).toEqual([]);
});
