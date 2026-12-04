/**
 * Settings smoke test (story 15): each card's choice survives a reload and
 * keeps its effect; Chữ lớn scales the type ramp ×1.25 except display-note,
 * with no horizontal overflow at 390 px on Settings and Library; and the
 * sheet labels follow a naming change made in Settings.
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
  // The stores hydrate once per load: reload so the seeded profile is read.
  await page.reload();
}

type Html = { getAttribute(n: string): string | null; scrollWidth: number; clientWidth: number };
type Doc = { documentElement: Html; body: unknown };
type Win = { getComputedStyle(el: unknown): { fontSize: string; getPropertyValue(n: string): string } };

const html = (page: Page) =>
  page.evaluate(() => {
    const g = globalThis as unknown as { document: Doc } & Win;
    const root = g.document.documentElement;
    const css = g.getComputedStyle(root);
    return {
      text: root.getAttribute('data-text'),
      theme: root.getAttribute('data-theme'),
      lang: root.getAttribute('lang'),
      bodySize: g.getComputedStyle(g.document.body).fontSize,
      displayNote: css.getPropertyValue('--type-display-note-size').trim(),
      overflow: root.scrollWidth - root.clientWidth,
    };
  });

test('settings: every card persists across a reload and keeps its effect', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await seedProfile(page);
  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { name: 'Sáo của bạn' })).toBeVisible({ timeout: 30_000 });

  const naming = page.getByTestId('settings-naming');
  await naming.getByRole('button', { name: 'C D E' }).click();
  await naming.getByRole('button', { name: 'Số quãng tám' }).click();
  await page.getByTestId('settings-appearance').getByRole('button', { name: 'Đêm' }).click();
  await page.getByTestId('settings-appearance').getByRole('button', { name: 'Chữ lớn' }).click();
  await page.getByTestId('settings-language').getByRole('radio', { name: 'bác' }).click();
  await page.getByTestId('settings-mic').getByRole('button', { name: 'Chặt hơn' }).click();
  await expect(page.getByTestId('settings-gate')).toHaveText('Chặt');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sáo của bác' })).toBeVisible({ timeout: 30_000 });
  await expect(naming.getByRole('button', { name: 'C D E' })).toHaveAttribute('aria-pressed', 'true');
  await expect(naming.getByRole('button', { name: 'Số quãng tám' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('settings-gate')).toHaveText('Chặt');
  const after = await html(page);
  expect(after).toMatchObject({ text: 'large', theme: 'dark', lang: 'vi', bodySize: '20px', displayNote: '112px' });

  await page.getByTestId('settings-language').getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('radiogroup')).toHaveCount(0);
  expect((await html(page)).lang).toBe('en');
  expect(errors).toEqual([]);
});

test('settings: large text at 390 px has no horizontal overflow on Settings and Library', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedProfile(page);
  await page.goto('/#/settings');
  await expect(page.getByTestId('settings-appearance')).toBeVisible({ timeout: 30_000 });
  const before = await html(page);
  expect(before.bodySize).toBe('16px');
  await page.getByTestId('settings-appearance').getByRole('button', { name: 'Chữ lớn' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-text', 'large');
  const settings = await html(page);
  expect(settings.bodySize).toBe('20px');
  expect(settings.overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/settings-large-390.png', fullPage: true });

  await page.goto('/#/library');
  await expect(page.getByRole('heading', { level: 1, name: 'Bài nhạc' })).toBeVisible({ timeout: 30_000 });
  expect((await html(page)).overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/library-large-390.png', fullPage: true });
});

test('settings: the sheet labels follow a naming change made in Settings', async ({ page }) => {
  await seedProfile(page);
  const labels = () => page.locator('.sheet svg text').allTextContents();
  await page.goto('/#/song/starter:trong-com');
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  expect((await labels()).some((s) => /^(Đô|Rê|Mi|Fa|Sol|La|Si)$/.test(s.trim()))).toBe(true);

  await page.goto('/#/settings');
  const naming = page.getByTestId('settings-naming');
  await naming.getByRole('button', { name: 'C D E' }).click();
  await naming.getByRole('button', { name: 'Số quãng tám' }).click();
  await expect(naming.getByRole('button', { name: 'Số quãng tám' })).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/#/song/starter:trong-com');
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await expect.poll(async () => (await labels()).some((s) => /^[A-G][♯♭]?\d$/.test(s.trim()))).toBe(true);
  expect((await labels()).some((s) => /^(Đô|Rê|Mi|Fa|Sol|La|Si)$/.test(s.trim()))).toBe(false);
});
