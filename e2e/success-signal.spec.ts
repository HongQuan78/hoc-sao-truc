/**
 * The SPEC success signal, end to end (story 16). From an empty profile, with
 * the service worker allowed: first-run setup (sáo Rê, 6 lỗ; Chromium's fake
 * mic sings the test note A4) → Trống cơm in Chờ (names under the notes, live
 * colours) → Results → "Luyện lại ô nhịp …". Then the network goes off, the
 * page reloads from the service worker, and the song → Results → drill loop
 * runs again (CAP-14). The learner is a guest throughout, so Results say the
 * run was not saved and the history stays empty (story 40).
 *
 * Runs on desktop Chrome and on an emulated Android phone (Pixel 7, touch):
 * the phone uses taps and the bottom bar, never keyboard shortcuts. Only the
 * real UI is driven: no IndexedDB seeding, no deep links after `goto('/')`.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

type FakePitch = { hold(midi: number, ms: number): void; rest(ms: number): void; target(): number | null };
/** The bits of `navigator.serviceWorker` the spec reads (this tsconfig has no DOM lib). */
type SwContainer = { ready: Promise<{ active: { state: string } | null }>; controller: { state: string } | null };

const target = (page: Page) => page.evaluate(() => (globalThis as unknown as { __fakePitch: FakePitch }).__fakePitch.target());
const playNote = (page: Page, midi: number) =>
  page.evaluate((m) => {
    const fake = (globalThis as unknown as { __fakePitch: FakePitch }).__fakePitch;
    fake.rest(200);
    fake.hold(m, 340);
  }, midi);
const cursorKey = (page: Page) => page.getByTestId('sheet-cursor').getAttribute('data-key');
const sw = (page: Page) =>
  page.evaluate(async () => {
    const container = (globalThis as unknown as { navigator: { serviceWorker: SwContainer } }).navigator.serviceWorker;
    const reg = await container.ready;
    return { active: reg.active?.state ?? null, controlled: container.controller !== null };
  });

test.use({ serviceWorkers: 'allow' });

