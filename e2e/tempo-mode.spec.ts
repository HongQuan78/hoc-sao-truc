/**
 * Theo nhịp (story 10): in the e2e build the practice mic is a scripted fake;
 * `__fakePitch.follow(true)` makes it play along with whatever the transport
 * sounds, stamped with engine time. The headphone hint shows once, the run
 * finishes, Results show the on-time %, and history lists the Theo nhịp
 * session after a reload.
 */
import { expect, test, type Page } from '@playwright/test';
import { stubSession } from './session.ts';

type FakePitch = { follow(on: boolean): void };

/** The bits of IndexedDB the seed uses (this tsconfig has no DOM lib). */
type IdbTx = { objectStore(name: string): { put(value: unknown): void }; oncomplete: (() => void) | null; onerror: (() => void) | null; error: unknown };
type IdbDb = { transaction(names: string[], mode: 'readwrite'): IdbTx; close(): void };
type IdbOpen = { result: IdbDb; error: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };

/**
 * Stores a flute profile and makes it active, straight in IndexedDB. The
 * DeviceSettings row is a partial one (no `headphoneHintSeen`): it must read as
 * false, so the hint shows.
 */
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

type StoredRun = { sessions: number; mode: string | null; hasOffset: boolean; onTimeSet: boolean; rows: number; withOnset: number };
type IdbReq = { result: Record<string, unknown>[]; onsuccess: (() => void) | null };
type IdbReadDb = { transaction(names: string[], mode: 'readonly'): { objectStore(name: string): { getAll(): IdbReq } }; close(): void };

/** The stored sessions and rows, read straight from IndexedDB. */
function storedRun(page: Page): Promise<StoredRun> {
  return page.evaluate(
    () =>
      new Promise<StoredRun>((resolve) => {
        const open = (globalThis as unknown as { indexedDB: { open(name: string): { result: IdbReadDb; onsuccess: (() => void) | null } } }).indexedDB.open('flutepractice');
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['PracticeSession', 'NoteResult'], 'readonly');
          const sessions = tx.objectStore('PracticeSession').getAll();
          const rows = tx.objectStore('NoteResult').getAll();
          rows.onsuccess = () => {
            const s = sessions.result[0] as { mode?: string; pctOnTime?: number | null; snapshot?: { offsets?: { micOffsetMs?: number } } } | undefined;
            db.close();
            resolve({
              sessions: sessions.result.length,
              mode: s?.mode ?? null,
              hasOffset: typeof s?.snapshot?.offsets?.micOffsetMs === 'number',
              onTimeSet: typeof s?.pctOnTime === 'number',
              rows: rows.result.length,
              withOnset: rows.result.filter((r) => typeof r.onsetMs === 'number').length,
            });
          };
        };
      }),
  );
}

test('tempo mode: the headphone hint once, a full run, Results with on-time %, history after a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await stubSession(page); // a guest's runs are not saved
  await seedProfile(page);

  await page.goto('/#/song/starter:trong-com');
  await page.reload();
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });

  await page.keyboard.press('3');
  await expect(page.getByRole('button', { name: 'Theo nhịp' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Tiếng sáo' })).toBeVisible();
  // Fastest tempo keeps the run short: ] ten times → ♩ 140 (150% of ♩ 96, rounded down to 5 BPM).
  for (let i = 0; i < 10; i++) await page.keyboard.press(']');
  await expect(page.getByTestId('transport-tempo')).toHaveText('♩ 140');
  await page.evaluate(() => (globalThis as unknown as { __fakePitch: FakePitch }).__fakePitch.follow(true));

  // First Theo nhịp play: the hint, then play continues.
  await page.getByTestId('transport-play').click();
  const hint = page.getByRole('dialog', { name: 'Đeo tai nghe' });
  await expect(hint).toBeVisible();
  await expect(hint.getByText('Đeo tai nghe để mình nghe rõ tiếng sáo của bạn.')).toBeVisible();
  await hint.getByRole('button', { name: 'OK' }).click();
  await expect(hint).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tạm dừng' })).toBeVisible({ timeout: 20_000 });

  // The run ends by itself: Results, with a real on-time value.
  const sheet = page.getByRole('dialog', { name: 'Kết quả' });
  await expect(sheet).toBeVisible({ timeout: 40_000 });
  await expect(sheet.getByTestId('results-ontime')).toHaveText(/^\d+%$/);
  await expect(sheet.getByTestId('results-pct')).toHaveText(/^\d+%$/);
  await expect(sheet.getByText('Chế độ Chờ không chấm nhịp')).toHaveCount(0);
  // The tempo tag is BPM only (story 36).
  await expect(sheet.getByTestId('results-tags')).toContainText('♩ 140');
  await expect(sheet.getByTestId('results-tags')).not.toContainText('%');
  // One stored tempo session with its mic offset and on-time %, and an onset on every row the fake played.
  await expect.poll(() => storedRun(page)).toMatchObject({ sessions: 1, mode: 'tempo', hasOffset: true, onTimeSet: true });
  const stored = await storedRun(page);
  expect(stored.rows).toBeGreaterThan(0);
  expect(stored.withOnset).toBe(stored.rows);
  await expect(page.locator('.sheet-note--correct').first()).toBeAttached();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  // The hint never shows again on this device.
  await page.getByTestId('transport-play').click();
  await expect(page.getByRole('button', { name: 'Tạm dừng' })).toBeVisible({ timeout: 20_000 });
  await expect(hint).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Phát', exact: true })).toBeVisible();

  // History survives a reload, labelled Theo nhịp.
  await page.reload();
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await page.getByRole('tab', { name: 'Lần luyện' }).click();
  await expect(page.getByTestId('history-item')).toHaveCount(1);
  await expect(page.getByTestId('history-item')).toContainText('Theo nhịp');
  expect(errors).toEqual([]);
});
