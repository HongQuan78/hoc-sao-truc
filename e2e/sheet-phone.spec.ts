/**
 * Phone sheet check (story 22): at 390 px with the default labels (name +
 * hole diagram), no two labels of one lyric line overlap, even in bars of
 * four eighths; a bar wider than the screen scrolls the sheet sideways.
 */
import { expect, test, type Page } from '@playwright/test';

/** The bits of IndexedDB the seed uses (this tsconfig has no DOM lib). */
type IdbTx = { objectStore(name: string): { put(value: unknown): void }; oncomplete: (() => void) | null; onerror: (() => void) | null; error: unknown };
type IdbDb = { transaction(names: string[], mode: 'readwrite'): IdbTx; close(): void };
type IdbOpen = { result: IdbDb; error: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };

/** Stores a flute profile straight in IndexedDB, so the hole diagrams come from a real chart. */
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

type Box = { text: string; left: number; right: number; top: number; bottom: number };
type El = { textContent: string | null; getBoundingClientRect(): { left: number; right: number; top: number; bottom: number } };
type Doc = { querySelectorAll(s: string): Iterable<El> };

/** Every label box of the drawing (OSMD draws lyrics as SVG text). */
const labelBoxes = (page: Page) =>
  page.evaluate(() =>
    [...(globalThis as unknown as { document: Doc }).document.querySelectorAll('.sheet svg text')].map((t) => {
      const r = t.getBoundingClientRect();
      return { text: t.textContent ?? '', left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    }),
  );

/** Pairs of labels on one line (same vertical band) whose boxes intersect. */
function overlaps(boxes: Box[]): [string, string][] {
  const out: [string, string][] = [];
  const labels = boxes.filter((b) => b.text.trim() !== '' && b.right > b.left);
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      const p = labels[i];
      const q = labels[j];
      const sameLine = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 0.5 * Math.min(p.bottom - p.top, q.bottom - q.top);
      const intersect = Math.min(p.right, q.right) - Math.max(p.left, q.left) > 0.5;
      if (sameLine && intersect) out.push([p.text, q.text]);
    }
  }
  return out;
}

for (const song of ['trong-com', 'ly-cay-da']) {
  test(`sheet at 390 px: no two labels of one line overlap (${song}, default labels)`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.setViewportSize({ width: 390, height: 844 });
    await seedProfile(page);
    await page.goto(`/#/song/starter:${song}`);
    await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
    const boxes = await labelBoxes(page);
    // The diagram line is on: a slot under the labels, drawn as bamboo diagrams; fingering is never typed.
    expect(boxes.some((b) => /^_+$/.test(b.text.trim()))).toBe(true);
    expect(boxes.some((b) => /[●○◐]/.test(b.text))).toBe(false);
    expect(await page.getByTestId('sheet-diagrams').locator('svg.fingering--sheet').count()).toBeGreaterThan(0);
    expect(overlaps(boxes)).toEqual([]);
    expect(errors).toEqual([]);
  });
}
