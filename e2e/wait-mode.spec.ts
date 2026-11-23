/**
 * Wait mode (story 8): in the e2e build (`vite build --mode e2e`) the Chờ
 * mic is a scripted fake (`window.__fakePitch`), so the spec plays exact
 * pitches. The cursor waits on each note until it is held for 300 ms,
 * notes are coloured with glyphs, an overblown note is reported as ↑8, and
 * nothing sounds (no flute samples are fetched).
 */
import { expect, test, type Page } from '@playwright/test';

type FakePitch = { hold(midi: number, ms: number): void; rest(ms: number): void; target(): number | null };

const target = (page: Page) => page.evaluate(() => (globalThis as unknown as { __fakePitch: FakePitch }).__fakePitch.target());
const playNote = (page: Page, midi: number) =>
  page.evaluate((m) => {
    const fake = (globalThis as unknown as { __fakePitch: FakePitch }).__fakePitch;
    fake.rest(200);
    fake.hold(m, 340);
  }, midi);
const cursorKey = (page: Page) => page.getByTestId('sheet-cursor').getAttribute('data-key');

test('wait mode: the cursor waits for each note, notes colour, ↑8 is reported apart from wrong', async ({ page }) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => requests.push(r.url()));

  await page.goto('/#/song/starter:trong-com');
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  const cursor = page.getByTestId('sheet-cursor');
  await expect(cursor).toHaveAttribute('data-key', '0:0:0');

  await page.keyboard.press('2');
  await expect(page.getByRole('button', { name: 'Chờ' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Máy đếm nhịp' })).toHaveCount(0);
  await page.getByTestId('transport-play').click();
  await expect(page.getByRole('button', { name: 'Tạm dừng nghe' })).toBeVisible();

  // Nothing played yet: the cursor waits.
  await page.waitForTimeout(500);
  expect(await cursorKey(page)).toBe('0:0:0');

  // First note overblown, then right: ↑8 live, the cursor advances, the note keeps the octave style.
  const first = (await target(page))!;
  await playNote(page, first + 12);
  await expect(page.locator('.sheet-badge--octave')).toHaveText('↑8');
  expect(await cursorKey(page)).toBe('0:0:0');
  await playNote(page, first);
  await expect(cursor).not.toHaveAttribute('data-key', '0:0:0');
  await expect(page.locator('.sheet-note--octave')).toHaveCount(1);

  // The next three notes, each held right: green, and the cursor steps once per note.
  const keys = [await cursorKey(page)];
  for (let i = 0; i < 3; i++) {
    await playNote(page, (await target(page))!);
    await expect(cursor).not.toHaveAttribute('data-key', keys.at(-1)!);
    keys.push(await cursorKey(page));
  }
  expect(new Set(keys).size).toBe(4);
  await expect(page.locator('.sheet-note--correct')).toHaveCount(3);
  await expect(page.locator('.sheet-note--wrong')).toHaveCount(0);

  // Space pauses listening; the place is kept.
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Bắt đầu nghe' })).toBeVisible();
  expect(await cursorKey(page)).toBe(keys.at(-1));

  expect(requests.some((u) => u.includes('/samples/flute/'))).toBe(false);
  expect(errors).toEqual([]);
});
