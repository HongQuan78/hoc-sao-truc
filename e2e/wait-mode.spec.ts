/**
 * Wait mode (story 8): in the e2e build (`vite build --mode e2e`) the Chờ
 * mic is a scripted fake (`window.__fakePitch`), so the spec plays exact
 * pitches. The cursor waits on each note until it is held for 300 ms,
 * notes are coloured with glyphs, an overblown note is reported as ↑8, and
 * nothing sounds (no flute samples are fetched).
 */
import { expect, test, type Page } from '@playwright/test';
import { stubSession } from './session.ts';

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
  // Shape + colour + word: the octave pill over the note and its caption under the label.
  await expect(page.locator('.sheet-mark--octave')).toHaveText('↑8');
  await expect(page.locator('.sheet-caption--octave')).toHaveText('Quãng tám');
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

/** The bits of IndexedDB the seed uses (this tsconfig has no DOM lib). */
type IdbTx = { objectStore(name: string): { put(value: unknown): void }; oncomplete: (() => void) | null; onerror: (() => void) | null; error: unknown };
type IdbDb = { transaction(names: string[], mode: 'readwrite'): IdbTx; close(): void };
type IdbOpen = { result: IdbDb; error: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };

/** Stores a flute profile and makes it active, straight in IndexedDB (sessions need a profile). */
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
          const tx = db.transaction(['InstrumentProfile', 'Settings', 'DeviceSettings'], 'readwrite');
          tx.objectStore('InstrumentProfile').put({ id: 'e2e-flute', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 });
          tx.objectStore('Settings').put({
            id: 'settings',
            activeProfileId: 'e2e-flute',
            naming: { style: 'solfege', octaveNumbers: false, accidentals: 'sharp', fingeringNames: false, holeDiagram: true },
            theme: 'system',
            language: 'vi',
            largeText: false,
            address: 'ban',
            noiseGateRms: 0.01,
          });
          tx.objectStore('DeviceSettings').put({
            id: 'device',
            micOffsetMs: null,
            tapOffsetMs: 0,
            headphoneHintSeen: false,
            latencyHintSeen: false,
            lastSignedIn: false,
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
}

test('results: finish a song, see Results, drill a bar, and find the run in history after a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1440, height: 900 });
  await stubSession(page); // a guest's runs are not saved
  await seedProfile(page);

  await page.goto('/#/song/starter:trong-com');
  await page.reload();
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await page.keyboard.press('2');
  await page.getByTestId('transport-play').click();
  await expect(page.getByRole('button', { name: 'Tạm dừng nghe' })).toBeVisible();

  // The first note is missed once, then every note is played right to the end.
  const firstKey = await cursorKey(page);
  await playNote(page, (await target(page))! + 1);
  const sheet = page.getByRole('dialog', { name: 'Kết quả' });
  for (let i = 0; i < 400 && !(await sheet.isVisible()); i++) await playNote(page, (await target(page))!);
  await expect(sheet).toBeVisible();
  // Story 30 at 1440×900: a ~1080px sheet whose top leaves the score visible, three columns side by side, no horizontal scroll.
  await page.waitForTimeout(300); // the 220 ms rise
  const geo = await sheet.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const body = el.querySelector('.dialog__body')!;
    const cols = [...el.querySelectorAll('.results__col')].map((c) => c.getBoundingClientRect());
    return { width: box.width, top: box.top, bodyScroll: body.scrollWidth, bodyClient: body.clientWidth, cols: cols.map((c) => ({ left: c.left, right: c.right, top: c.top })) };
  });
  expect(geo.width).toBeGreaterThan(1070);
  expect(geo.width).toBeLessThanOrEqual(1080);
  expect(geo.top).toBeGreaterThan(0);
  expect(geo.bodyScroll).toBeLessThanOrEqual(geo.bodyClient);
  expect(geo.cols).toHaveLength(3);
  for (let i = 1; i < 3; i++) {
    expect(geo.cols[i].left).toBeGreaterThanOrEqual(geo.cols[i - 1].right - 1);
    expect(Math.abs(geo.cols[i].top - geo.cols[0].top)).toBeLessThan(2);
  }
  await expect(sheet.getByTestId('results-ontime')).toHaveText('—');
  await expect(sheet.getByText('Chế độ Chờ không chấm nhịp')).toBeVisible();
  await expect(sheet.getByText('Lần đầu — đây là điểm xuất phát của bạn.')).toBeVisible();
  await expect(sheet.getByTestId('results-bar')).toHaveCount(1);

  // Luyện lại: the loop is on that bar, the cursor on its first note, the sheet closed, still Chờ.
  await sheet.getByRole('button', { name: /^Luyện lại ô nhịp / }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Đang lặp ô nhịp/ })).toBeVisible();
  expect(await cursorKey(page)).toBe(firstKey);
  await expect(page.getByRole('button', { name: 'Chờ' })).toHaveAttribute('aria-pressed', 'true');

  // History survives a reload.
  await page.reload();
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await page.getByRole('tab', { name: 'Lần luyện' }).click();
  await expect(page.getByTestId('history-item')).toHaveCount(1);
  await expect(page.getByTestId('history-item')).toContainText('Cả bài');
  expect(errors).toEqual([]);
});
