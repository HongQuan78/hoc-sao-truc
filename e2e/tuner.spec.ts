/**
 * Tuner smoke test (stories 4, 31): with Chromium's fake mic playing the pitch
 * WAV (silence, then an in-tune A4 first), the real Tuner starts the mic from
 * the "Bật micro" tap and draws the note, the ribbon and the trail on rAF.
 * No flute profile exists, so it also checks the tuner runs on defaults.
 */
import { expect, test } from '@playwright/test';

test('tuner: Bật micro → La 4 in tune, ribbon and trail drawn, live region', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/tuner');
  await expect(page.getByTestId('tuner-no-profile')).toBeVisible();
  // Before the mic is allowed, the invite replaces the note card: no inert ribbon or trail.
  await expect(page.getByTestId('tuner-mic-invite')).toBeVisible();
  await expect(page.locator('.ribbon')).toHaveCount(0);
  await expect(page.locator('.trail')).toHaveCount(0);
  await page.getByTestId('tuner-mic-start').click();
  await expect(page.getByTestId('tuner-mic-invite')).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByTestId('listening-pill')).toHaveText('Đang nghe');

  await expect(page.getByTestId('tuner-note')).toHaveText('La', { timeout: 15_000 });
  await expect(page.getByTestId('tuner-octave')).toHaveText('4');
  await expect(page.getByTestId('tuner-chip')).toHaveText('✓Chuẩn');
  await expect(page.locator('.ribbon')).toHaveAttribute('data-zone', 'in');
  await expect(page.getByTestId('tuner-live')).toHaveText('La 4, chuẩn');

  // The trail was drawn: its backing store was resized from the 300 px default to its CSS box × devicePixelRatio.
  const size = await page.locator('.trail__canvas').evaluate((c) => {
    const el = c as unknown as { width: number; clientWidth: number };
    return { width: el.width, expected: Math.round(el.clientWidth * (globalThis as unknown as { devicePixelRatio: number }).devicePixelRatio) };
  });
  expect(size.expected).not.toBe(300);
  expect(size.width).toBe(size.expected);

  // 1440 × 900: the header, the note card and the right column fit without scrolling, inside the page margins.
  for (const selector of ['.tuner__head', '[data-testid="tuner-card"]', '.tuner__side']) {
    const box = (await page.locator(selector).boundingBox())!;
    expect(box.x, selector).toBeGreaterThanOrEqual(48);
    expect(box.x + box.width, selector).toBeLessThanOrEqual(1440 - 48);
    expect(box.y + box.height, selector).toBeLessThanOrEqual(900);
  }
  expect(errors).toEqual([]);
});