test('success signal: setup → Chờ → Results → drill, then the same offline', async ({ page, context }, testInfo) => {
  test.setTimeout(240_000);
  const touch = Boolean(testInfo.project.use.hasTouch);
  /** A tap on the phone, a click on desktop. */
  const press = (l: Locator) => (touch ? l.tap() : l.click());

  const errors: string[] = [];
  const offlineFailures: string[] = [];
  let offline = false;
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('requestfailed', (r) => {
    // Requests cut off by an offline reload report ERR_ABORTED: not a missing asset.
    if (offline && r.failure()?.errorText !== 'net::ERR_ABORTED') offlineFailures.push(`${r.url()} (${r.failure()?.errorText ?? 'failed'})`);
  });
  page.on('response', (r) => {
    if (offline && r.status() >= 400) offlineFailures.push(`${r.url()} (${r.status()})`);
  });

  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' }).filter({ visible: true });
  const libraryHeading = page.getByRole('heading', { level: 1, name: 'Bài nhạc' });

  /** Library → Trống cơm in Chờ → one wrong note, then right to the end → Results → Luyện lại → back to the Library. */
  async function practiseTrongCom(run: 1 | 2) {
    await press(page.getByTestId('song-card').filter({ hasText: 'Trống cơm' }).getByRole('link', { name: 'Trống cơm' }));
    await expect(page.locator('.sheet'), `run ${run}: the sheet renders`).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
    // A name under every note (Đô Rê Mi by default).
    const labels = await page.locator('.sheet svg text').allTextContents();
    expect(labels.some((s) => /^(Đô|Rê|Mi|Fa|Sol|La|Si)$/.test(s.trim())), `run ${run}: note names under the notes`).toBe(true);

    await press(page.getByTestId('mode-switch').locator('[data-mode="wait"]'));
    await expect(page.getByTestId('mode-switch').locator('[data-mode="wait"]')).toHaveAttribute('aria-pressed', 'true');
    await press(page.getByTestId('transport-play'));
    await expect(page.getByRole('button', { name: 'Tạm dừng nghe' }), `run ${run}: Chờ is listening`).toBeVisible();

    // One wrong note first: live ✗ on the note, the cursor waits.
    const firstKey = await cursorKey(page);
    await playNote(page, (await target(page))! + 1);
    await expect(page.locator('.sheet-mark--wrong'), `run ${run}: the wrong note is marked live`).toBeVisible();
    expect(await cursorKey(page)).toBe(firstKey);

    // Then every note right, to the end (the first note keeps its first-attempt ✗); the next one turns green.
    const sheet = page.getByRole('dialog', { name: 'Kết quả' });
    await playNote(page, (await target(page))!);
    await expect(page.getByTestId('sheet-cursor')).not.toHaveAttribute('data-key', firstKey!);
    await playNote(page, (await target(page))!);
    await expect(page.locator('.sheet-note--correct').first(), `run ${run}: right notes turn green live`).toBeVisible();
    for (let i = 0; i < 400 && !(await sheet.isVisible()); i++) await playNote(page, (await target(page))!);
    await expect(sheet, `run ${run}: Results opens`).toBeVisible();
    await expect(sheet.getByTestId('results-pct')).toBeVisible();
    await expect(sheet.getByTestId('results-bar')).toHaveCount(1);
    await expect(sheet.getByTestId('results-not-saved'), `run ${run}: a guest is told it was not saved`).toContainText('Kết quả lần này không được lưu.');
    await expect(sheet.getByTestId('results-verdict')).toHaveCount(0);

    // One tap on the most-missed bar: the A–B loop is on it, the cursor on its first note, still Chờ.
    await press(sheet.getByRole('button', { name: /^Luyện lại ô nhịp / }));
    await expect(sheet).toHaveCount(0);
    expect(await cursorKey(page)).toBe(firstKey);
    await expect(page.getByTestId('mode-switch').locator('[data-mode="wait"]')).toHaveAttribute('aria-pressed', 'true');
    // On the phone the A–B button lives in the "⋯" sheet.
    const more = page.getByRole('button', { name: 'Thêm điều khiển' });
    if (touch) await press(more);
    await expect(page.getByRole('button', { name: /^Đang lặp ô nhịp/ }), `run ${run}: the drill loop is set`).toBeVisible();
    if (touch) {
      await press(page.getByRole('dialog', { name: 'Điều khiển phát nhạc' }).getByRole('button', { name: 'Đóng' }));
      await expect(page.getByRole('dialog', { name: 'Điều khiển phát nhạc' })).toHaveCount(0);
    }

    // The drill loop plays in Chờ: tap play, play through the bar, and the cursor wraps back to its first note.
    await press(page.getByTestId('transport-play'));
    await expect(page.getByRole('button', { name: 'Tạm dừng nghe' })).toBeVisible();
    await playNote(page, (await target(page))!);
    await expect(page.getByTestId('sheet-cursor')).not.toHaveAttribute('data-key', firstKey!);
    let wrapped = false;
    for (let i = 0; i < 20 && !wrapped; i++) {
      await playNote(page, (await target(page))!);
      wrapped = (await cursorKey(page)) === firstKey;
    }
    expect(wrapped, `run ${run}: the drill loop wraps back to the bar's first note`).toBe(true);
    await expect(sheet, `run ${run}: the drill loop does not end the song`).toHaveCount(0);
  }

  // 1. First load, empty storage: Setup opens on the Welcome; "Bắt đầu" goes to step 1.
  await page.goto('/');
  const setup = page.getByTestId('setup');
  await press(page.getByTestId('welcome-start'));
  await expect(setup, 'setup step 1 opens on first load').toHaveAttribute('data-step', '1', { timeout: 30_000 });
  await press(page.getByTestId('tong-choices').locator('[data-tong="D"]'));
  await press(page.getByTestId('setup-next'));
  await expect(setup, 'setup step 2 (mic)').toHaveAttribute('data-step', '2');
  await press(page.getByTestId('setup-mic'));
  await expect(setup, 'setup step 3 (test note)').toHaveAttribute('data-step', '3');
  await expect(page.getByTestId('setup-success'), 'setup step 3 hears the fake mic A4').toBeVisible({ timeout: 15_000 });
  await press(page.getByTestId('setup-done'));
  await expect(libraryHeading, 'setup ends on the Library').toBeVisible();

  // 2. Installable: the manifest and an active service worker.
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestHref).toBeTruthy();
  const manifest = (await (await page.request.get(manifestHref!)).json()) as { name?: string; display?: string; icons?: { sizes: string }[] };
  expect(manifest.name).toBeTruthy();
  expect(manifest.display).toBe('standalone');
  const sizes = (manifest.icons ?? []).map((i) => i.sizes);
  expect(sizes).toContain('192x192');
  expect(sizes).toContain('512x512');

  // 3. Online run.
  await practiseTrongCom(1);
  await press(page.getByRole('link', { name: 'Quay lại' }));
  await expect(libraryHeading).toBeVisible();

  // 4. Wait for the service worker to be active and to control the page (a reload hands it the page).
  await expect.poll(async () => (await sw(page)).active, { timeout: 60_000 }).toBe('activated');
  await page.reload();
  await expect(libraryHeading).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await sw(page)).controlled, { timeout: 30_000 }).toBe(true);

  // 5. Network off, reload: everything comes from the precache.
  offline = true;
  await context.setOffline(true);
  await page.reload();
  await expect(libraryHeading, 'the Library loads offline').toBeVisible({ timeout: 30_000 });
  // The nav (bottom bar on the phone) works offline: Máy đo nốt, then back to Bài nhạc.
  await press(nav.getByRole('link', { name: 'Máy đo nốt' }));
  await expect(page.getByTestId('tuner-mic-start')).toBeVisible({ timeout: 30_000 });
  await press(nav.getByRole('link', { name: 'Bài nhạc' }));
  await expect(libraryHeading).toBeVisible();

  // 6. Offline run; after an offline reload the guest's history is still empty.
  await practiseTrongCom(2);
  await page.reload();
  await expect(page.locator('.sheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  await press(page.getByRole('tab', { name: 'Lần luyện' }));
  await expect(page.getByTestId('history-empty'), 'a guest has no saved runs').toContainText('Đăng nhập để lưu các lần luyện');
  await expect(page.getByTestId('history-item')).toHaveCount(0);

  expect(offlineFailures, 'no failed requests while offline').toEqual([]);
  expect(errors, 'no page errors').toEqual([]);
});
