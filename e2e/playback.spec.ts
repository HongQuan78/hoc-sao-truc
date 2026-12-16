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

  // Faster playback keeps the test short: ] five times → ♩ 120 (♩ 96 → 100, 105, 110, 115, 120).
  for (let i = 0; i < 5; i++) await page.keyboard.press(']');
  await expect(page.getByTestId('transport-tempo')).toHaveText('♩ 120');

  await page.getByTestId('transport-play').click();
  await expect(page.getByRole('button', { name: 'Tạm dừng', exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(cursor).not.toHaveAttribute('data-key', '0:0:0', { timeout: 10_000 });
  const advancing = await watchKeys(page, 1500);
  expect(advancing.length).toBeGreaterThan(1);

  // L: loop the current bar; the cursor stays in that bar and wraps to its start.
  await page.keyboard.press('l');
  await expect(page.getByTestId('transport-loop')).toHaveText(/^Ô /);
  await page.waitForTimeout(2500); // let the loop take hold at the bar end
  const looped = await watchKeys(page, 6000);
  const measures = new Set(looped.map(measureOf));
  expect(measures.size).toBe(1);
  const wraps = looped.filter((k, i) => i > 0 && beatOf(k) < beatOf(looped[i - 1]));
  expect(wraps.length).toBeGreaterThan(0);
  await expect(page.getByTestId('sheet-wash')).toHaveAttribute('data-measure', String([...measures][0]));

  // Esc stops and returns to A.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Phát', exact: true })).toBeVisible();

  expect(requests.filter((u) => /\/samples\/flute\/[A-G]s?\d\.wav$/.test(u)).length).toBeGreaterThan(0);
  expect(requests.every((u) => u.startsWith('http://127.0.0.1') || u.startsWith('data:') || u.startsWith('blob:'))).toBe(true);
  expect(errors).toEqual([]);
});

/** The client box of source measure `m`'s drawn bar (OSMD ids its groups `osmd-m<m>-0`). */
const barBox = async (page: Page, m: number) => (await page.locator(`.sheet svg #osmd-m${m}-0`).boundingBox())!;

test('playback: a drag across two bars sets the loop (band, handles, A–B label) and playback wraps inside it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/song/starter:trong-com');
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  for (let i = 0; i < 5; i++) await page.keyboard.press(']');

  const a = await barBox(page, 0);
  const b = await barBox(page, 1);
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width * 0.8, a.y + a.height / 2, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 });
  await page.mouse.up();

  await expect(page.getByTestId('transport-loop')).toHaveText('Ô 1–2');
  await expect(page.getByTestId('sheet-cursor')).toHaveAttribute('data-key', '0:0:0'); // a drag never seeks
  await expect(page.getByTestId('sheet-loop').first()).toBeVisible();
  await expect(page.getByTestId('sheet-handle-a')).toHaveAttribute('aria-label', 'Điểm A, ô nhịp 1');
  await expect(page.getByTestId('sheet-handle-b')).toHaveAttribute('aria-label', 'Điểm B, ô nhịp 2');
  const handle = (await page.getByTestId('sheet-handle-b').boundingBox())!;
  expect(handle.width).toBeGreaterThanOrEqual(44);

  await page.getByTestId('transport-play').click();
  await expect(page.getByRole('button', { name: 'Tạm dừng', exact: true })).toBeVisible({ timeout: 20_000 });
  const looped = await watchKeys(page, 5000);
  expect(new Set(looped.map(measureOf))).toEqual(new Set([0, 1]));
  const wraps = looped.filter((k, i) => i > 0 && measureOf(k) < measureOf(looped[i - 1]));
  expect(wraps.length).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Phát', exact: true })).toBeVisible();
  const cursorBefore = await cursorKey(page);

  // Drag the B handle into bar 3: the loop grows to 1–3.
  const hb = (await page.getByTestId('sheet-handle-b').boundingBox())!;
  const bar3 = await barBox(page, 2);
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(bar3.x + bar3.width / 2, bar3.y + bar3.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId('transport-loop')).toHaveText('Ô 1–3');

  // → on the focused A handle moves A one bar; the cursor does not step.
  await page.getByTestId('sheet-handle-a').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('transport-loop')).toHaveText('Ô 2–3');
  expect(await cursorKey(page)).toBe(cursorBefore);

  // The A–B button clears the loop: band and handles go.
  await page.getByTestId('transport-loop').click();
  await expect(page.getByTestId('transport-loop')).toHaveText('Đặt điểm A');
  await expect(page.getByTestId('sheet-loop')).toHaveCount(0);
  await expect(page.getByTestId('sheet-handle-a')).toBeHidden();
  await expect(page.getByTestId('sheet-handle-b')).toBeHidden();
  expect(errors).toEqual([]);
});

test('playback: Ctrl+wheel zooms the sheet (not the page); the cursor stays on its note and taps still seek', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/song/starter:trong-com');
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  const svg = page.locator('.sheet svg').first();
  const before = (await svg.boundingBox())!;
  const bar0 = await barBox(page, 0);
  // Records whether a Ctrl+wheel reached the window already cancelled (the sheet blocked the page zoom).
  await page.evaluate(() => {
    const w = globalThis as unknown as { __ctrlWheel: boolean[]; addEventListener(t: string, f: (e: { ctrlKey: boolean; defaultPrevented: boolean }) => void): void };
    w.__ctrlWheel = [];
    w.addEventListener('wheel', (e) => {
      if (e.ctrlKey) w.__ctrlWheel.push(e.defaultPrevented);
    });
  });

  const stage = (await page.getByTestId('sheet-stage').boundingBox())!;
  await page.mouse.move(stage.x + 200, stage.y + 100);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');

  // 120%: the drawing grows (OSMD keeps the page width, so the sheet gets taller and the bars bigger).
  // The drawing is swapped on re-render: briefly no box, read as 0 until the new one lands.
  await expect.poll(async () => (await svg.boundingBox())?.height ?? 0, { timeout: 5000 }).toBeGreaterThan(before.height * 1.1);
  const bar0After = await barBox(page, 0);
  expect(bar0After.height / bar0.height).toBeGreaterThan(1.1);
  const prevented = await page.evaluate(() => (globalThis as unknown as { __ctrlWheel: boolean[] }).__ctrlWheel);
  expect(prevented.length).toBeGreaterThan(0);
  expect(prevented.every(Boolean)).toBe(true);

  // The cursor is re-placed on its note after the re-render.
  const cursor = page.getByTestId('sheet-cursor');
  await expect(cursor).toHaveAttribute('data-key', '0:0:0');
  await expect.poll(async () => {
    const c = (await cursor.boundingBox())!;
    const m = await barBox(page, 0);
    return c.x >= m.x - 8 && c.x <= m.x + m.width && c.y >= m.y - 4 && c.y <= m.y + m.height;
  }).toBe(true);

  // A tap on a note of bar 2 still moves the cursor there.
  const note = (await page.locator('.sheet svg #osmd-m1-0 .vf-stavenote').first().boundingBox())!;
  await page.mouse.click(note.x + note.width / 2, note.y + note.height - 4);
  await expect(cursor).toHaveAttribute('data-key', /^1:/);
  expect(errors).toEqual([]);
});
