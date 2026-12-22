/**
 * Redesign sign-off capture (story 35), opt-in: `SIGNOFF=1 npx playwright test signoff`.
 * Skipped in a normal `npm run e2e`. For each key screen it writes, at 1440×900,
 * the mock (`<screen>--mock.png`, Direction C is light only) and the app in Ngày
 * and Đêm (`<screen>--ngay.png`, `<screen>--dem.png`) to the gitignored
 * `test-results/signoff/`, for the side-by-side review in
 * `_bmad-output/implementation-artifacts/redesign-signoff.md` (Playwright clears
 * test-results/ at the start of every run, so run all screens together). No baselines are
 * committed and nothing is asserted beyond reaching each state.
 * The theme is driven by the OS preference with Settings left on `system`.
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stubSession } from './session.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(root, 'test-results/signoff');
const MOCKS = resolve(root, '_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups');

test.skip(!process.env.SIGNOFF, 'opt-in: set SIGNOFF=1 to capture the sign-off screenshots');
test.use({ viewport: { width: 1440, height: 900 } });

type FakePitch = { hold(midi: number, ms: number): void; rest(ms: number): void; target(): number | null };
type IdbTx = { objectStore(name: string): { put(value: unknown): void }; oncomplete: (() => void) | null; onerror: (() => void) | null; error: unknown };
type IdbDb = { transaction(names: string[], mode: 'readwrite'): IdbTx; close(): void };
type IdbOpen = { result: IdbDb; error: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };

/** An active flute profile and default Settings (theme `system`), straight in IndexedDB. */
async function seedProfile(page: Page) {
  await page.goto('/#/tuner');
  await expect(page.getByTestId('tuner-no-profile')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(
    () =>
      new Promise<void>((done, fail) => {
        const open = (globalThis as unknown as { indexedDB: { open(name: string): IdbOpen } }).indexedDB.open('flutepractice');
        open.onerror = () => fail(open.error);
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
            done();
          };
          tx.onerror = () => fail(tx.error);
        };
      }),
  );
  await page.reload();
}

