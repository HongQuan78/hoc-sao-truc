/**
 * Offline signed-in device (story 37, AD-8): a device marked `lastSignedIn`
 * that starts offline boots the `unknown` data mode. The Tuner, a lesson and a
 * starter song all work on the in-memory "Sáo Rê · 6 lỗ", first-run Setup is
 * not forced, Library says the learner's songs need the network, and no
 * IndexedDB user table is written.
 */
import { expect, test, type Page } from '@playwright/test';

type FakePitch = { hold(midi: number, ms: number): void; rest(ms: number): void; target(): number | null };
type IdbReq = { result: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null; error: unknown };
type IdbStore = { put(value: unknown): void; getAll(): IdbReq };
type IdbTx = { objectStore(name: string): IdbStore; oncomplete: (() => void) | null; onerror: (() => void) | null; error: unknown };
type IdbDb = { transaction(names: string[], mode: 'readwrite' | 'readonly'): IdbTx; objectStoreNames: ArrayLike<string>; close(): void };
type IdbOpen = { result: IdbDb; error: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };

const target = (page: Page) => page.evaluate(() => (globalThis as unknown as { __fakePitch: FakePitch }).__fakePitch.target());
const playNote = (page: Page, midi: number) =>
  page.evaluate((m) => {
    const fake = (globalThis as unknown as { __fakePitch: FakePitch }).__fakePitch;
    fake.rest(200);
    fake.hold(m, 340);
  }, midi);

/** Marks this device as last used signed in (the DeviceSettings row), straight in IndexedDB. */
async function markSignedIn(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((done, fail) => {
        const open = (globalThis as unknown as { indexedDB: { open(name: string): IdbOpen } }).indexedDB.open('flutepractice');
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['DeviceSettings'], 'readwrite');
          tx.objectStore('DeviceSettings').put({
            id: 'device',
            micOffsetMs: null,
            tapOffsetMs: 0,
            headphoneHintSeen: false,
            latencyHintSeen: false,
            lastSignedIn: true,
          });
          tx.oncomplete = () => {
            db.close();
            done();
          };
          tx.onerror = () => fail(tx.error);
        };
      }),
  );
}

/** Every IndexedDB table but DeviceSettings (the note cache included), as JSON: none may change. */
const userTables = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((done, fail) => {
        const open = (globalThis as unknown as { indexedDB: { open(name: string): IdbOpen } }).indexedDB.open('flutepractice');
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const names = Array.from(db.objectStoreNames).filter((n) => n !== 'DeviceSettings');
          const tx = db.transaction(names, 'readonly');
          const out: Record<string, unknown> = {};
          for (const n of names) {
            const req = tx.objectStore(n).getAll();
            req.onsuccess = () => {
              out[n] = req.result;
            };
          }
          tx.oncomplete = () => {
            db.close();
            done(JSON.stringify(Object.keys(out).sort().map((k) => [k, out[k]])));
          };
          tx.onerror = () => fail(tx.error);
        };
      }),
  );

/** The user tables once boot has finished writing (the starter upserts run after the first paint). */
async function settledTables(page: Page) {
  let last = await userTables(page);
  for (let i = 0; i < 50; i++) {
    await page.waitForTimeout(200);
    const next = await userTables(page);
    if (next === last) return next;
    last = next;
  }
  throw new Error('IndexedDB never settled');
}

test('offline signed-in device: Tuner, a lesson and a starter work on Sáo Rê; nothing user-owned is written', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  // A fresh guest boot creates the database (and stores the starter songs).
  await page.goto('/#/tuner');
  await expect(page.getByTestId('tuner-no-profile')).toBeVisible({ timeout: 30_000 });
  await markSignedIn(page);
  const before = await settledTables(page);

  // The next start is offline.
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => false }));
  await page.reload();

  // Tuner: the default flute is active, no "set up a flute" prompt.
  await expect(page.getByText('Sáo Rê').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('tuner-no-profile')).toHaveCount(0);

  // Library: no redirect to Setup; starters, and the needs-network notice instead of the learner's songs.
  await page.goto('/#/library');
  await expect(page.getByTestId('library-offline-mine')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Bài của bạn cần kết nối mạng. Bài mẫu, Máy đo nốt và Nhạc lý vẫn dùng được.')).toBeVisible();
  expect(page.url()).toContain('#/library');
  await expect(page.getByTestId('song-card').first()).toBeVisible();

  // A lesson opens.
  await page.goto('/#/lesson/khuong-nhac-khoa-sol');
  await expect(page.locator('.lesson-stepper')).toBeVisible({ timeout: 30_000 });

  // A starter song practises to Results in Chờ.
  await page.goto('/#/song/starter:trong-com');
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await page.keyboard.press('2');
  await page.getByTestId('transport-play').click();
  const sheet = page.getByRole('dialog', { name: 'Kết quả' });
  for (let i = 0; i < 400 && !(await sheet.isVisible()); i++) await playNote(page, (await target(page))!);
  await expect(sheet).toBeVisible();

  expect(await userTables(page)).toBe(before);
  expect(errors).toEqual([]);
});
