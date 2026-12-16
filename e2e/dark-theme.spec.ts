/**
 * Đêm smoke test (story 35): with the OS in light mode, choosing Đêm in
 * Settings forces the dark theme on every redesigned page. Each page has
 * `data-theme="dark"`, the dark surface behind <body>, a black shadow token
 * (no light halos), and the browser chrome colour (meta theme-color) to match.
 */
import { expect, test, type Page } from '@playwright/test';

/** The bits of IndexedDB the seed uses (this tsconfig has no DOM lib). */
type IdbTx = { objectStore(name: string): { put(value: unknown): void }; oncomplete: (() => void) | null; onerror: (() => void) | null; error: unknown };
type IdbDb = { transaction(names: string[], mode: 'readwrite'): IdbTx; close(): void };
type IdbOpen = { result: IdbDb; error: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };

/** Stores a flute profile straight in IndexedDB, so the Library opens instead of Setup. */
async function seedProfile(page: Page) {
  await page.goto('/#/tuner');
  await expect(page.getByTestId('tuner-no-profile')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = (globalThis as unknown as { indexedDB: { open(name: string): IdbOpen } }).indexedDB.open('flutepractice');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['InstrumentProfile'], 'readwrite');
          tx.objectStore('InstrumentProfile').put({ id: 'e2e-flute', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await page.reload();
}

type El = { getAttribute(n: string): string | null };
type Doc = { documentElement: El; body: unknown; querySelectorAll(s: string): ArrayLike<El> };
type Win = { getComputedStyle(el: unknown): { backgroundColor: string; getPropertyValue(n: string): string } };

const look = (page: Page) =>
  page.evaluate(() => {
    const g = globalThis as unknown as { document: Doc } & Win;
    const root = g.document.documentElement;
    return {
      theme: root.getAttribute('data-theme'),
      body: g.getComputedStyle(g.document.body).backgroundColor,
      shadow: g.getComputedStyle(root).getPropertyValue('--color-shadow').trim(),
      metas: Array.from(g.document.querySelectorAll('meta[name="theme-color"]')).map((m) => m.getAttribute('content')),
    };
  });

const DARK = { theme: 'dark', body: 'rgb(14, 16, 20)' };

test.use({ colorScheme: 'light', viewport: { width: 1440, height: 900 } });

test('Đêm: a forced dark theme reaches every page and the browser chrome', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await seedProfile(page);

  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { name: 'Sáo của bạn' })).toBeVisible({ timeout: 30_000 });
  expect((await look(page)).theme).toBe('light');
  await page.getByTestId('settings-appearance').getByRole('button', { name: 'Đêm' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // A full reload: the paint hint and public/theme-boot.js apply Đêm and the meta before the app runs.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sáo của bạn' })).toBeVisible({ timeout: 30_000 });
  const reloaded = await look(page);
  expect(reloaded.theme).toBe('dark');
  expect(new Set(reloaded.metas)).toEqual(new Set(['#0E1014']));

  const pages: [string, () => Promise<void>][] = [
    ['/#/library', () => expect(page.getByRole('heading', { level: 1, name: 'Bài nhạc' })).toBeVisible({ timeout: 30_000 })],
    ['/#/song/starter:trong-com', () => expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 })],
    ['/#/tuner', () => expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 })],
    ['/#/theory', () => expect(page.getByRole('heading', { level: 1, name: 'Nhạc lý' })).toBeVisible({ timeout: 30_000 })],
  ];
  for (const [url, ready] of pages) {
    await page.goto(url);
    await ready();
    const now = await look(page);
    expect({ theme: now.theme, body: now.body }, url).toEqual(DARK);
    // The build may minify #000000 to #000.
    expect(now.shadow, `${url}: shadow token`).toMatch(/^#000(000)?$/);
    expect(now.metas.length, `${url}: theme-color metas`).toBeGreaterThan(0);
    expect(new Set(now.metas), `${url}: meta theme-color`).toEqual(new Set(['#0E1014']));
  }

  // The on-tone call site and a real shadow: a hovered card's "Luyện bài" is ink on mint, and its lift is black.
  await page.goto('/#/library');
  const card = page.getByTestId('song-card').first();
  await card.hover();
  await expect(card.locator('.song-card__practice')).toHaveCSS('color', 'rgb(12, 14, 18)');
  // Chromium serialises a color-mix() result as color(srgb …); black is 0 0 0 at any alpha.
  await expect(card).toHaveCSS('box-shadow', /^(?:rgba\(0, 0, 0, 0?\.\d+\)|color\(srgb 0 0 0 \/ 0?\.\d+\)) /);
  expect(errors).toEqual([]);
});