const sheetReady = (page: Page) => expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
const h1 = (page: Page, name?: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible({ timeout: 30_000 });

const target = (page: Page) => page.evaluate(() => (globalThis as unknown as { __fakePitch: FakePitch }).__fakePitch.target());
const playNote = (page: Page, midi: number) =>
  page.evaluate((m) => {
    const fake = (globalThis as unknown as { __fakePitch: FakePitch }).__fakePitch;
    fake.rest(200);
    fake.hold(m, 340);
  }, midi);

/** Chờ with each feedback mark on the sheet: one octave slip, one wrong, then right notes. */
async function waitWithMarks(page: Page) {
  await page.goto('/#/song/starter:trong-com');
  await sheetReady(page);
  await page.keyboard.press('2');
  await page.getByTestId('transport-play').click();
  await expect(page.getByRole('button', { name: 'Tạm dừng nghe' })).toBeVisible();
  const cursor = page.getByTestId('sheet-cursor');
  const first = (await target(page))!;
  await playNote(page, first + 12);
  await expect(page.locator('.sheet-mark--octave')).toBeVisible();
  await playNote(page, first);
  await expect(cursor).not.toHaveAttribute('data-key', '0:0:0');
  await playNote(page, (await target(page))! + 1); // a wrong attempt, then the right note
  for (let i = 0; i < 4; i++) await playNote(page, (await target(page))!);
  await page.waitForTimeout(400);
}

type Screen = { name: string; mock: string; profile?: boolean; reach: (page: Page) => Promise<void> };

const SCREENS: Screen[] = [
  {
    name: 'welcome-setup',
    mock: 'key-welcome-setup.html',
    profile: false,
    reach: async (page) => {
      await page.goto('/#/setup');
      await h1(page);
    },
  },
  {
    name: 'library',
    mock: 'key-library.html',
    reach: async (page) => {
      await page.goto('/#/library');
      await h1(page, 'Bài nhạc');
      await page.waitForTimeout(800); // card previews engrave
    },
  },
  {
    name: 'import',
    mock: 'key-import.html',
    reach: async (page) => {
      await stubSession(page); // a guest would get the sign-in prompt instead
      await page.goto('/#/library');
      await h1(page, 'Bài nhạc');
      await expect(page.getByTestId('account-menu')).toBeVisible();
      await page.getByRole('banner').getByRole('button', { name: 'Nhập bài' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForTimeout(300);
    },
  },
  {
    name: 'song-practice',
    mock: 'key-song-practice.html',
    reach: async (page) => {
      await page.goto('/#/song/starter:trong-com');
      await sheetReady(page);
    },
  },
  { name: 'song-wait', mock: 'key-song-wait-results.html', reach: waitWithMarks },
  {
    name: 'song-results',
    mock: 'key-song-wait-results.html',
    reach: async (page) => {
      await waitWithMarks(page);
      const sheet = page.getByRole('dialog', { name: 'Kết quả' });
      for (let i = 0; i < 400 && !(await sheet.isVisible()); i++) await playNote(page, (await target(page))!);
      await expect(sheet).toBeVisible();
      await page.waitForTimeout(600);
    },
  },
  {
    name: 'tuner',
    mock: 'key-tuner.html',
    reach: async (page) => {
      await page.goto('/#/tuner');
      await h1(page);
      // The listening state (mock state 1): the fake mic plays its tones, then silence.
      await page.getByRole('button', { name: 'Bật micro' }).click();
      await expect(page.getByTestId('tuner-card')).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(1500);
    },
  },
  {
    name: 'theory',
    mock: 'key-theory.html',
    reach: async (page) => {
      await page.goto('/#/theory');
      await h1(page, 'Nhạc lý');
      await expect(page.getByTestId('lesson-card').first()).toBeVisible({ timeout: 30_000 });
    },
  },
  {
    name: 'lesson',
    mock: 'key-lesson.html',
    reach: async (page) => {
      await page.goto('/#/lesson/khuong-nhac-khoa-sol');
      await expect(page.locator('.lesson-stepper')).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(600);
    },
  },
  {
    name: 'settings',
    mock: 'key-settings.html',
    reach: async (page) => {
      await page.goto('/#/settings');
      await expect(page.getByRole('heading', { name: 'Sáo của bạn' })).toBeVisible({ timeout: 30_000 });
    },
  },
  {
    name: 'states-errors',
    mock: 'key-states-errors.html',
    reach: async (page) => {
      await page.goto('/#/song/khong-co-bai-nay');
      await h1(page, 'Không tìm thấy bài');
      await page.context().setOffline(true); // the "Ngoại tuyến" chip in the top bar
      await page.waitForTimeout(400);
    },
  },
];

const THEMES = [
  ['ngay', 'light'],
  ['dem', 'dark'],
] as const;

test.beforeAll(() => mkdirSync(OUT, { recursive: true }));

for (const screen of SCREENS) {
  test(`sign-off capture: ${screen.name}`, async ({ page }) => {
    test.setTimeout(180_000);
    // The mock (light only). It may link Google Fonts: no network, so the fallback face renders.
    await page.route(/^https?:\/\//, (route) => route.abort());
    await page.goto(pathToFileURL(resolve(MOCKS, screen.mock)).href);
    await page.screenshot({ path: resolve(OUT, `${screen.name}--mock.png`), fullPage: true });
    await page.unroute(/^https?:\/\//);

    if (screen.profile !== false) await seedProfile(page);
    for (const [label, scheme] of THEMES) {
      await page.context().setOffline(false);
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('about:blank'); // a fresh load: no dialog or run left from the other theme
      await screen.reach(page);
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      await page.screenshot({ path: resolve(OUT, `${screen.name}--${label}.png`), fullPage: true });
    }
  });
}
